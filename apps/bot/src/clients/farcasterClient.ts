import type { MentionEvent, TimelineCast, UserProfile } from "../domain/types.js";

export interface MentionsPage {
  items: MentionEvent[];
  nextCursor: string | null;
}

export interface TimelinePage {
  items: TimelineCast[];
  nextCursor: string | null;
}

export interface PublishCastInput {
  text: string;
  replyToCastHash?: string;
}

export interface FarcasterClient {
  fetchMentions(cursor: string | null): Promise<MentionsPage>;
  fetchTimeline(cursor: string | null): Promise<TimelinePage>;
  fetchUserProfile(fid: number): Promise<UserProfile | null>;
  publishCast(input: PublishCastInput): Promise<{ castHash: string }>;
  deleteCast(castHash: string): Promise<void>;
}

interface NeynarFarcasterClientOptions {
  apiKey: string;
  signerUuid: string;
  botFid: number;
  baseUrl?: string;
}

interface NeynarCursor {
  cursor: string | null;
}

interface NeynarUser {
  fid?: number;
  username?: string;
  display_name?: string;
  pfp_url?: string;
  follower_count?: number;
  following_count?: number;
  profile?: {
    bio?: {
      text?: string;
    };
  };
}

interface NeynarCast {
  hash?: string;
  text?: string;
  timestamp?: string;
  parent_hash?: string | null;
  thread_hash?: string | null;
  author?: NeynarUser;
}

interface NeynarNotificationsResponse {
  notifications?: NeynarNotification[];
  next?: NeynarCursor | null;
}

interface NeynarNotification {
  type?: string;
  cast?: NeynarCast;
}

interface NeynarFeedResponse {
  casts?: NeynarCast[];
  next?: NeynarCursor | null;
}

interface NeynarBulkUsersResponse {
  users?: NeynarUser[];
}

interface NeynarPublishCastResponse {
  cast?: {
    hash?: string;
  };
}

export class NeynarFarcasterClient implements FarcasterClient {
  private readonly baseUrl: string;

  constructor(private readonly options: NeynarFarcasterClientOptions) {
    this.baseUrl = (options.baseUrl ?? "https://api.neynar.com").replace(/\/+$/g, "");
  }

  async fetchMentions(cursor: string | null): Promise<MentionsPage> {
    const url = this.buildUrl("/v2/farcaster/notifications/", {
      fid: this.options.botFid.toString(),
      type: "mentions,replies,quotes",
      limit: "25",
      ...(cursor ? { cursor } : {})
    });

    const payload = await this.requestJson<NeynarNotificationsResponse>(url, { method: "GET" });
    const items = dedupeByCastHash(
      (payload.notifications ?? [])
        .map((notification) => mapMentionNotification(notification))
        .filter((mention): mention is MentionEvent => mention !== null)
    );

    return {
      items,
      nextCursor: payload.next?.cursor ?? null
    };
  }

  async fetchTimeline(cursor: string | null): Promise<TimelinePage> {
    const url = this.buildUrl("/v2/farcaster/feed/trending/", {
      provider: "neynar",
      time_window: "24h",
      limit: "10",
      ...(cursor ? { cursor } : {})
    });

    const payload = await this.requestJson<NeynarFeedResponse>(url, { method: "GET" });
    return {
      items: (payload.casts ?? [])
        .map((cast) => mapTimelineCast(cast))
        .filter((cast): cast is TimelineCast => cast !== null),
      nextCursor: payload.next?.cursor ?? null
    };
  }

  async fetchUserProfile(fid: number): Promise<UserProfile | null> {
    const url = this.buildUrl("/v2/farcaster/user/bulk/", { fids: fid.toString() });
    const payload = await this.requestJson<NeynarBulkUsersResponse>(url, { method: "GET" });
    const user = payload.users?.[0];
    return user ? mapUserProfile(user, fid) : null;
  }

  async publishCast(input: PublishCastInput): Promise<{ castHash: string }> {
    const payload = await this.requestJson<NeynarPublishCastResponse>(
      `${this.baseUrl}/v2/farcaster/cast/`,
      {
        method: "POST",
        body: JSON.stringify({
          signer_uuid: this.options.signerUuid,
          text: input.text,
          ...(input.replyToCastHash ? { parent: input.replyToCastHash } : {})
        })
      }
    );

    const castHash = payload.cast?.hash;
    if (!castHash || castHash.length === 0) {
      throw new Error("Neynar publish cast response missing cast hash");
    }

    return { castHash };
  }

  async deleteCast(castHash: string): Promise<void> {
    await this.requestJson<unknown>(`${this.baseUrl}/v2/farcaster/cast/`, {
      method: "DELETE",
      body: JSON.stringify({
        signer_uuid: this.options.signerUuid,
        target_hash: castHash
      })
    });
  }

  private buildUrl(pathname: string, query: Record<string, string>): string {
    const url = new URL(`${this.baseUrl}${pathname}`);
    for (const [key, value] of Object.entries(query)) {
      url.searchParams.set(key, value);
    }

    return url.toString();
  }

  private async requestJson<T>(url: string, init: RequestInit): Promise<T> {
    const response = await fetch(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": this.options.apiKey,
        ...(init.headers ?? {})
      }
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Neynar request failed (${response.status}): ${body.slice(0, 500)}`);
    }

    return (await response.json()) as T;
  }
}

export class StubFarcasterClient implements FarcasterClient {
  async fetchMentions(_cursor: string | null): Promise<MentionsPage> {
    return { items: [], nextCursor: null };
  }

  async fetchTimeline(_cursor: string | null): Promise<TimelinePage> {
    return { items: [], nextCursor: null };
  }

  async fetchUserProfile(_fid: number): Promise<UserProfile | null> {
    return null;
  }

  async publishCast(input: PublishCastInput): Promise<{ castHash: string }> {
    const castHash = `stub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    console.log(`[stub:farcaster] publishCast hash=${castHash} text=${input.text}`);
    return { castHash };
  }

  async deleteCast(castHash: string): Promise<void> {
    console.log(`[stub:farcaster] deleteCast hash=${castHash}`);
  }
}

function mapMentionNotification(notification: NeynarNotification): MentionEvent | null {
  const cast = notification.cast;
  const authorFid = toSafeInteger(cast?.author?.fid);
  if (!cast?.hash || !cast.text || !cast.timestamp || !cast.author || authorFid === null) {
    return null;
  }

  return {
    castHash: cast.hash,
    text: cast.text,
    postedAt: cast.timestamp,
    parentCastHash: cast.parent_hash ?? null,
    threadRootHash: cast.thread_hash ?? null,
    author: mapUserProfile(cast.author, authorFid)
  };
}

function mapTimelineCast(cast: NeynarCast): TimelineCast | null {
  if (!cast.hash || !cast.text || !cast.timestamp) {
    return null;
  }

  return {
    castHash: cast.hash,
    fid: toSafeInteger(cast.author?.fid),
    authorUsername: cast.author?.username ?? null,
    text: cast.text,
    postedAt: cast.timestamp,
    metadataJson: JSON.stringify(cast)
  };
}

function mapUserProfile(user: NeynarUser, fallbackFid = 0): UserProfile {
  const bio = user.profile?.bio?.text ?? null;
  const username = user.username ?? null;

  return {
    fid: toSafeInteger(user.fid) ?? fallbackFid,
    username,
    displayName: user.display_name ?? null,
    bio,
    profileSummary: buildProfileSummary(username, bio),
    pfpUrl: user.pfp_url ?? null,
    followerCount: toSafeInteger(user.follower_count),
    followingCount: toSafeInteger(user.following_count),
    profileRawJson: JSON.stringify(user)
  };
}

function buildProfileSummary(username: string | null, bio: string | null): string {
  const segments = [username ? `@${username}` : null, bio].filter((value): value is string => !!value);
  return segments.join(" | ").slice(0, 280);
}

function toSafeInteger(value: unknown): number | null {
  if (typeof value !== "number") {
    return null;
  }

  if (!Number.isInteger(value) || !Number.isFinite(value)) {
    return null;
  }

  return value;
}

function dedupeByCastHash(items: MentionEvent[]): MentionEvent[] {
  const map = new Map<string, MentionEvent>();
  for (const item of items) {
    if (!map.has(item.castHash)) {
      map.set(item.castHash, item);
    }
  }
  return [...map.values()];
}
