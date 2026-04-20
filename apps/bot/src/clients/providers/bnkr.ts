import { createOpenAI } from "@ai-sdk/openai";
import type { ProviderModule } from "./types.js";

let instance: ReturnType<typeof createOpenAI> | null = null;

function getInstance() {
  if (!instance) {
    const apiKey = process.env.BNKR_API_KEY;
    instance = createOpenAI({
      baseURL: "https://llm.bankr.bot/v1",
      ...(apiKey ? { apiKey } : {})
    });
  }
  return instance;
}

export const bnkrProvider: ProviderModule = {
  name: "bnkr",
  supportsToolCalling: true,

  resolve(modelId: string) {
    return getInstance().chat(modelId);
  },

  getApiConfig() {
    const apiKey = process.env.BNKR_API_KEY;
    if (!apiKey) {
      throw new Error("BNKR_API_KEY not set");
    }

    return {
      baseURL: "https://llm.bankr.bot/v1",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": apiKey
      }
    };
  }
};
