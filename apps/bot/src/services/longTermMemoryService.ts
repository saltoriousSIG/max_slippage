import { createHash } from "node:crypto";
import type { LongTermMemory, MemorySourceKind } from "../domain/types.js";
import type { EmbeddingClient } from "../clients/embeddingClient.js";
import { LongTermMemoryRepository } from "../db/repositories/longTermMemoryRepo.js";

const MAX_SUMMARY_LENGTH = 280;
const MAX_KEYWORD_LENGTH = 24;
const MAX_KEYWORDS = 8;
const DEFAULT_IMPORTANCE = 50;
const EMBEDDING_DIM = 3072;
const HASH_PROJECTIONS = 4;

const STOP_WORDS = new Set([
  "about",
  "after",
  "again",
  "against",
  "also",
  "because",
  "before",
  "being",
  "between",
  "could",
  "does",
  "from",
  "have",
  "into",
  "just",
  "more",
  "most",
  "only",
  "over",
  "same",
  "such",
  "than",
  "that",
  "their",
  "them",
  "then",
  "there",
  "they",
  "this",
  "those",
  "through",
  "very",
  "what",
  "when",
  "where",
  "which",
  "while",
  "with",
  "would",
  "your"
]);

export class LongTermMemoryService {
  constructor(
    private readonly longTermMemoryRepo: LongTermMemoryRepository,
    private readonly embeddingClient: EmbeddingClient | null
  ) {}

  async remember(input: {
    sourceKind: MemorySourceKind;
    summary: string;
    keywords?: string[];
    importance?: number;
    userId?: string | null;
    interactionId?: number | null;
    metadataJson?: string | null;
  }): Promise<boolean> {
    const summary = normalizeSummary(input.summary);
    if (!summary) {
      return false;
    }

    const keywords = normalizeKeywords(input.keywords ?? []);
    const memoryKey = hashMemory(summary);
    const embedding = await this.embed([summary, keywords.join(" ")].join(" "));
    if (!embedding) {
      return false;
    }

    this.longTermMemoryRepo.upsert({
      memoryKey,
      sourceKind: input.sourceKind,
      summary,
      keywords,
      embedding,
      importance: clampImportance(input.importance),
      userId: input.userId ?? null,
      interactionId: input.interactionId ?? null,
      metadataJson: input.metadataJson ?? null
    });

    return true;
  }

  async recall(query: string, limit = 6): Promise<LongTermMemory[]> {
    const cappedLimit = Math.max(1, Math.min(20, Math.floor(limit)));
    const queryTokens = tokenize(query);
    if (queryTokens.length === 0) {
      return this.longTermMemoryRepo.listRecent(cappedLimit);
    }

    const embedding = await this.embed(queryTokens.join(" "));
    if (!embedding) {
      return this.longTermMemoryRepo.listRecent(cappedLimit);
    }

    const nearest = this.longTermMemoryRepo.listNearest(embedding, cappedLimit);
    if (nearest.length > 0) {
      return nearest;
    }

    return this.longTermMemoryRepo.listRecent(cappedLimit);
  }

  listRecent(limit = 10): LongTermMemory[] {
    const cappedLimit = Math.max(1, Math.min(200, Math.floor(limit)));
    return this.longTermMemoryRepo.listRecent(cappedLimit);
  }

  private async embed(text: string): Promise<number[] | null> {
    if (this.embeddingClient) {
      const remote = await this.embeddingClient.embedText(text);
      if (remote && remote.length === this.embeddingClient.dimensions) {
        if (this.embeddingClient.dimensions === EMBEDDING_DIM) {
          return remote;
        }

        return projectVectorToDimensions(remote, EMBEDDING_DIM);
      }

      return null;
    }

    return embedTextFallback(text);
  }
}

function normalizeSummary(summary: string): string | null {
  const compact = summary.replace(/\s+/g, " ").trim();
  if (compact.length < 18) {
    return null;
  }

  return compact.slice(0, MAX_SUMMARY_LENGTH);
}

function normalizeKeywords(keywords: string[]): string[] {
  const normalized = keywords
    .map((keyword) => keyword.trim().toLowerCase())
    .filter((keyword) => keyword.length >= 3)
    .map((keyword) => keyword.slice(0, MAX_KEYWORD_LENGTH));

  return [...new Set(normalized)].slice(0, MAX_KEYWORDS);
}

function hashMemory(summary: string): string {
  return createHash("sha256").update(summary.toLowerCase()).digest("hex");
}

function clampImportance(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_IMPORTANCE;
  }

  return Math.max(1, Math.min(100, Math.round(value)));
}

function tokenize(text: string): string[] {
  const normalized = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 3)
    .filter((token) => !STOP_WORDS.has(token));

  return [...new Set(normalized)];
}

function embedTextFallback(text: string): number[] {
  const tokens = tokenize(text);
  const vector = new Array<number>(EMBEDDING_DIM).fill(0);
  if (tokens.length === 0) {
    return vector;
  }

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!token) {
      continue;
    }

    projectTokenIntoVector(token, vector, 1);

    const next = tokens[index + 1];
    if (next) {
      projectTokenIntoVector(`${token}_${next}`, vector, 0.6);
    }
  }

  return normalizeVector(vector);
}

function projectTokenIntoVector(token: string, vector: number[], tokenWeight: number): void {
  const hash = createHash("sha256").update(token).digest();

  for (let i = 0; i < HASH_PROJECTIONS; i += 1) {
    const bucket = hash.readUInt16BE(i * 2) % EMBEDDING_DIM;
    const sign = ((hash[16 + i] ?? 0) & 1) === 0 ? 1 : -1;
    const projectionWeight = tokenWeight / (i + 1);
    vector[bucket] = (vector[bucket] ?? 0) + sign * projectionWeight;
  }
}

function normalizeVector(vector: number[]): number[] {
  let squaredNorm = 0;
  for (const value of vector) {
    squaredNorm += value * value;
  }

  const norm = Math.sqrt(squaredNorm);
  if (!Number.isFinite(norm) || norm <= 0) {
    return vector;
  }

  return vector.map((value) => value / norm);
}

function projectVectorToDimensions(vector: number[], dimensions: number): number[] {
  if (vector.length === dimensions) {
    return normalizeVector(vector);
  }

  const projected = new Array<number>(dimensions).fill(0);
  for (let i = 0; i < vector.length; i += 1) {
    const value = vector[i];
    if (typeof value !== "number") {
      continue;
    }

    const slot = i % dimensions;
    projected[slot] = (projected[slot] ?? 0) + value;
  }

  return normalizeVector(projected);
}
