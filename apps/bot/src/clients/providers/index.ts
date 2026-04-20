import { bnkrProvider } from "./bnkr.js";
import type { ProviderModule } from "./types.js";

const PROVIDERS: Record<string, ProviderModule> = {
  bnkr: bnkrProvider
};

export function resolveProvider(providerName: string): ProviderModule {
  const provider = PROVIDERS[providerName.toLowerCase()];
  if (!provider) {
    throw new Error(`Unsupported LLM provider: ${providerName}`);
  }
  return provider;
}
