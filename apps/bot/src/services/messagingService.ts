import type { Platform } from "../domain/types.js";
import { OutboxActionsRepository } from "../db/repositories/outboxActionsRepo.js";
import { ActionDispatcher } from "../platform/dispatcher.js";
import type { ActionKind, ActionRequestByKind, ActionResultByKind } from "../platform/types.js";

export class MessagingService {
  constructor(
    private readonly dispatcher: ActionDispatcher,
    private readonly outboxActionsRepo: OutboxActionsRepository
  ) {}

  fetchMentions(platform: Platform, cursor: string | null): Promise<ActionResultByKind<"fetch_mentions">> {
    return this.dispatcher.dispatch({
      platform,
      kind: "fetch_mentions",
      payload: { cursor }
    });
  }

  fetchTimeline(platform: Platform, cursor: string | null): Promise<ActionResultByKind<"fetch_timeline">> {
    return this.dispatcher.dispatch({
      platform,
      kind: "fetch_timeline",
      payload: { cursor }
    });
  }

  getProfile(platform: Platform, platformUserId: string): Promise<ActionResultByKind<"get_profile">> {
    return this.dispatcher.dispatch({
      platform,
      kind: "get_profile",
      payload: { platformUserId }
    });
  }

  publishPost(input: {
    platform: Platform;
    text: string;
    idempotencyKey?: string;
  }): Promise<ActionResultByKind<"publish_post">> {
    const request: ActionRequestByKind<"publish_post"> = {
      platform: input.platform,
      kind: "publish_post",
      payload: { text: input.text },
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {})
    };

    return this.dispatchPublishPost(request);
  }

  publishReply(input: {
    platform: Platform;
    text: string;
    replyToMessageId: string;
    idempotencyKey?: string;
  }): Promise<ActionResultByKind<"publish_reply">> {
    const request: ActionRequestByKind<"publish_reply"> = {
      platform: input.platform,
      kind: "publish_reply",
      payload: {
        text: input.text,
        replyToMessageId: input.replyToMessageId
      },
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {})
    };

    return this.dispatchPublishReply(request);
  }

  supports(platform: Platform, action: ActionKind): boolean {
    return this.dispatcher.supports(platform, action);
  }

  private async dispatchPublishPost(
    request: ActionRequestByKind<"publish_post">
  ): Promise<ActionResultByKind<"publish_post">> {
    const outboxActionId = this.outboxActionsRepo.createRunning({
      platform: request.platform,
      actionKind: request.kind,
      payloadJson: JSON.stringify(request.payload),
      idempotencyKey: request.idempotencyKey ?? null
    });

    try {
      const result = await this.dispatcher.dispatch(request);
      this.outboxActionsRepo.markCompleted(outboxActionId, result.rawJson);
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown platform action error";
      this.outboxActionsRepo.markFailed(outboxActionId, message);
      throw error;
    }
  }

  private async dispatchPublishReply(
    request: ActionRequestByKind<"publish_reply">
  ): Promise<ActionResultByKind<"publish_reply">> {
    const outboxActionId = this.outboxActionsRepo.createRunning({
      platform: request.platform,
      actionKind: request.kind,
      payloadJson: JSON.stringify(request.payload),
      idempotencyKey: request.idempotencyKey ?? null
    });

    try {
      const result = await this.dispatcher.dispatch(request);
      this.outboxActionsRepo.markCompleted(outboxActionId, result.rawJson);
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown platform action error";
      this.outboxActionsRepo.markFailed(outboxActionId, message);
      throw error;
    }
  }
}
