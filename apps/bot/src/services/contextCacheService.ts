import type { NewsItem, Platform, MarketQuote, TimelineCast } from "../domain/types.js";
import { ApiCacheRepository } from "../db/repositories/cacheRepo.js";

const TIMELINE_TTL_MS = 6 * 60 * 60 * 1000;
const MARKET_TTL_MS = 5 * 60 * 1000;
const NEWS_TTL_MS = 4 * 60 * 60 * 1000;
const MAX_TIMELINE_ITEMS = 250;
const MAX_NEWS_ITEMS = 200;
const MAX_SUMMARY_SNIPPET_LENGTH = 140;
const MAX_SUMMARY_LENGTH = 520;

const STOP_WORDS = new Set([
  "about",
  "after",
  "again",
  "also",
  "been",
  "being",
  "because",
  "before",
  "between",
  "could",
  "does",
  "from",
  "have",
  "just",
  "like",
  "more",
  "most",
  "only",
  "over",
  "some",
  "that",
  "their",
  "there",
  "these",
  "they",
  "this",
  "those",
  "very",
  "what",
  "when",
  "where",
  "which",
  "with",
  "would",
  "your"
]);

export class ContextCacheService {
  constructor(private readonly cacheRepo: ApiCacheRepository) {}

  mergeTimelineCasts(platform: Platform, items: TimelineCast[]): void {
    const key = timelineKey(platform);
    const existing = this.cacheRepo.getJson<TimelineCast[]>(key) ?? [];

    const byId = new Map<string, TimelineCast>();
    for (const item of [...items, ...existing]) {
      byId.set(item.castHash, item);
    }

    const merged = [...byId.values()]
      .sort((a, b) => new Date(b.postedAt).getTime() - new Date(a.postedAt).getTime())
      .slice(0, MAX_TIMELINE_ITEMS);

    this.cacheRepo.setJson(key, merged, TIMELINE_TTL_MS);
  }

  listRecentTimelineTexts(platform: Platform, limit = 20): string[] {
    const items = this.cacheRepo.getJson<TimelineCast[]>(timelineKey(platform)) ?? [];
    return items.slice(0, limit).map((item) => item.text);
  }

  listRecentTimelineCasts(platform: Platform, limit = 20): TimelineCast[] {
    const items = this.cacheRepo.getJson<TimelineCast[]>(timelineKey(platform)) ?? [];
    return items.slice(0, limit);
  }

  getTimelineSummary(platform: Platform): string | null {
    return this.cacheRepo.get(timelineSummaryKey(platform));
  }

  setTimelineSummary(platform: Platform, summary: string, ttlMs = TIMELINE_TTL_MS): void {
    this.cacheRepo.set(timelineSummaryKey(platform), summary, ttlMs);
  }

  summarizeTimelineContext(platform: Platform, limit = 30): string {
    const items = (this.cacheRepo.getJson<TimelineCast[]>(timelineKey(platform)) ?? []).slice(0, limit);
    return summarizeTexts(
      items.map((item) => item.text),
      "timeline"
    );
  }

  setMarketQuotes(quotes: MarketQuote[]): void {
    for (const quote of quotes) {
      this.cacheRepo.setJson(marketQuoteKey(quote.symbol), quote, MARKET_TTL_MS);
    }
  }

  getMarketSnapshot(symbols: string[]): MarketQuote[] {
    const snapshot: MarketQuote[] = [];
    for (const symbol of symbols) {
      const cached = this.cacheRepo.getJson<MarketQuote>(marketQuoteKey(symbol));
      if (cached) {
        snapshot.push(cached);
      }
    }
    return snapshot;
  }

  setNewsItems(items: NewsItem[]): void {
    const existing = this.cacheRepo.getJson<NewsItem[]>(newsItemsKey()) ?? [];
    const byKey = new Map<string, NewsItem>();

    for (const item of [...items, ...existing]) {
      const key = `${item.source}:${item.externalId}:${item.url}`;
      if (!byKey.has(key)) {
        byKey.set(key, item);
      }
    }

    const merged = [...byKey.values()]
      .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
      .slice(0, MAX_NEWS_ITEMS);

    this.cacheRepo.setJson(newsItemsKey(), merged, NEWS_TTL_MS);
  }

  listRecentNews(limit = 20): NewsItem[] {
    const items = this.cacheRepo.getJson<NewsItem[]>(newsItemsKey()) ?? [];
    return items.slice(0, limit);
  }

  setNewsSummary(summary: string, ttlMs = NEWS_TTL_MS): void {
    this.cacheRepo.set(newsSummaryKey(), summary, ttlMs);
  }

  summarizeNewsContext(limit = 30): string {
    const items = (this.cacheRepo.getJson<NewsItem[]>(newsItemsKey()) ?? []).slice(0, limit);
    return summarizeTexts(
      items.map((item) => item.title),
      "news"
    );
  }

  getNewsSummary(): string | null {
    return this.cacheRepo.get(newsSummaryKey());
  }
}

function timelineKey(platform: Platform): string {
  return `context:timeline:${platform}:recent`;
}

function timelineSummaryKey(platform: Platform): string {
  return `context:timeline:${platform}:summary`;
}

function marketQuoteKey(symbol: string): string {
  return `context:market:${symbol.toUpperCase()}`;
}

function newsItemsKey(): string {
  return "context:news:recent";
}

function newsSummaryKey(): string {
  return "context:news:summary";
}

function summarizeTexts(texts: string[], label: "timeline" | "news"): string {
  const cleaned = texts
    .map((text) => cleanText(text))
    .filter((text) => text.length > 0)
    .slice(0, 40);

  if (cleaned.length === 0) {
    return label === "timeline" ? "No timeline context available" : "No news context available";
  }

  const themes = extractThemes(cleaned, 5);
  const snippets = extractSnippets(cleaned, 3);

  const parts = [
    themes.length > 0 ? `Themes: ${themes.join(", ")}` : null,
    snippets.length > 0 ? `${label === "timeline" ? "Pulse" : "Headlines"}: ${snippets.join(" || ")}` : null
  ].filter((value): value is string => !!value);

  if (parts.length === 0) {
    return cleaned.slice(0, 4).join(" || ").slice(0, MAX_SUMMARY_LENGTH);
  }

  return parts.join(" | ").slice(0, MAX_SUMMARY_LENGTH);
}

function cleanText(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractThemes(texts: string[], limit: number): string[] {
  const counts = new Map<string, number>();

  for (const text of texts) {
    for (const token of tokenize(text)) {
      counts.set(token, (counts.get(token) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .filter((entry) => entry[1] >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map((entry) => entry[0]);
}

function extractSnippets(texts: string[], limit: number): string[] {
  const seen = new Set<string>();
  const snippets: string[] = [];

  for (const text of texts) {
    const normalized = text.toLowerCase();
    if (seen.has(normalized)) {
      continue;
    }

    seen.add(normalized);
    snippets.push(text.slice(0, MAX_SUMMARY_SNIPPET_LENGTH));
    if (snippets.length >= limit) {
      break;
    }
  }

  return snippets;
}

function tokenize(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 3)
    .filter((token) => !STOP_WORDS.has(token));

  return [...new Set(tokens)];
}
