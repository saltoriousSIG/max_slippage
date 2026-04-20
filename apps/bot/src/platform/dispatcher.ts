import type { Platform } from "../domain/types.js";
import type { PlatformAdapter } from "./adapter.js";
import type { ActionKind, ActionRequestByKind, ActionResultByKind } from "./types.js";

export class ActionDispatcher {
  private readonly adapterMap: Map<Platform, PlatformAdapter>;

  constructor(adapters: PlatformAdapter[]) {
    this.adapterMap = new Map(adapters.map((adapter) => [adapter.platform, adapter]));
  }

  supports(platform: Platform, kind: ActionKind): boolean {
    const adapter = this.adapterMap.get(platform);
    if (!adapter) {
      return false;
    }

    return adapter.capabilities[kind];
  }

  async dispatch<K extends ActionKind>(request: ActionRequestByKind<K>): Promise<ActionResultByKind<K>> {
    const adapter = this.adapterMap.get(request.platform);
    if (!adapter) {
      throw new Error(`No adapter registered for platform: ${request.platform}`);
    }

    if (!adapter.capabilities[request.kind]) {
      throw new Error(`Action '${request.kind}' is not supported for platform '${request.platform}'`);
    }

    const result = await adapter.execute(request);
    return result as ActionResultByKind<K>;
  }
}
