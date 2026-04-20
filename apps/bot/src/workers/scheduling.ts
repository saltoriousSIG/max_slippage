import type { AppContext } from "../runtime/context.js";
import { fromNowMs, nowIso } from "../utils/time.js";
import { randomInt } from "../utils/random.js";
import { JOB_TYPES } from "./jobTypes.js";

export function bootstrapRecurringJobs(context: AppContext): void {
  const immediate = nowIso();

  context.jobsRepo.ensureActive(JOB_TYPES.INGEST_MENTIONS, immediate);
  context.jobsRepo.ensureActive(JOB_TYPES.INGEST_TIMELINE, immediate);
  context.jobsRepo.ensureActive(JOB_TYPES.INGEST_MARKET, immediate);
  context.jobsRepo.ensureActive(JOB_TYPES.INGEST_NEWS, immediate);
  context.jobsRepo.ensureActive(JOB_TYPES.SYNTHESIZE_CONTEXT, fromNowMs(15_000));
  context.jobsRepo.ensureActive(JOB_TYPES.DECIDE_REPLIES, fromNowMs(5_000));

  const delay = randomInt(context.config.autocastMinMs, context.config.autocastMaxMs);
  context.jobsRepo.ensureActive(JOB_TYPES.POST_AUTOCAST, fromNowMs(delay));
}
