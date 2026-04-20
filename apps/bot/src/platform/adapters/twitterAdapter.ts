import type { PlatformAdapter } from "../adapter.js";
import { createCapabilities, type ActionKind, type ActionRequest, type ActionResultMap } from "../types.js";

export class TwitterPlatformAdapter implements PlatformAdapter {
  readonly platform = "twitter" as const;
  readonly capabilities = createCapabilities();

  async execute(_request: ActionRequest): Promise<ActionResultMap[ActionKind]> {
    throw new Error("Twitter adapter is not implemented yet");
  }
}
