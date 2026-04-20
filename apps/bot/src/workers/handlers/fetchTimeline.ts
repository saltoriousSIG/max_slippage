import type { AppContext } from "../../runtime/context.js";
import { JOB_TYPES } from "../jobTypes.js";
import { fromNowMs } from "../../utils/time.js";

const CURSOR_KEY = "timeline_cursor";
const PLATFORM = "farcaster" as const;

export async function handleFetchTimeline(context: AppContext): Promise<void> {
  const cursor = context.stateRepo.getString(CURSOR_KEY);
  const page = await context.messagingService.fetchTimeline(PLATFORM, cursor);

  context.contextCacheService.mergeTimelineCasts(PLATFORM, page.items);
  const summary = context.contextCacheService.summarizeTimelineContext(PLATFORM, 30);
  context.contextCacheService.setTimelineSummary(PLATFORM, summary);

  for (const cast of page.items) {
    if (cast.fid !== null) {
      context.identityService.resolveOrCreateUser({
        platform: PLATFORM,
        platformUserId: cast.fid.toString(),
        username: cast.authorUsername,
        profileJson: cast.metadataJson
      });
    }
  }

  if (page.nextCursor) {
    context.stateRepo.setString(CURSOR_KEY, page.nextCursor);
  }

  context.jobsRepo.enqueue(JOB_TYPES.INGEST_TIMELINE, fromNowMs(context.config.timelineIntervalMs));
}
