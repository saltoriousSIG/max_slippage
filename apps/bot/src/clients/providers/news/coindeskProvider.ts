import type { NewsItem } from "../../../domain/types.js";
import type { NewsProvider } from "./types.js";

const BASE_URL = "https://data-api.coindesk.com/news/v1";

interface CoinDeskNewsResponse {
  Data?: CoinDeskNewsRow[];
  Err?: Record<string, unknown>;
}

interface CoinDeskNewsRow {
  ID?: number;
  GUID?: string;
  PUBLISHED_ON?: number;
  TITLE?: string;
  SUBTITLE?: string;
  URL?: string;
  BODY?: string;
  KEYWORDS?: string;
  CATEGORY_DATA?: CoinDeskNewsCategory[];
}

interface CoinDeskNewsCategory {
  CATEGORY?: string;
  NAME?: string;
}

export class CoinDeskNewsProvider implements NewsProvider {
  readonly name = "coindesk";

  async fetchNews(limit: number): Promise<NewsItem[]> {
    const effectiveLimit = Math.max(1, Math.floor(limit));
    const url = new URL(`${BASE_URL}/article/list`);
    url.searchParams.set("lang", "EN");
    url.searchParams.set("limit", effectiveLimit.toString());

    try {
      const response = await fetch(url.toString());
      if (!response.ok) {
        return [];
      }

      const payload = (await response.json()) as CoinDeskNewsResponse;
      if (hasApiError(payload.Err)) {
        return [];
      }

      const items = (payload.Data ?? [])
        .map((row) => mapNewsRow(row, this.name))
        .filter((item): item is NewsItem => item !== null);

      return items.slice(0, effectiveLimit);
    } catch {
      return [];
    }
  }
}

function mapNewsRow(row: CoinDeskNewsRow, source: string): NewsItem | null {
  const title = row.TITLE?.trim();
  const url = row.URL?.trim();
  const publishedOn = toFiniteNumber(row.PUBLISHED_ON);
  if (!title || !url || publishedOn === null) {
    return null;
  }

  const externalId =
    row.ID !== undefined
      ? String(row.ID)
      : row.GUID && row.GUID.trim().length > 0
        ? row.GUID.trim()
        : url;

  return {
    source,
    externalId,
    title,
    url,
    summary: summarize(row),
    categories: extractCategories(row),
    publishedAt: new Date(publishedOn * 1000).toISOString(),
    rawJson: JSON.stringify(row)
  };
}

function summarize(row: CoinDeskNewsRow): string | null {
  const summary = row.BODY?.trim() || row.SUBTITLE?.trim();
  if (!summary) {
    return null;
  }

  return summary.slice(0, 500);
}

function extractCategories(row: CoinDeskNewsRow): string | null {
  const categories = (row.CATEGORY_DATA ?? [])
    .map((category) => category.CATEGORY?.trim() || category.NAME?.trim())
    .filter((category): category is string => !!category);

  if (categories.length > 0) {
    return [...new Set(categories)].join(",");
  }

  const fallbackKeywords = row.KEYWORDS?.trim();
  return fallbackKeywords && fallbackKeywords.length > 0 ? fallbackKeywords : null;
}

function hasApiError(err: Record<string, unknown> | undefined): boolean {
  return !!err && Object.keys(err).length > 0;
}

function toFiniteNumber(value: unknown): number | null {
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}
