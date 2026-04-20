import type { FarcasterClient } from "../../clients/farcasterClient.js";
import type { PlatformAdapter } from "../adapter.js";
import { createCapabilities, type ActionKind, type ActionRequest, type ActionResultMap } from "../types.js";

export class FarcasterPlatformAdapter implements PlatformAdapter {
  readonly platform = "farcaster" as const;

  readonly capabilities = createCapabilities({
    fetch_mentions: true,
    fetch_timeline: true,
    get_profile: true,
    publish_post: true,
    publish_reply: true
  });

  constructor(private readonly client: FarcasterClient) {}

  async execute(request: ActionRequest): Promise<ActionResultMap[ActionKind]> {
    switch (request.kind) {
      case "fetch_mentions": {
        const page = await this.client.fetchMentions(request.payload.cursor);
        return { items: page.items, nextCursor: page.nextCursor };
      }
      case "fetch_timeline": {
        const page = await this.client.fetchTimeline(request.payload.cursor);
        return { items: page.items, nextCursor: page.nextCursor };
      }
      case "get_profile": {
        const fid = parseFid(request.payload.platformUserId);
        const profile = await this.client.fetchUserProfile(fid);
        return { profile };
      }
      case "publish_post": {
        const result = await this.client.publishCast({ text: request.payload.text });
        return { platformMessageId: result.castHash, rawJson: null };
      }
      case "publish_reply": {
        const result = await this.client.publishCast({
          text: request.payload.text,
          replyToCastHash: request.payload.replyToMessageId
        });
        return { platformMessageId: result.castHash, rawJson: null };
      }
      default: {
        throw new Error(`Unsupported action kind in farcaster adapter: ${(request as { kind: string }).kind}`);
      }
    }
  }
}

function parseFid(platformUserId: string): number {
  const fid = Number(platformUserId);
  if (!Number.isInteger(fid) || fid <= 0) {
    throw new Error(`Invalid farcaster fid: ${platformUserId}`);
  }

  return fid;
}
