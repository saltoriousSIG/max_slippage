interface OpenAiEmbeddingResponse {
  data?: Array<{ embedding?: number[] }>;
}

export interface EmbeddingClient {
  readonly name: string;
  readonly dimensions: number;
  embedText(text: string): Promise<number[] | null>;
}

interface OpenAiEmbeddingClientOptions {
  apiKey: string;
  baseURL: string;
  model: string;
  dimensions: number;
  timeoutMs: number;
}

const DEFAULT_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_MODEL = "text-embedding-3-large";
const DEFAULT_DIMENSIONS = 3072;
const DEFAULT_TIMEOUT_MS = 15_000;

let hasWarnedEmbeddingIssue = false;

export class OpenAiEmbeddingClient implements EmbeddingClient {
  readonly name = "openai";
  readonly dimensions: number;

  constructor(private readonly options: OpenAiEmbeddingClientOptions) {
    this.dimensions = options.dimensions;
  }

  async embedText(text: string): Promise<number[] | null> {
    const input = normalizeInput(text);
    if (!input) {
      return null;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.options.timeoutMs);

    try {
      const response = await fetch(joinUrl(this.options.baseURL, "embeddings"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.options.apiKey}`
        },
        body: JSON.stringify({
          model: this.options.model,
          input,
          dimensions: this.options.dimensions
        }),
        signal: controller.signal
      });

      if (!response.ok) {
        warnEmbeddingIssue(`remote embedding request failed with status=${response.status}`);
        return null;
      }

      const payload = (await response.json()) as OpenAiEmbeddingResponse;
      const vector = payload.data?.[0]?.embedding;
      if (!vector || vector.length !== this.options.dimensions) {
        warnEmbeddingIssue("remote embedding response had invalid dimensions");
        return null;
      }

      return normalizeVector(vector);
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown embedding error";
      warnEmbeddingIssue(`remote embedding request errored: ${message}`);
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }
}

export function createEmbeddingClientFromEnv(): EmbeddingClient | null {
  const required = parseBooleanEnv(process.env.BOT_EMBEDDING_REQUIRED, true);
  const apiKey = (process.env.BOT_EMBEDDING_API_KEY ?? "").trim();

  if (!apiKey) {
    if (required) {
      throw new Error(
        "Embedding client is required but no API key is configured. Set BOT_EMBEDDING_API_KEY."
      );
    }

    warnEmbeddingIssue("embedding client disabled: no API key found");
    return null;
  }

  const baseURL = (process.env.BOT_EMBEDDING_BASE_URL ?? DEFAULT_BASE_URL).trim();
  const model = (process.env.BOT_EMBEDDING_MODEL ?? DEFAULT_MODEL).trim();
  const dimensions = clampDimensions(process.env.BOT_EMBEDDING_DIMENSIONS, DEFAULT_DIMENSIONS);
  const timeoutMs = clampTimeoutMs(process.env.BOT_EMBEDDING_TIMEOUT_MS, DEFAULT_TIMEOUT_MS);

  return new OpenAiEmbeddingClient({
    apiKey,
    baseURL,
    model,
    dimensions,
    timeoutMs
  });
}

function normalizeInput(text: string): string | null {
  const compact = text.replace(/\s+/g, " ").trim();
  if (compact.length === 0) {
    return null;
  }

  return compact.slice(0, 8_000);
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

function parseBooleanEnv(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined) {
    return defaultValue;
  }

  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) {
    return true;
  }

  if (["0", "false", "no", "off"].includes(normalized)) {
    return false;
  }

  return defaultValue;
}

function clampDimensions(raw: string | undefined, defaultValue: number): number {
  if (!raw) {
    return defaultValue;
  }

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 64 || parsed > 3072) {
    return defaultValue;
  }

  return parsed;
}

function clampTimeoutMs(raw: string | undefined, defaultValue: number): number {
  if (!raw) {
    return defaultValue;
  }

  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1_000 || parsed > 120_000) {
    return defaultValue;
  }

  return Math.round(parsed);
}

function joinUrl(baseURL: string, endpoint: string): string {
  const base = baseURL.endsWith("/") ? baseURL : `${baseURL}/`;
  return new URL(endpoint, base).toString();
}

function warnEmbeddingIssue(message: string): void {
  if (!hasWarnedEmbeddingIssue) {
    console.warn(`[memory] ${message}`);
    hasWarnedEmbeddingIssue = true;
  }
}
