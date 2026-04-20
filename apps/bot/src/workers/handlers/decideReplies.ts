import type { AppContext } from "../../runtime/context.js";
import { deterministicRange } from "../../utils/random.js";
import { fromNowMs } from "../../utils/time.js";
import { JOB_TYPES } from "../jobTypes.js";

export async function handleDecideReplies(context: AppContext): Promise<void> {
  const mentions = context.interactionsRepo.listUndecidedMentions(25);
  const hasMarketContext =
    context.contextCacheService.getMarketSnapshot(context.config.marketSymbols).length > 0;
  const hasTimelineContext =
    context.contextCacheService.getTimelineSummary("farcaster") !== null ||
    context.contextCacheService.listRecentTimelineTexts("farcaster", 1).length > 0;
  const hasNewsContext =
    context.contextCacheService.getNewsSummary() !== null ||
    context.contextCacheService.listRecentNews(1).length > 0;

  for (const mention of mentions) {
    const result = context.decisionEngine.decideMention(mention, {
      hasMarketContext,
      hasTimelineContext,
      hasNewsContext
    });
    context.interactionsRepo.setDecision(mention.id, result.decision, result.reason);

    if (result.decision !== "respond") {
      continue;
    }

    const seed = `${mention.id}:${mention.messageId ?? "no-message-id"}`;
    const delayMs = deterministicRange(
      seed,
      context.config.replyDelayMinMs,
      context.config.replyDelayMaxMs
    );

    context.jobsRepo.enqueue(
      JOB_TYPES.POST_REPLY,
      fromNowMs(delayMs),
      { interactionId: mention.id },
      3
    );
  }

  context.jobsRepo.enqueue(JOB_TYPES.DECIDE_REPLIES, fromNowMs(context.config.decisionIntervalMs));
}
