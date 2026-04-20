import { tool, type ToolSet } from "ai";
import { z } from "zod";
import type { Platform } from "../domain/types.js";
import { InteractionsRepository } from "../db/repositories/interactionsRepo.js";
import { MarketDataRepository } from "../db/repositories/marketDataRepo.js";
import { ContextCacheService } from "./contextCacheService.js";
import { IdentityService } from "./identityService.js";
import { LongTermMemoryService } from "./longTermMemoryService.js";
import { nowIso } from "../utils/time.js";

interface ReplyToolsInput {
  platform: Platform;
  userId: string | null;
  marketSymbols: string[];
}

export class LlmToolingService {
  constructor(
    private readonly contextCacheService: ContextCacheService,
    private readonly identityService: IdentityService,
    private readonly interactionsRepo: InteractionsRepository,
    private readonly marketDataRepo: MarketDataRepository,
    private readonly longTermMemoryService: LongTermMemoryService
  ) {}

  createReplyTools(input: ReplyToolsInput): ToolSet {
    return {
      getMarketSnapshot: tool({
        description: "Get latest cached market snapshot for one or more symbols",
        parameters: z.object({
          symbols: z.array(z.string().min(2).max(12)).max(10).optional()
        }),
        execute: async ({ symbols }) => {
          const requested = sanitizeSymbols(symbols, input.marketSymbols);
          const quotes = this.contextCacheService.getMarketSnapshot(requested);
          return {
            asOf: nowIso(),
            symbols: requested,
            quotes
          };
        }
      }),

      getHistoricalCandles: tool({
        description: "Get recently stored historical candles for a symbol and interval",
        parameters: z.object({
          symbol: z.string().min(2).max(12),
          interval: z.enum(["1m", "5m", "15m", "1h", "4h", "1d"]).default("1h"),
          limit: z.number().int().min(10).max(500).default(120)
        }),
        execute: async ({ symbol, interval, limit }) => {
          const normalizedSymbol = symbol.trim().toUpperCase();
          return {
            asOf: nowIso(),
            symbol: normalizedSymbol,
            interval,
            candles: this.marketDataRepo.listRecentCandles(normalizedSymbol, interval, limit)
          };
        }
      }),

      getTimelineContext: tool({
        description: "Get recent timeline text snippets and latest timeline summary",
        parameters: z.object({
          limit: z.number().int().min(1).max(40).optional()
        }),
        execute: async ({ limit }) => {
          const resolvedLimit = limit ?? 20;
          return {
            asOf: nowIso(),
            summary: this.contextCacheService.getTimelineSummary(input.platform),
            recentTexts: this.contextCacheService.listRecentTimelineTexts(input.platform, resolvedLimit)
          };
        }
      }),

      getNewsContext: tool({
        description: "Get recent crypto news headlines and cached summary",
        parameters: z.object({
          limit: z.number().int().min(1).max(50).optional()
        }),
        execute: async ({ limit }) => {
          const resolvedLimit = limit ?? 15;
          return {
            asOf: nowIso(),
            summary: this.contextCacheService.getNewsSummary(),
            items: this.contextCacheService.listRecentNews(resolvedLimit)
          };
        }
      }),

      getUserContext: tool({
        description: "Get current user profile and recent interaction history",
        parameters: z.object({}),
        execute: async () => {
          if (!input.userId) {
            return {
              available: false,
              reason: "No resolved user for this interaction"
            };
          }

          return {
            available: true,
            asOf: nowIso(),
            user: this.identityService.getUserById(input.userId),
            recentMessages: this.interactionsRepo.listRecentMessagesByUserId(input.userId, 10)
          };
        }
      }),

      getLongTermMemory: tool({
        description: "Recall long-term memory summaries relevant to a query",
        parameters: z.object({
          query: z.string().max(400).optional(),
          limit: z.number().int().min(1).max(12).optional()
        }),
        execute: async ({ query, limit }) => {
          const resolvedLimit = limit ?? 6;
          const normalizedQuery = query?.trim() ?? "";
          const memories = normalizedQuery
            ? await this.longTermMemoryService.recall(normalizedQuery, resolvedLimit)
            : this.longTermMemoryService.listRecent(resolvedLimit);

          return {
            asOf: nowIso(),
            query: normalizedQuery.length > 0 ? normalizedQuery : null,
            memories: memories.map((memory) => ({
              summary: memory.summary,
              keywords: memory.keywords,
              importance: memory.importance,
              createdAt: memory.createdAt,
              sourceKind: memory.sourceKind
            }))
          };
        }
      })
    };
  }
}

function sanitizeSymbols(symbols: string[] | undefined, defaults: string[]): string[] {
  if (!symbols || symbols.length === 0) {
    return defaults;
  }

  const normalized = symbols
    .map((symbol) => symbol.trim().toUpperCase())
    .filter((symbol) => symbol.length > 0)
    .slice(0, 10);

  return normalized.length > 0 ? normalized : defaults;
}
