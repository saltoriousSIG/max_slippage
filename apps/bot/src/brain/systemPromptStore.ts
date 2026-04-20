import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PromptSection } from "../domain/types.js";

const FILE_BY_SECTION: Record<PromptSection, string> = {
  SOUL: "SOUL.md",
  BRAIN: "BRAIN.md",
  IMPERATIVE: "IMPERATIVE.md"
};

const LEARNED_SECTION_TITLE = "## Learned Updates";

export class SystemPromptStore {
  constructor(private readonly promptsDirectory = resolvePromptsDirectory()) {}

  readSection(section: PromptSection): string | null {
    const filePath = this.resolveFilePath(section);
    if (!existsSync(filePath)) {
      return null;
    }

    const content = readFileSync(filePath, "utf8").trim();
    return content.length > 0 ? content : null;
  }

  appendLearnedUpdate(section: PromptSection, insight: string): boolean {
    const filePath = this.resolveFilePath(section);
    if (!existsSync(filePath)) {
      return false;
    }

    const normalizedInsight = normalizeInsight(insight);
    if (!normalizedInsight) {
      return false;
    }

    const current = readFileSync(filePath, "utf8").trimEnd();
    if (containsInsight(current, normalizedInsight)) {
      return false;
    }

    const timestamp = new Date().toISOString();
    const learnedLine = `- ${timestamp}: ${normalizedInsight}`;

    const nextContent = current.includes(LEARNED_SECTION_TITLE)
      ? `${current}\n${learnedLine}\n`
      : `${current}\n\n${LEARNED_SECTION_TITLE}\n${learnedLine}\n`;

    writeFileSync(filePath, nextContent, "utf8");
    return true;
  }

  private resolveFilePath(section: PromptSection): string {
    return join(this.promptsDirectory, FILE_BY_SECTION[section]);
  }
}

function containsInsight(content: string, insight: string): boolean {
  const normalizedContent = content.toLowerCase().replace(/\s+/g, " ");
  const normalizedInsight = insight.toLowerCase().replace(/\s+/g, " ");
  return normalizedContent.includes(normalizedInsight);
}

function normalizeInsight(raw: string): string | null {
  const compact = raw.replace(/\s+/g, " ").trim();
  if (compact.length < 14) {
    return null;
  }

  return compact.slice(0, 220);
}

function resolvePromptsDirectory(): string {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  return join(currentDir, "system_prompts");
}
