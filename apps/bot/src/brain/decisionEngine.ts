import type { DecisionResult, InteractionRecord } from "../domain/types.js";
import { deterministicRatio } from "../utils/random.js";

interface DecisionEngineOptions {
  replyProbability: number;
}

interface DecisionContext {
  hasMarketContext: boolean;
  hasTimelineContext: boolean;
  hasNewsContext: boolean;
}

export class DecisionEngine {
  private readonly replyProbability;

  constructor(options: DecisionEngineOptions) {
    this.replyProbability = options.replyProbability;
  }

  decideMention(interaction: InteractionRecord, context: DecisionContext): DecisionResult {
    const text = interaction.text.trim();

    if (!interaction.triggerType) {
      return { decision: "ignore", reason: "missing_trigger_type" };
    }

    if (text.length === 0) {
      return { decision: "ignore", reason: "empty_text" };
    }

    if (text.length > 320) {
      return { decision: "ignore", reason: "too_long" };
    }

    if (/https?:\/\//i.test(text)) {
      return { decision: "ignore", reason: "contains_link" };
    }

    if (interaction.triggerType === "thread_followup") {
      return { decision: "defer", reason: "thread_followup_not_enabled" };
    }

    const shouldRespond = this.shouldRespond(interaction, text);

    if (!shouldRespond) {
      return { decision: "ignore", reason: "selective_reply_gate" };
    }

    const route = pickReplyRoute(text, context);

    if (route === "with_tools") {
      return { decision: "respond", reason: "reply_with_tools", route };
    }

    return { decision: "respond", reason: "reply_direct", route };
  }

  private shouldRespond(interaction: InteractionRecord, text: string): boolean {
    if (interaction.triggerType === "reply_to_bot") {
      return true;
    }

    const seed = `${interaction.messageId ?? interaction.id.toString()}|${interaction.userId ?? interaction.platformUserId ?? "anon"}`;
    const ratio = deterministicRatio(seed);
    const hasQuestion = /\?/u.test(text);
    const boostedProbability = hasQuestion
      ? Math.min(1, this.replyProbability + 0.2)
      : this.replyProbability;

    return ratio <= boostedProbability;
  }
}

function pickReplyRoute(text: string, context: DecisionContext): "direct" | "with_tools" {
  const lower = text.toLowerCase();
  const asksMarket = /(price|market|btc|eth|sol|volume|volatility|support|resistance|entry|target)/.test(lower);
  const asksTimeline = /(farcaster|timeline|narrative|sentiment)/.test(lower);
  const asksNews = /(news|headline|what happened|why|catalyst|announcement|breaking)/.test(lower);

  if (asksMarket && !context.hasMarketContext) {
    return "with_tools";
  }

  if (asksTimeline && !context.hasTimelineContext) {
    return "with_tools";
  }

  if (asksNews && !context.hasNewsContext) {
    return "with_tools";
  }

  return "direct";
}
