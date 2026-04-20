import { resolveProvider } from "./providers/index.js";

let hasWarnedMissingModel = false;
let hasWarnedProviderError = false;

export type LlmModelRole = "orchestrator" | "writer";

const DEFAULT_PROVIDER = "bnkr";
const DEFAULT_ORCHESTRATOR_MODEL = "openai/gpt-5.3-codex";
const DEFAULT_WRITER_MODEL = "anthropic/claude-3-5-haiku-latest";

export function createLlmModelFromEnv(role: LlmModelRole): unknown | null {
  const providerName = (process.env.BOT_LLM_PROVIDER ?? DEFAULT_PROVIDER).trim();
  const modelId = resolveModelId(role);

  if (!modelId) {
    if (!hasWarnedMissingModel) {
      console.warn("[llm] model env vars not set; using fallback local responses");
      hasWarnedMissingModel = true;
    }
    return null;
  }

  try {
    const provider = resolveProvider(providerName);
    return provider.resolve(modelId);
  } catch (error) {
    if (!hasWarnedProviderError) {
      const message = error instanceof Error ? error.message : "unknown provider error";
      console.warn(`[llm] provider initialization failed: ${message}`);
      hasWarnedProviderError = true;
    }
    return null;
  }
}

function resolveModelId(role: LlmModelRole): string {
  const orchestrator =
    (process.env.BOT_LLM_ORCHESTRATOR_MODEL ?? process.env.BOT_LLM_MODEL ?? DEFAULT_ORCHESTRATOR_MODEL).trim();
  const writer =
    (process.env.BOT_LLM_WRITER_MODEL ?? process.env.BOT_LLM_MODEL ?? DEFAULT_WRITER_MODEL).trim();

  return role === "orchestrator" ? orchestrator : writer;
}
