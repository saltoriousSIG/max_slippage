import type { NewsItem } from "../domain/types.js";
import type { NewsProvider } from "./providers/news/types.js";

export interface NewsClient {
  fetchNews(limit: number): Promise<NewsItem[]>;
}

export class AggregatedNewsClient implements NewsClient {
  constructor(private readonly providers: NewsProvider[]) {}

  async fetchNews(limit: number): Promise<NewsItem[]> {
    if (this.providers.length === 0) {
      return [];
    }

    const merged: NewsItem[] = [];
    for (const provider of this.providers) {
      try {
        const items = await provider.fetchNews(limit);
        merged.push(...items);
      } catch {
        continue;
      }
    }

    const deduped = dedupeNews(merged);
    return deduped
      .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
      .slice(0, limit);
  }
}

export class StubNewsClient implements NewsClient {
  async fetchNews(_limit: number): Promise<NewsItem[]> {
    return [];
  }
}

function dedupeNews(items: NewsItem[]): NewsItem[] {
  const byKey = new Map<string, NewsItem>();
  for (const item of items) {
    const key = `${item.source}:${item.externalId}:${item.url}`;
    if (!byKey.has(key)) {
      byKey.set(key, item);
    }
  }

  return [...byKey.values()];
}
