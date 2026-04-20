import type { PlatformAdapter } from "../adapter.js";
import { createCapabilities, type ActionKind, type ActionRequest, type ActionResultMap } from "../types.js";

export class TwitchPlatformAdapter implements PlatformAdapter {
  readonly platform = "twitch" as const;
  readonly capabilities = createCapabilities();

  async execute(_request: ActionRequest): Promise<ActionResultMap[ActionKind]> {
    throw new Error("Twitch adapter is not implemented yet");
  }
}
