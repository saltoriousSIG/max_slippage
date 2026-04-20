import type { JobRecord } from "../domain/types.js";
import type { AppContext } from "../runtime/context.js";
import { handleDecideReplies } from "./handlers/decideReplies.js";
import { handleFetchMarket } from "./handlers/fetchMarket.js";
import { handleFetchMentions } from "./handlers/fetchMentions.js";
import { handleFetchNews } from "./handlers/fetchNews.js";
import { handleFetchTimeline } from "./handlers/fetchTimeline.js";
import { handlePostAutocast } from "./handlers/postAutocast.js";
import { handlePostReply } from "./handlers/postReply.js";
import { handleSynthesizeContext } from "./handlers/synthesizeContext.js";
import { bootstrapRecurringJobs } from "./scheduling.js";

export async function startWorkerRuntime(context: AppContext): Promise<void> {
  bootstrapRecurringJobs(context);
  console.log(`[bot] worker ${context.config.workerId} started`);

  while (true) {
    const jobs = context.jobsRepo.claimDue(context.config.workerId, context.config.jobBatchSize);

    if (jobs.length === 0) {
      await sleep(context.config.pollIntervalMs);
      continue;
    }

    for (const job of jobs) {
      await executeJob(context, job);
    }
  }
}

async function executeJob(context: AppContext, job: JobRecord): Promise<void> {
  const startedAt = Date.now();
  console.log(`[bot] job ${job.id} ${job.jobType} started (attempt ${job.attemptCount}/${job.maxAttempts})`);

  try {
    switch (job.jobType) {
      case "ingest_mentions":
        await handleFetchMentions(context);
        break;
      case "ingest_timeline":
        await handleFetchTimeline(context);
        break;
      case "ingest_market":
        await handleFetchMarket(context);
        break;
      case "ingest_news":
        await handleFetchNews(context);
        break;
      case "synthesize_context":
        await handleSynthesizeContext(context);
        break;
      case "decide_replies":
        await handleDecideReplies(context);
        break;
      case "post_reply":
        await handlePostReply(context, job.payloadJson);
        break;
      case "post_autocast":
        await handlePostAutocast(context);
        break;
      default:
        throw new Error(`Unknown job type: ${job.jobType as string}`);
    }

    context.jobsRepo.markCompleted(job.id);
    const elapsedMs = Date.now() - startedAt;
    console.log(`[bot] job ${job.id} ${job.jobType} completed in ${elapsedMs}ms`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown worker error";
    console.error(`[bot] job ${job.id} ${job.jobType} failed: ${message}`);
    context.jobsRepo.markFailed(job.id, message, backoffMs(job.attemptCount));
  }
}

function backoffMs(attemptCount: number): number {
  const base = 2_000;
  const cappedMultiplier = Math.min(attemptCount, 10);
  return base * cappedMultiplier;
}

async function sleep(milliseconds: number): Promise<void> {
  await new Promise<void>((resolve) => {
    setTimeout(() => resolve(), milliseconds);
  });
}
