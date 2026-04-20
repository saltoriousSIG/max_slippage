import type { Platform, UserRecord } from "../domain/types.js";
import { UsersRepository } from "../db/repositories/usersRepo.js";

export interface ResolveOrCreateUserInput {
  platform: Platform;
  platformUserId: string;
  username: string | null;
  profileJson: string | null;
  userId?: string;
  displayName?: string | null;
  bio?: string | null;
  profileSummary?: string | null;
  pfpUrl?: string | null;
  followerCount?: number | null;
  followingCount?: number | null;
}

export class IdentityService {
  constructor(private readonly usersRepo: UsersRepository) {}

  resolveOrCreateUser(input: ResolveOrCreateUserInput): string {
    return this.usersRepo.upsert(input);
  }

  getUserById(userId: string): UserRecord | null {
    return this.usersRepo.getByUserId(userId);
  }

  resolveUserId(platform: Platform, platformUserId: string): string | null {
    return this.usersRepo.getByPlatformAccount(platform, platformUserId)?.userId ?? null;
  }

  markReplied(input: {
    userId: string;
    messageId: string;
    parentMessageId: string | null;
    interactionId: number | null;
  }): void {
    this.usersRepo.markReplied(input);
  }

  updateMemorySummary(userId: string, memorySummary: string): void {
    this.usersRepo.updateMemorySummary(userId, memorySummary);
  }
}
