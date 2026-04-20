import type {
  ExperienceReflectionInput,
  ExperienceReflectionResult,
  LlmClient
} from "../clients/llmClient.js";
import { SystemPromptStore } from "../brain/systemPromptStore.js";
import { LongTermMemoryService } from "./longTermMemoryService.js";

interface ReflectAndEvolveInput {
  eventType: "reply" | "autocast";
  inboundText: string | null;
  outboundText: string;
  userSummary: string | null;
  userId: string | null;
  interactionId: number | null;
}

export class PersonaEvolutionService {
  constructor(
    private readonly llm: LlmClient,
    private readonly longTermMemoryService: LongTermMemoryService,
    private readonly systemPromptStore: SystemPromptStore
  ) {}

  async reflectAndEvolve(input: ReflectAndEvolveInput): Promise<void> {
    const outboundText = input.outboundText.trim();
    if (outboundText.length === 0) {
      return;
    }

    const recallQuery = [input.inboundText ?? "", outboundText].join(" ").trim();
    const relatedMemories = (await this.longTermMemoryService.recall(recallQuery, 5))
      .map((memory) => memory.summary);

    const reflectionInput: ExperienceReflectionInput = {
      eventType: input.eventType,
      inboundText: input.inboundText,
      outboundText,
      userSummary: input.userSummary,
      relatedMemories
    };

    let reflection: ExperienceReflectionResult;
    try {
      reflection = await this.llm.reflectExperience(reflectionInput);
    } catch {
      return;
    }

    if (reflection.shouldStoreMemory && reflection.memorySummary) {
      const importance = reflection.memoryImportance ?? undefined;

      await this.longTermMemoryService.remember({
        sourceKind: input.eventType,
        summary: reflection.memorySummary,
        keywords: reflection.memoryKeywords,
        ...(typeof importance === "number" ? { importance } : {}),
        userId: input.userId,
        interactionId: input.interactionId,
        metadataJson: JSON.stringify({
          inboundText: truncate(input.inboundText ?? "", 400),
          outboundText: truncate(outboundText, 400)
        })
      });
    }

    for (const update of reflection.promptUpdates.slice(0, 2)) {
      this.systemPromptStore.appendLearnedUpdate(update.section, update.insight);
    }
  }
}

function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, Math.max(0, maxLength - 3))}...`;
}
