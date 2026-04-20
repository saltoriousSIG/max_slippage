import type { AppContext } from "../../runtime/context.js";
import { JOB_TYPES } from "../jobTypes.js";
import { fromNowMs } from "../../utils/time.js";

const CURSOR_KEY = "mentions_cursor";
const PLATFORM = "farcaster" as const;

export async function handleFetchMentions(context: AppContext): Promise<void> {
  const cursor = context.stateRepo.getString(CURSOR_KEY);
  const page = await context.messagingService.fetchMentions(PLATFORM, cursor);

  console.log(
    `[bot] mentions fetched count=${page.items.length} cursor_in=${cursor ?? "none"} cursor_out=${page.nextCursor ?? "none"}`
  );

  for (const mention of page.items) {
    const profileSummary = mention.author.profileSummary ?? buildProfileSummary(mention.author.bio, mention.author.username);
    const author = {
      ...mention.author,
      profileSummary
    };

    const userId = context.identityService.resolveOrCreateUser({
      platform: PLATFORM,
      platformUserId: mention.author.fid.toString(),
      username: mention.author.username,
      profileJson: mention.author.profileRawJson,
      displayName: mention.author.displayName,
      bio: mention.author.bio,
      profileSummary,
      pfpUrl: mention.author.pfpUrl,
      followerCount: mention.author.followerCount,
      followingCount: mention.author.followingCount
    });

    const parentInteraction = mention.parentCastHash
      ? context.interactionsRepo.getByPlatformMessage(PLATFORM, mention.parentCastHash)
      : null;

    const triggerType =
      parentInteraction && parentInteraction.direction === "outbound"
        ? "reply_to_bot"
        : "mention";

    context.interactionsRepo.recordInboundMention(
      {
        ...mention,
        author
      },
      {
        platform: PLATFORM,
        triggerType,
        userId,
        platformUserId: mention.author.fid.toString(),
        messageId: mention.castHash,
        parentMessageId: mention.parentCastHash,
        conversationId: mention.threadRootHash
      }
    );

    console.log(
      `[bot] mention ingested cast_hash=${mention.castHash} author_fid=${mention.author.fid} trigger=${triggerType}`
    );
  }

  if (page.nextCursor) {
    context.stateRepo.setString(CURSOR_KEY, page.nextCursor);
  }

  context.jobsRepo.ensureActive(JOB_TYPES.DECIDE_REPLIES, fromNowMs(1_000));
  context.jobsRepo.enqueue(JOB_TYPES.INGEST_MENTIONS, fromNowMs(context.config.mentionIntervalMs));
}

function buildProfileSummary(bio: string | null, username: string | null): string {
  const parts = [
    username ? `@${username}` : null,
    bio ? bio.slice(0, 140) : null
  ].filter((value): value is string => value !== null);

  return parts.length > 0 ? parts.join(" | ") : "User profile pending enrichment";
}
