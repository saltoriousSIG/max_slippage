import type { MarketQuote, PromptContext, UserRecord } from "../domain/types.js";

export function buildPromptContext(input: {
  user: UserRecord | null;
  recentUserMessages: string[];
  timelineTexts: string[];
  timelineRollupSummary: string | null;
  marketQuotes: MarketQuote[];
  newsSummary: string | null;
  recentNewsTitles: string[];
  longTermMemories: string[];
}): PromptContext {
  const userSummary = buildUserSummary(input.user);
  const timelineSummary = buildTimelineSummary(input.timelineTexts, input.timelineRollupSummary);
  const marketSummary = buildMarketSummary(input.marketQuotes);
  const newsSummary = buildNewsSummary(input.newsSummary, input.recentNewsTitles);
  const longTermMemorySummary = buildLongTermMemorySummary(input.longTermMemories);

  return {
    userSummary,
    recentUserMessages: input.recentUserMessages,
    timelineSummary,
    marketSummary,
    newsSummary,
    longTermMemorySummary
  };
}

function buildUserSummary(user: UserRecord | null): string {
  if (!user) {
    return "Unknown user";
  }

  const parts = [
    user.username ? `username=${user.username}` : null,
    user.displayName ? `display_name=${user.displayName}` : null,
    user.bio ? `bio=${user.bio}` : null,
    user.profileSummary ? `summary=${user.profileSummary}` : null,
    user.followerCount !== null ? `followers=${user.followerCount}` : null
  ].filter((value): value is string => value !== null);

  const summary = parts.length > 0 ? parts.join(" | ") : "Known user with minimal profile data";
  return cap(summary, 420);
}

function buildTimelineSummary(timelineTexts: string[], rollupSummary: string | null): string {
  if (rollupSummary) {
    return cap(rollupSummary, 520);
  }

  if (timelineTexts.length === 0) {
    return "No timeline context available";
  }

  return cap(timelineTexts.slice(0, 8).join(" || "), 520);
}

function buildMarketSummary(marketQuotes: MarketQuote[]): string {
  if (marketQuotes.length === 0) {
    return "No market data available";
  }

  const summary = marketQuotes
    .map((quote) => {
      const pieces = [
        `${quote.symbol} $${quote.priceUsd.toFixed(2)}`,
        quote.change1hPct === null ? null : `1h ${quote.change1hPct.toFixed(2)}%`,
        quote.change24hPct === null ? null : `24h ${quote.change24hPct.toFixed(2)}%`
      ].filter((value): value is string => value !== null);

      return pieces.join(" ");
    })
    .join(" | ");

  return cap(summary, 420);
}

function buildNewsSummary(summary: string | null, recentNewsTitles: string[]): string {
  if (summary && summary.trim().length > 0) {
    return cap(summary, 520);
  }

  if (recentNewsTitles.length === 0) {
    return "No news context available";
  }

  return cap(recentNewsTitles.slice(0, 8).join(" || "), 520);
}

function buildLongTermMemorySummary(longTermMemories: string[]): string {
  if (longTermMemories.length === 0) {
    return "No long-term memory context available";
  }

  return cap(longTermMemories.slice(0, 6).join(" || "), 520);
}

function cap(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, Math.max(0, maxLength - 3))}...`;
}
