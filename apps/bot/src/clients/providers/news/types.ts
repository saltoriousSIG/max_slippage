import type { NewsItem } from "../../../domain/types.js";

export interface NewsProvider {
  name: string;
  fetchNews(limit: number): Promise<NewsItem[]>;
}
