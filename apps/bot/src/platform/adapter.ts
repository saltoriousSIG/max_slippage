import type { Platform } from "../domain/types.js";
import type { ActionKind, ActionRequest, ActionResultMap, PlatformCapabilities } from "./types.js";

export interface PlatformAdapter {
  platform: Platform;
  capabilities: PlatformCapabilities;
  execute(request: ActionRequest): Promise<ActionResultMap[ActionKind]>;
}
