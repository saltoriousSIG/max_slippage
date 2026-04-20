import type { AppContext } from "../../runtime/context.js";
import { buildPromptContext } from "../../brain/contextBuilder.js";
import { randomInt } from "../../utils/random.js";
import { fromNowMs } from "../../utils/time.js";
import { JOB_TYPES } from "../jobTypes.js";

export async function handlePostAutocast(context: AppContext): Promise<void> {
  const timelineTexts = context.contextCacheService.listRecentTimelineTexts("farcaster", 20);
  const timelineRollupSummary = context.contextCacheService.getTimelineSummary("farcaster");
  const recentNewsTitles = context.contextCacheService.listRecentNews(10).map((item) => item.title);
  const longTermMemories = (await context.longTermMemoryService.recall(
    [timelineRollupSummary ?? "", ...timelineTexts.slice(0, 6), ...recentNewsTitles.slice(0, 4)].join(" "),
    6
  ))
    .map((memory) => memory.summary);

  const promptContext = buildPromptContext({
    user: null,
    recentUserMessages: [],
    timelineTexts,
    timelineRollupSummary,
    marketQuotes: context.contextCacheService.getMarketSnapshot(context.config.marketSymbols),
    newsSummary: context.contextCacheService.getNewsSummary(),
    recentNewsTitles,
    longTermMemories
  });

  const castText = await context.llm.generateAutocast({ context: promptContext });
  const publishResult = await context.messagingService.publishPost({
    platform: "farcaster",
    text: castText
  });

  const outboundInteractionId = context.interactionsRepo.recordOutboundAutopost({
    messageId: publishResult.platformMessageId,
    text: castText,
    platform: "farcaster",
    metadataJson: JSON.stringify({ kind: "autonomous" })
  });

  await context.personaEvolutionService.reflectAndEvolve({
    eventType: "autocast",
    inboundText: null,
    outboundText: castText,
    userSummary: null,
    userId: null,
    interactionId: outboundInteractionId
  });

  const nextDelay = randomInt(context.config.autocastMinMs, context.config.autocastMaxMs);
  context.jobsRepo.enqueue(JOB_TYPES.POST_AUTOCAST, fromNowMs(nextDelay));
}
