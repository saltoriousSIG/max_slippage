import { createHmac, timingSafeEqual } from "node:crypto";
import express from "express";
import type { Request } from "express";
import type { AppContext } from "../runtime/context.js";
import { JOB_TYPES } from "../workers/jobTypes.js";
import { fromNowMs } from "../utils/time.js";

export interface WebhookServerHandle {
  close(): Promise<void>;
}

export async function startWebhookServer(context: AppContext): Promise<WebhookServerHandle> {
  const app = express();
  app.use(
    express.json({
      limit: "512kb",
      verify: (request, _response, buffer) => {
        (request as Request & { rawBody?: string }).rawBody = buffer.toString("utf8");
      }
    })
  );

  const neynarPath = normalizePath(context.config.webhookNeynarPath);

  app.get("/healthz", (_request, response) => {
    response.status(200).json({ ok: true });
  });

  app.post(neynarPath, (request, response) => {
    const idempotencyKey = getHeaderValue(request.headers["x-convoy-idempotency-key"]);
    console.log(
      `[bot] webhook received path=${neynarPath} idempotency_key=${idempotencyKey ?? "missing"} ip=${request.ip ?? "unknown"}`
    );

    const signatureResult = verifyNeynarSignature(request, context.config.neynarWebhookSecret);
    if (!signatureResult.ok) {
      console.warn(
        `[bot] webhook rejected idempotency_key=${idempotencyKey ?? "missing"} reason=${signatureResult.reason}`
      );
      response.status(401).json({ ok: false, error: signatureResult.reason });
      return;
    }

    const event = parseWebhookEvent(request.body);
    console.log(
      `[bot] webhook validated idempotency_key=${idempotencyKey ?? "missing"} event_type=${event.type ?? "unknown"} cast_hash=${event.castHash ?? "none"}`
    );

    context.jobsRepo.enqueue(JOB_TYPES.INGEST_MENTIONS, fromNowMs(0), {
      source: "webhook",
      eventType: event.type,
      eventCastHash: event.castHash
    });
    context.jobsRepo.ensureActive(JOB_TYPES.DECIDE_REPLIES, fromNowMs(1_000), {
      source: "webhook"
    });

    console.log(
      `[bot] webhook jobs enqueued event_type=${event.type ?? "unknown"} cast_hash=${event.castHash ?? "none"} jobs=ingest_mentions,decide_replies`
    );

    response.status(202).json({
      ok: true,
      queued: true,
      receivedAt: new Date().toISOString(),
      eventType: event.type,
      castHash: event.castHash
    });
  });

  const server = await new Promise<import("node:http").Server>((resolve) => {
    const running = app.listen(context.config.webhookPort, context.config.webhookHost, () => {
      resolve(running);
    });
  });

  console.log(
    `[bot] webhook server listening on http://${context.config.webhookHost}:${context.config.webhookPort}${neynarPath}`
  );

  return {
    close: async () => {
      if (!server.listening) {
        return;
      }

      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            const maybeErrno = error as NodeJS.ErrnoException;
            if (maybeErrno.code === "ERR_SERVER_NOT_RUNNING") {
              resolve();
              return;
            }

            reject(error);
            return;
          }

          resolve();
        });
      });
    }
  };
}

function normalizePath(path: string): string {
  const trimmed = path.trim();
  if (!trimmed) {
    return "/webhooks/neynar";
  }

  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

function parseWebhookEvent(body: unknown): { type: string | null; castHash: string | null } {
  if (!body || typeof body !== "object") {
    return { type: null, castHash: null };
  }

  const payload = body as Record<string, unknown>;
  const type = typeof payload.type === "string" ? payload.type : null;
  const data = payload.data && typeof payload.data === "object" ? (payload.data as Record<string, unknown>) : null;
  const cast = data?.cast && typeof data.cast === "object" ? (data.cast as Record<string, unknown>) : null;
  const castHash =
    typeof cast?.hash === "string"
      ? cast.hash
      : typeof data?.hash === "string"
        ? data.hash
        : null;

  return { type, castHash };
}

function verifyNeynarSignature(
  request: Request,
  webhookSecret: string
): { ok: true } | { ok: false; reason: string } {
  const idempotencyKey = getHeaderValue(request.headers["x-convoy-idempotency-key"]);
  const signature = getHeaderValue(request.headers["x-neynar-signature"]);
  if (!idempotencyKey) {
    return { ok: false, reason: "missing idempotency key" };
  }

  if (!signature) {
    return { ok: false, reason: "missing neynar signature" };
  }

  const rawBody = (request as Request & { rawBody?: string }).rawBody;
  if (!rawBody) {
    return { ok: false, reason: "missing raw request body" };
  }

  const expected = createHmac("sha512", webhookSecret).update(rawBody).digest("hex");
  if (!constantTimeEquals(expected, signature)) {
    return { ok: false, reason: "invalid neynar signature" };
  }

  return { ok: true };
}

function getHeaderValue(header: string | string[] | undefined): string | null {
  const value = Array.isArray(header) ? header[0] : header;
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

function constantTimeEquals(expected: string, actual: string): boolean {
  const left = Buffer.from(expected, "utf8");
  const right = Buffer.from(actual, "utf8");
  if (left.length !== right.length) {
    return false;
  }

  return timingSafeEqual(left, right);
}
