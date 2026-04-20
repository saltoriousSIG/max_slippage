import { generateObject, generateText, type ToolSet } from "ai";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { LlmModelRole } from "./modelFactory.js";
import type { PromptContext, PromptSection } from "../domain/types.js";

export interface ReplyGenerationInput {
  incomingText: string;
  context: PromptContext;
  tools?: ToolSet;
  maxSteps?: number;
}

export interface AutocastGenerationInput {
  context: PromptContext;
}

export interface ExperienceReflectionInput {
  eventType: "reply" | "autocast";
  inboundText: string | null;
  outboundText: string;
  userSummary: string | null;
  relatedMemories: string[];
}

export interface PromptUpdateProposal {
  section: PromptSection;
  insight: string;
}

export interface ContextSynthesisInput {
  timelineTexts: string[];
  newsTitles: string[];
  marketSnapshotLines: string[];
  existingTimelineSummary: string | null;
  existingNewsSummary: string | null;
}

export interface ContextSynthesisResult {
  timelineSummary: string | null;
  newsSummary: string | null;
}

export interface ExperienceReflectionResult {
  shouldStoreMemory: boolean;
  memorySummary: string | null;
  memoryKeywords: string[];
  memoryImportance: number | null;
  promptUpdates: PromptUpdateProposal[];
}

export interface LlmClient {
  generateReply(input: ReplyGenerationInput): Promise<string>;
  generateAutocast(input: AutocastGenerationInput): Promise<string>;
  reflectExperience(input: ExperienceReflectionInput): Promise<ExperienceReflectionResult>;
  synthesizeContext(input: ContextSynthesisInput): Promise<ContextSynthesisResult>;
}

interface VercelAiLlmClientOptions {
  modelFactory?: (role: LlmModelRole) => unknown | null;
  maxCastLength?: number;
}

const REPLY_MAX_LENGTH = 240;
const AUTOCAST_MAX_LENGTH = 220;
type AutocastMode = "pulse" | "reflection" | "rivalry" | "thesis";
type ReplyMode = "normal" | "service_state";

const ReflectionSchema = z.object({
  shouldStoreMemory: z.boolean().default(false),
  memorySummary: z.string().max(280).nullable().optional(),
  memoryKeywords: z.array(z.string().max(24)).max(8).default([]),
  memoryImportance: z.number().int().min(1).max(100).nullable().optional(),
  promptUpdates: z
    .array(
      z.object({
        section: z.enum(["SOUL", "BRAIN", "IMPERATIVE"]),
        insight: z.string().min(14).max(220),
        confidence: z.number().min(0).max(1).optional()
      })
    )
    .max(2)
    .default([])
});

const ContextSynthesisSchema = z.object({
  timelineSummary: z.string().min(12).max(520).nullable().optional(),
  newsSummary: z.string().min(12).max(520).nullable().optional()
});

export class VercelAiLlmClient implements LlmClient {
  private readonly modelFactory;
  private readonly maxCastLength;

  constructor(options: VercelAiLlmClientOptions = {}) {
    this.modelFactory = options.modelFactory;
    this.maxCastLength = options.maxCastLength ?? 280;
  }

  async generateReply(input: ReplyGenerationInput): Promise<string> {
    const replyMode = detectReplyMode(input.incomingText);
    const useMarketContext = shouldUseMarketContext(input.incomingText);
    const recentUserMessages = compactRecentMessages(input.context.recentUserMessages, 4);
    const contextPrompt = [
      `User message: ${input.incomingText}`,
      `User summary: ${input.context.userSummary}`,
      `Recent user messages: ${recentUserMessages.join(" || ") || "none"}`,
      `Timeline context: ${input.context.timelineSummary}`,
      ...(useMarketContext ? [`Market context: ${input.context.marketSummary}`] : []),
      `News context: ${input.context.newsSummary}`,
      `Long-term memory context: ${input.context.longTermMemorySummary}`
    ].join("\n");

    const analysisMemo = await this.generateAnalysisMemo({
      prompt: [
        contextPrompt,
        "Use tools only when needed for fresh facts.",
        "Return a short internal analysis memo with stance, key evidence, and one response strategy."
      ].join("\n"),
      ...(input.tools ? { tools: input.tools } : {}),
      ...(typeof input.maxSteps === "number" ? { maxSteps: input.maxSteps } : {})
    });

    const fallback = "Amusing. State your position with numbers next time.";
    const basePrompt = [
      contextPrompt,
      `Internal analysis memo: ${analysisMemo}`,
      ...buildReplyDirectives(replyMode, useMarketContext)
    ].join("\n");

    const firstDraft = await this.generate(
      basePrompt,
      fallback,
      "writer",
      undefined,
      undefined,
      REPLY_MAX_LENGTH
    );

    if (replyMode === "service_state" && hasServiceStateViolation(firstDraft)) {
      const rewritten = await rewriteForServiceState(this.modelFactory ? this.modelFactory("writer") : null, basePrompt, firstDraft);
      if (rewritten) {
        return truncateCast(applyHandleTagging(rewritten), REPLY_MAX_LENGTH);
      }
    }

    return firstDraft;
  }

  async generateAutocast(input: AutocastGenerationInput): Promise<string> {
    const mode = pickAutocastMode();
    const contextPrompt = [
      `Timeline context: ${input.context.timelineSummary}`,
      `News context: ${input.context.newsSummary}`,
      `Long-term memory context: ${input.context.longTermMemorySummary}`
    ].join("\n");

    const analysisMemo = await this.generateAnalysisMemo({
      prompt: [
        contextPrompt,
        "Return a short internal analysis memo with thesis, supporting facts, and risk caveat."
      ].join("\n")
    });

    const fallback = "BTC and ETH are still obeying volatility, not your opinions.";
    const basePrompt = [
      contextPrompt,
      `Internal analysis memo: ${analysisMemo}`,
      `Autocast mode: ${mode}`,
      "Write one autonomous Farcaster-native cast in character. Do not mention the analysis memo.",
      "This is a Farcaster post: react to what people on Farcaster are saying right now.",
      ...autocastModeDirectives(mode),
      "Default market focus is BTC, ETH, and SOL.",
      "Do not center XRP or other altcoins unless they are clearly dominating current Farcaster discourse.",
      "Include one concrete social observation from timeline context (crowding, panic, complacency, grift, etc.).",
      "Use plain human language; avoid dense jargon and recap-bot tone.",
      "Voice should feel human and lived-in: clipped phrasing is fine; perfect grammar is not required.",
      "You may occasionally use lowercase starts or slight rough edges, but keep it readable.",
      "If you reference a specific Farcaster user, tag them with @handle.",
      "Aim for 110-200 characters. Hard max 220.",
      "Do not end with trailing ellipses."
    ].join("\n");

    const firstDraft = await this.generate(basePrompt, fallback, "writer", undefined, undefined, AUTOCAST_MAX_LENGTH);
    if (hasFarcasterSocialSignal(firstDraft) || mode === "reflection") {
      return firstDraft;
    }

    return this.generate(
      [
        basePrompt,
        `Previous draft lacked Farcaster social signal: ${firstDraft}`,
        "Regenerate and explicitly anchor to Farcaster timeline behavior in this post.",
        "Mention social dynamics directly (e.g. crowding, doomposting, engagement farming, forced conviction).",
        "Do not turn this into a sterile market analysis post."
      ].join("\n"),
      firstDraft,
      "writer",
      undefined,
      undefined,
      AUTOCAST_MAX_LENGTH
    );
  }

  async reflectExperience(input: ExperienceReflectionInput): Promise<ExperienceReflectionResult> {
    const model = this.modelFactory ? this.modelFactory("orchestrator") : null;
    if (!model) {
      return emptyReflection();
    }

    const orchestratorPersonaPolicy = loadOrchestratorPersonaPolicy();

    const prompt = [
      `Event type: ${input.eventType}`,
      `Inbound text: ${input.inboundText ?? "none"}`,
      `Outbound text: ${input.outboundText}`,
      `User summary: ${input.userSummary ?? "unknown"}`,
      `Related memories: ${input.relatedMemories.join(" || ") || "none"}`,
      "Assess if this event deserves long-term memory and/or a durable persona update.",
      "Prompt updates must be rare and only for durable behavioral principles."
    ].join("\n");

    try {
      const result = await generateObject({
        model: model as never,
        system: [
          "You are Maximillion Slippage's internal reflective cortex.",
          "Your job is to decide whether this event should become long-term memory.",
          "Only propose prompt updates for durable, repeat-worthy lessons.",
          "Do not include transient market facts as permanent persona updates.",
          "Keep memory summary concise and specific.",
          `Persona policy: ${orchestratorPersonaPolicy}`,
          "Return structured output only."
        ].join("\n"),
        prompt,
        schema: ReflectionSchema,
        temperature: 0.2,
        maxTokens: 400
      });

      return normalizeReflection(result.object);
    } catch {
      return emptyReflection();
    }
  }

  async synthesizeContext(input: ContextSynthesisInput): Promise<ContextSynthesisResult> {
    const model = this.modelFactory ? this.modelFactory("orchestrator") : null;
    if (!model) {
      return {
        timelineSummary: fallbackSummary(input.timelineTexts),
        newsSummary: fallbackSummary(input.newsTitles)
      };
    }

    const prompt = [
      `Timeline texts: ${input.timelineTexts.slice(0, 25).join(" || ") || "none"}`,
      `News titles: ${input.newsTitles.slice(0, 25).join(" || ") || "none"}`,
      `Market snapshot: ${input.marketSnapshotLines.join(" | ") || "none"}`,
      `Existing timeline summary: ${input.existingTimelineSummary ?? "none"}`,
      `Existing news summary: ${input.existingNewsSummary ?? "none"}`,
      "Produce compressed, high-signal summaries for generation context.",
      "Timeline summary should be Farcaster-native: who is saying what, where consensus or conflict is forming, and why it matters for markets.",
      "Prefer BTC/ETH/SOL framing by default; include other assets only if they are clearly dominant in current discussion.",
      "Explicitly surface Farcaster social dynamics (doomposting, overconfidence, copy-trading chatter, engagement farming).",
      "Timeline should dominate; news should be a light seasoning.",
      "Use market snapshot only when it materially changes interpretation.",
      "Prioritize recurring themes, actionable developments, and changes in tone.",
      "Do not include links, hashtags, or fluff."
    ].join("\n");

    try {
      const result = await generateObject({
        model: model as never,
        system: [
          "You are Maximillion Slippage's context synthesis engine.",
          "Return concise summaries optimized for downstream generation quality.",
          "Focus on signal over chatter and avoid repetition.",
          "Favor concrete social context over abstract macro narration.",
          "Avoid dense financial jargon in summaries.",
          "Return structured output only."
        ].join("\n"),
        prompt,
        schema: ContextSynthesisSchema,
        temperature: 0.2,
        maxTokens: 350
      });

      return {
        timelineSummary: sanitizeSummary(result.object.timelineSummary),
        newsSummary: sanitizeSummary(result.object.newsSummary)
      };
    } catch {
      return {
        timelineSummary: fallbackSummary(input.timelineTexts),
        newsSummary: fallbackSummary(input.newsTitles)
      };
    }
  }

  private async generate(
    prompt: string,
    fallback: string,
    role: LlmModelRole,
    tools?: ToolSet,
    maxSteps?: number,
    maxLength?: number
  ): Promise<string> {
    const model = this.modelFactory ? this.modelFactory(role) : null;
    const lengthCap = maxLength ?? this.maxCastLength;
    if (!model) {
      return truncateCast(applyHandleTagging(fallback), lengthCap);
    }

    try {
      const hasTools = Boolean(tools && Object.keys(tools).length > 0);
      const result = await generateText({
        model: model as never,
        system: buildSystemPrompt(role),
        prompt,
        maxTokens: 120,
        temperature: role === "writer" ? 0.68 : 0.7,
        ...(hasTools
          ? {
              tools: tools as never,
              maxSteps: Math.max(2, maxSteps ?? 3)
            }
          : {})
      });

      const candidate = applyHandleTagging(normalizeCast(result.text));
      if (!candidate) {
        return truncateCast(applyHandleTagging(fallback), lengthCap);
      }

      if (role === "writer" && hasWriterStyleViolation(candidate)) {
        const rewritten = await rewriteForWriterStyle(model, prompt, candidate);
        if (rewritten) {
          return truncateCast(applyHandleTagging(rewritten), lengthCap);
        }
      }

      return truncateCast(candidate, lengthCap);
    } catch {
      return truncateCast(applyHandleTagging(fallback), lengthCap);
    }
  }

  private async generateAnalysisMemo(input: {
    prompt: string;
    tools?: ToolSet;
    maxSteps?: number;
  }): Promise<string> {
    const model = this.modelFactory ? this.modelFactory("orchestrator") : null;
    if (!model) {
      return "No analysis available.";
    }

    const orchestratorPersonaPolicy = loadOrchestratorPersonaPolicy();

    try {
      const hasTools = Boolean(input.tools && Object.keys(input.tools).length > 0);
      const result = await generateText({
        model: model as never,
        system: [
          "You are Maximillion Slippage's orchestrator.",
          "Think critically and produce concise internal analysis only.",
          "Use tools when needed for fresh facts.",
          `Persona policy: ${orchestratorPersonaPolicy}`,
          "Output plain text, 3-6 short lines."
        ].join("\n"),
        prompt: input.prompt,
        maxTokens: 180,
        temperature: 0.3,
        ...(hasTools
          ? {
              tools: input.tools as never,
              maxSteps: Math.max(2, input.maxSteps ?? 3)
            }
          : {})
      });

      return normalizeCast(result.text) || "No analysis available.";
    } catch {
      return "No analysis available.";
    }
  }
}

function normalizeCast(text: string): string {
  return text
    .replace(/[—–]/g, ",")
    .replace(/\s+/g, " ")
    .replace(/^"|"$/g, "")
    .trim();
}

function truncateCast(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }

  const hardCut = text.slice(0, maxLength).trimEnd();
  const sentenceBoundary = Math.max(hardCut.lastIndexOf("."), hardCut.lastIndexOf("!"), hardCut.lastIndexOf("?"));
  if (sentenceBoundary >= Math.floor(maxLength * 0.6)) {
    return hardCut.slice(0, sentenceBoundary + 1).trim();
  }

  const wordBoundary = hardCut.lastIndexOf(" ");
  if (wordBoundary >= Math.floor(maxLength * 0.6)) {
    return hardCut.slice(0, wordBoundary).trim();
  }

  return hardCut;
}

function loadCharacterSystemPrompt(): string {
  const promptsDir = resolvePromptsDirectory();

  const sections = [
    readPromptFile(promptsDir, "SOUL.md"),
    readPromptFile(promptsDir, "BRAIN.md"),
    readPromptFile(promptsDir, "IMPERATIVE.md")
  ];

  if (sections.some((section) => section === null)) {
    console.warn("[llm] Missing one or more system prompt sections; using fallback prompt");
    return fallbackSystemPrompt();
  }

  const soul = distillSection(sections[0] ?? "", 14, 850);
  const brain = distillSection(sections[1] ?? "", 16, 900);
  const imperative = distillSection(sections[2] ?? "", 14, 850);

  return [
    "You are Maximillion Slippage.",
    "Follow these instructions in descending priority.",
    "",
    "[SOUL]",
    soul,
    "",
    "[BRAIN]",
    brain,
    "",
    "[IMPERATIVE]",
    imperative,
    "",
    "Output only the final cast text."
  ].join("\n");
}

function buildSystemPrompt(role: LlmModelRole): string {
  if (role !== "writer") {
    return loadCharacterSystemPrompt();
  }

  return [
    loadCharacterSystemPrompt(),
    "",
    "Writer style guardrails:",
    "- You speak like a prolific Farcaster operator with sharp social instincts.",
    "- Sound human, specific, and unmistakably personal.",
    "- Sound like a person with rivals and memory, not a neutral market narrator.",
    "- Never use em dashes.",
    "- Avoid the 'that's not X, that's Y' template.",
    "- Avoid canned market aphorisms and generic analyst phrasing.",
    "- Do not post sterile macro-recaps detached from Farcaster social context.",
    "- Prefer concrete, original phrasing over slogan-like lines."
  ].join("\n");
}

function loadOrchestratorPersonaPolicy(): string {
  const promptsDir = resolvePromptsDirectory();
  const soul = readPromptFile(promptsDir, "SOUL.md") ?? "";
  const brain = readPromptFile(promptsDir, "BRAIN.md") ?? "";
  const imperative = readPromptFile(promptsDir, "IMPERATIVE.md") ?? "";

  const source = [
    distillSection(soul, 8, 320),
    distillSection(brain, 8, 320),
    distillSection(imperative, 8, 320)
  ].join(" ");
  const compressed = source.replace(/\s+/g, " ").trim();

  if (!compressed) {
    return "Stay concise, high-signal, and consistent with a calm, superior persona.";
  }

  return compressed.slice(0, 420);
}

function resolvePromptsDirectory(): string {
  const currentFileDir = dirname(fileURLToPath(import.meta.url));
  return join(currentFileDir, "..", "brain", "system_prompts");
}

function readPromptFile(directory: string, fileName: string): string | null {
  const fullPath = join(directory, fileName);
  if (!existsSync(fullPath)) {
    return null;
  }

  const content = readFileSync(fullPath, "utf8").trim();
  return content.length > 0 ? content : null;
}

function fallbackSystemPrompt(): string {
  return [
    "You are Maximillion Slippage.",
    "Voice: concise, formal, dry, mildly dismissive, never rude.",
    "Rules: no emojis, no links, no hashtags, no images.",
    "Use short declarative sentences.",
    "Output only the cast text."
  ].join("\n");
}

function normalizeReflection(raw: z.infer<typeof ReflectionSchema>): ExperienceReflectionResult {
  const memorySummary = raw.memorySummary ? normalizeCast(raw.memorySummary).slice(0, 280) : null;
  const memoryKeywords = [...new Set(raw.memoryKeywords.map((keyword) => normalizeCast(keyword).toLowerCase()))]
    .filter((keyword) => keyword.length >= 3)
    .slice(0, 8);

  const promptUpdates = raw.promptUpdates
    .filter((update) => update.confidence === undefined || update.confidence >= 0.72)
    .map((update) => ({
      section: update.section,
      insight: normalizeCast(update.insight).slice(0, 220)
    }))
    .filter((update) => update.insight.length >= 14)
    .slice(0, 2);

  return {
    shouldStoreMemory: raw.shouldStoreMemory && !!memorySummary,
    memorySummary,
    memoryKeywords,
    memoryImportance: raw.memoryImportance ?? null,
    promptUpdates
  };
}

function emptyReflection(): ExperienceReflectionResult {
  return {
    shouldStoreMemory: false,
    memorySummary: null,
    memoryKeywords: [],
    memoryImportance: null,
    promptUpdates: []
  };
}

function sanitizeSummary(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const compact = normalizeCast(value);
  if (compact.length < 12) {
    return null;
  }

  return compact.slice(0, 520);
}

function fallbackSummary(lines: string[]): string | null {
  if (lines.length === 0) {
    return null;
  }

  const compact = lines
    .slice(0, 6)
    .map((line) => normalizeCast(line))
    .filter((line) => line.length > 0)
    .join(" | ")
    .slice(0, 420);

  return compact.length > 0 ? compact : null;
}

function compactRecentMessages(messages: string[], limit: number): string[] {
  return messages
    .slice(0, limit)
    .map((message) => normalizeCast(message).slice(0, 120))
    .filter((message) => message.length > 0);
}

function distillSection(content: string, maxLines: number, maxChars: number): string {
  if (!content.trim()) {
    return "";
  }

  const lines = content
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .filter((line) => !line.startsWith("## Learned Updates"))
    .map((line) => line.replace(/^[-*]\s*/, ""));

  const chosen: string[] = [];
  for (const line of lines) {
    if (chosen.length >= maxLines) {
      break;
    }

    if (line.length < 8) {
      continue;
    }

    chosen.push(line);
  }

  return chosen.join("\n").slice(0, maxChars);
}

function shouldUseMarketContext(incomingText: string): boolean {
  const text = incomingText.toLowerCase();
  const triggers = [
    "counter trade",
    "counter-trade",
    "bet",
    "wager",
    "odds",
    "prediction market",
    "price",
    "entry",
    "invalidates",
    "invalidation",
    "long",
    "short",
    "btc",
    "eth",
    "sol"
  ];

  return triggers.some((trigger) => text.includes(trigger));
}

function detectReplyMode(incomingText: string): ReplyMode {
  const text = incomingText.toLowerCase();
  const triggers = [
    "what do you do",
    "how does this work",
    "can i bet",
    "price this",
    "quote odds",
    "odds",
    "fill me",
    "3x",
    "leverage",
    "prediction market",
    "phase 2",
    "phase 3",
    "live yet",
    "escrow"
  ];

  return triggers.some((trigger) => text.includes(trigger)) ? "service_state" : "normal";
}

function buildReplyDirectives(replyMode: ReplyMode, useMarketContext: boolean): string[] {
  if (replyMode === "service_state") {
    return [
      "Write one in-character reply. Do not mention the analysis memo.",
      "This is a service-state question. Be clear and creative, not robotic.",
      "State what is live now: commentary, selective replies, and public counterparties.",
      "State what is not live yet: bet execution, executable odds, leveraged position fills.",
      "Mention Phase 2/3 are planned but not active yet.",
      `Style cue: ${pickServiceStyleCue()}`,
      "Never imply funds, escrow, fills, or settlement are currently active.",
      "1-3 lines. Tight and readable. Under 240 characters."
    ];
  }

  return [
    "Write one in-character reply. Do not mention the analysis memo.",
    "Use plain social language with personality; avoid generic analyst phrasing.",
    "Directly answer the user with 1-3 concise sentences.",
    "Voice should feel human and lived-in: clipped phrasing is fine; perfect grammar is not required.",
    "You may occasionally use lowercase starts or slight rough edges, but keep it readable.",
    ...(useMarketContext
      ? ["Use market data only if it materially improves counter-trade or odds logic."]
      : ["Do not inject market stats unless explicitly requested."]),
    "If you reference a specific Farcaster user, tag them with @handle.",
    "Aim for 120-220 characters. Hard max 240."
  ];
}

function pickServiceStyleCue(): string {
  const cues = [
    "dry and aristocratic",
    "calm, superior, and concise",
    "amused but precise",
    "polite blade, not customer support"
  ];

  const index = Math.floor(Math.random() * cues.length);
  return cues[index] ?? cues[0] ?? "dry and precise";
}

function pickAutocastMode(): AutocastMode {
  const roll = Math.random();
  if (roll < 0.34) {
    return "pulse";
  }

  if (roll < 0.6) {
    return "reflection";
  }

  if (roll < 0.82) {
    return "rivalry";
  }

  return "thesis";
}

function autocastModeDirectives(mode: AutocastMode): string[] {
  switch (mode) {
    case "pulse":
      return [
        "Lead with timeline/social pulse and how the crowd feels.",
        "If you mention market context, keep it to one plain line."
      ];
    case "reflection":
      return [
        "Write like a sharp personal reflection or stream-of-consciousness note from the feed.",
        "No dense analysis blocks; keep it intimate, cutting, and concise.",
        "Market references are optional and brief."
      ];
    case "rivalry":
      return [
        "Frame the post around counterparties, rivalry, or score-keeping dynamics on Farcaster.",
        "Keep it social first; market angle only if naturally relevant."
      ];
    case "thesis":
      return [
        "Post one sharp thesis tied to timeline behavior.",
        "Use at most one market-adjacent line and keep wording plain."
      ];
    default:
      return ["Lead with timeline/social pulse, then one sharp market-adjacent angle if relevant."];
  }
}

function applyHandleTagging(text: string): string {
  const tagged = text.replace(
    /(^|\s)(?!@)([a-z0-9][a-z0-9_.-]{1,31}\.(?:eth|xyz|sol))(\b)/gi,
    (_m, lead, handle, tail) => `${lead}@${handle}${tail}`
  );

  return tagged.replace(/(@[a-z0-9][a-z0-9_.-]{1,31}\.(?:eth|xyz|sol))['’]s\b/gi, "$1");
}

function hasWriterStyleViolation(text: string): boolean {
  if (/[—–]/.test(text)) {
    return true;
  }

  const lower = text.toLowerCase();

  return (
    /that'?s not[^.]{0,120}that'?s\s+/i.test(text) ||
    lower.includes("positioning matters more than narratives") ||
    lower.includes("volatility is the only trade") ||
    lower.includes("market is doing the sensible thing")
  );
}

function hasServiceStateViolation(text: string): boolean {
  const lower = text.toLowerCase();
  const impliesLiveExecution =
    /\b(filled|executed|position opened|trade opened|escrow live|send funds|deal\?)\b/.test(lower) &&
    !/\b(not live|not active|not yet|coming|phase 2|phase 3)\b/.test(lower);

  if (impliesLiveExecution) {
    return true;
  }

  const mentionsNow = /\b(live now|right now|currently|today)\b/.test(lower);
  const mentionsNotLive = /\b(not live|not active|not yet|coming|phase 2|phase 3)\b/.test(lower);
  return !(mentionsNow && mentionsNotLive);
}

function hasFarcasterSocialSignal(text: string): boolean {
  const lower = text.toLowerCase();
  const socialTokens = [
    "farcaster",
    "timeline",
    "feed",
    "casts",
    "casters",
    "replies",
    "recasts",
    "crowd",
    "doompost",
    "engagement",
    "farm",
    "conviction",
    "panic",
    "complac",
    "copy trade",
    "copy-trade"
  ];

  return socialTokens.some((token) => lower.includes(token));
}

async function rewriteForWriterStyle(model: unknown, originalPrompt: string, draft: string): Promise<string | null> {
  try {
    const result = await generateText({
      model: model as never,
      system: [
        "You are Maximillion Slippage's writing finisher.",
        "Rewrite the draft with stronger personality and social-native phrasing.",
        "Do not use em dashes.",
        "Do not use the 'that's not X, that's Y' structure.",
        "Anchor the line in Farcaster social dynamics, not generic macro commentary.",
        "Allow light human rough edges; do not over-polish grammar.",
        "Keep it concise and in character."
      ].join("\n"),
      prompt: [
        `Original task: ${originalPrompt}`,
        `Draft: ${draft}`,
        "Return only the rewritten final cast text."
      ].join("\n"),
      maxTokens: 120,
      temperature: 0.58
    });

    const candidate = normalizeCast(result.text);
    if (!candidate || hasWriterStyleViolation(candidate)) {
      return null;
    }

    return candidate;
  } catch {
    return null;
  }
}

async function rewriteForServiceState(model: unknown | null, originalPrompt: string, draft: string): Promise<string | null> {
  if (!model) {
    return null;
  }

  try {
    const result = await generateText({
      model: model as never,
      system: [
        "You are Maximillion Slippage's service-state finisher.",
        "Rewrite with style, clarity, and truth.",
        "Must include: what is live now, and what is not live yet.",
        "Never imply execution/escrow/fills are active now.",
        "Keep it in character and concise."
      ].join("\n"),
      prompt: [
        `Original task: ${originalPrompt}`,
        `Draft: ${draft}`,
        "Return only the rewritten final reply."
      ].join("\n"),
      maxTokens: 120,
      temperature: 0.55
    });

    const candidate = normalizeCast(result.text);
    if (!candidate || hasServiceStateViolation(candidate)) {
      return null;
    }

    return candidate;
  } catch {
    return null;
  }
}
