import type { AppContext } from "../../runtime/context.js";
import { JOB_TYPES } from "../jobTypes.js";
import { fromNowMs } from "../../utils/time.js";

const PLATFORM = "farcaster" as const;

export async function handleSynthesizeContext(context: AppContext): Promise<void> {
  const timelineCasts = context.contextCacheService.listRecentTimelineCasts(PLATFORM, 40);
  const timelineTexts = timelineCasts.map((cast) => {
    const author = cast.authorUsername ? `@${cast.authorUsername}` : "anon";
    return `${author}: ${cast.text}`;
  });
  const newsTitles = context.contextCacheService.listRecentNews(40).map((item) => item.title);
  const marketLines = context.contextCacheService
    .getMarketSnapshot(context.config.marketSymbols)
    .map((quote) => {
      const parts = [
        `${quote.symbol} ${quote.priceUsd.toFixed(2)}`,
        quote.change1hPct === null ? null : `1h ${quote.change1hPct.toFixed(2)}%`,
        quote.change24hPct === null ? null : `24h ${quote.change24hPct.toFixed(2)}%`
      ].filter((part): part is string => !!part);
      return parts.join(" ");
    });

  if (timelineTexts.length === 0 && newsTitles.length === 0) {
    context.jobsRepo.enqueue(
      JOB_TYPES.SYNTHESIZE_CONTEXT,
      fromNowMs(context.config.contextSummaryIntervalMs)
    );
    return;
  }

  const synthesis = await context.llm.synthesizeContext({
    timelineTexts,
    newsTitles,
    marketSnapshotLines: marketLines.slice(0, 2),
    existingTimelineSummary: context.contextCacheService.getTimelineSummary(PLATFORM),
    existingNewsSummary: context.contextCacheService.getNewsSummary()
  });

  if (synthesis.timelineSummary) {
    context.contextCacheService.setTimelineSummary(PLATFORM, synthesis.timelineSummary);
  }

  if (synthesis.newsSummary) {
    context.contextCacheService.setNewsSummary(synthesis.newsSummary);
  }

  context.jobsRepo.enqueue(JOB_TYPES.SYNTHESIZE_CONTEXT, fromNowMs(context.config.contextSummaryIntervalMs));
}
