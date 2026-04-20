import type { AppContext } from "../../runtime/context.js";
import { JOB_TYPES } from "../jobTypes.js";
import { fromNowMs, nowIso } from "../../utils/time.js";

const LAST_FETCH_KEY = "news_last_fetch_at";

export async function handleFetchNews(context: AppContext): Promise<void> {
  const now = nowIso();
  const items = await context.news.fetchNews(context.config.newsFetchLimit);

  if (items.length > 0) {
    context.newsRepo.upsertItems(items);
    context.contextCacheService.setNewsItems(items);
    const summary = context.contextCacheService.summarizeNewsContext(30);
    context.contextCacheService.setNewsSummary(summary);
  }

  context.stateRepo.setString(LAST_FETCH_KEY, now);
  context.jobsRepo.enqueue(JOB_TYPES.INGEST_NEWS, fromNowMs(context.config.newsIntervalMs));
}
