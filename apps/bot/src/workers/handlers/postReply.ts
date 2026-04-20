import type { AppContext } from "../../runtime/context.js";
import type { JobPayloadPostReply } from "../../domain/types.js";
import { buildPromptContext } from "../../brain/contextBuilder.js";

export async function handlePostReply(context: AppContext, payloadJson: string | null): Promise<void> {
  const payload = parsePayload(payloadJson);
  if (!payload) {
    return;
  }

  const interaction = context.interactionsRepo.getById(payload.interactionId);
  if (!interaction || interaction.platform !== "farcaster") {
    return;
  }

  const replyToMessageId = interaction.messageId;
  if (!replyToMessageId) {
    return;
  }

  const platformUserId = interaction.platformUserId;
  let userId = interaction.userId;
  if (!userId && platformUserId) {
    userId = context.identityService.resolveUserId("farcaster", platformUserId);
  }

  let user = userId ? context.identityService.getUserById(userId) : null;
  if (!user && platformUserId) {
    const profileResult = await context.messagingService.getProfile("farcaster", platformUserId);
    if (profileResult.profile) {
      userId = context.identityService.resolveOrCreateUser({
        platform: "farcaster",
        platformUserId,
        username: profileResult.profile.username,
        profileJson: profileResult.profile.profileRawJson,
        displayName: profileResult.profile.displayName,
        bio: profileResult.profile.bio,
        profileSummary: profileResult.profile.profileSummary,
        pfpUrl: profileResult.profile.pfpUrl,
        followerCount: profileResult.profile.followerCount,
        followingCount: profileResult.profile.followingCount
      });
      user = context.identityService.getUserById(userId);
    }
  }

  const recentUserMessages = userId ? context.interactionsRepo.listRecentMessagesByUserId(userId, 8) : [];
  const longTermMemories = (await context.longTermMemoryService.recall(
    [interaction.text, ...recentUserMessages.slice(0, 4)].join(" "),
    6
  ))
    .map((memory) => memory.summary);

  const promptContext = buildPromptContext({
    user,
    recentUserMessages,
    timelineTexts: context.contextCacheService.listRecentTimelineTexts("farcaster", 20),
    timelineRollupSummary: context.contextCacheService.getTimelineSummary("farcaster"),
    marketQuotes: context.contextCacheService.getMarketSnapshot(context.config.marketSymbols),
    newsSummary: context.contextCacheService.getNewsSummary(),
    recentNewsTitles: context.contextCacheService.listRecentNews(10).map((item) => item.title),
    longTermMemories
  });

  const useTools = interaction.decisionReason === "reply_with_tools";
  const replyTools = useTools
    ? context.llmToolingService.createReplyTools({
        platform: "farcaster",
        userId,
        marketSymbols: context.config.marketSymbols
      })
    : undefined;

  const replyText = await context.llm.generateReply({
    incomingText: interaction.text,
    context: promptContext,
    ...(replyTools ? { tools: replyTools, maxSteps: 3 } : {})
  });

  const publishResult = await context.messagingService.publishReply({
    platform: "farcaster",
    text: replyText,
    replyToMessageId,
    idempotencyKey: `reply:${interaction.id}`
  });

  const outboundReplyInteractionId = context.interactionsRepo.recordOutboundReply({
    userId,
    platform: "farcaster",
    messageId: publishResult.platformMessageId,
    parentMessageId: interaction.messageId,
    conversationId: interaction.conversationId,
    ...(platformUserId ? { platformUserId } : {}),
    usernameAtEvent: interaction.usernameAtEvent,
    userMetricsJson: interaction.userMetricsJson,
    text: replyText,
    metadataJson: JSON.stringify({ sourceInteractionId: interaction.id })
  });

  if (userId) {
    context.identityService.markReplied({
      userId,
      messageId: publishResult.platformMessageId,
      parentMessageId: interaction.messageId,
      interactionId: outboundReplyInteractionId
    });
  }

  await context.personaEvolutionService.reflectAndEvolve({
    eventType: "reply",
    inboundText: interaction.text,
    outboundText: replyText,
    userSummary: promptContext.userSummary,
    userId,
    interactionId: interaction.id
  });
}

function parsePayload(payloadJson: string | null): JobPayloadPostReply | null {
  if (!payloadJson) {
    return null;
  }

  try {
    const payload = JSON.parse(payloadJson) as Partial<JobPayloadPostReply>;
    if (typeof payload.interactionId !== "number") {
      return null;
    }

    return { interactionId: payload.interactionId };
  } catch {
    return null;
  }
}
