# Bot App

Phase 1 personality bot scaffold with SQLite persistence and stubbed external integrations.

## What is implemented

- SQLite schema + migration runner
- Repositories for users, interactions, cache, jobs, state, and outbox actions
- Historical data repositories for market candles and news items
- Interactions schema is platform-generalized (`trigger_type`, `message_id`, `parent_message_id`, `conversation_id`, `user_metrics_json`)
- Platform action abstraction via `src/platform/*` (dispatcher + adapters)
- Service layer via `src/services/*` (messaging + identity + context cache)
- Worker loop and job system for:
  - mention ingestion
  - timeline ingestion
  - market ingestion
  - selective reply decisions
  - delayed replies
  - autonomous casts at irregular intervals
- Vercel AI SDK harness wired through `src/clients/llmClient.ts`
- Timeline/market context stored as short-lived cache in SQLite (`api_cache`), not full historical logs
- Market/news pipeline uses provider-agnostic clients with CoinDesk-backed providers and stores durable history (`market_candles`, `news_items`)
- Express webhook endpoint for Neynar events (`BOT_WEBHOOK_NEYNAR_PATH`) to trigger immediate mention ingestion
- Periodic LLM context synthesis job compresses timeline/news signal for prompt quality

## What is intentionally stubbed

- Additional market/news providers can be added in `src/clients/providers/market/*` and `src/clients/providers/news/*`
- Additional LLM providers and richer role routing can be added in `src/clients/providers/*` and `src/clients/modelFactory.ts`
- Non-Farcaster platform adapters in `src/platform/adapters/twitterAdapter.ts` and `src/platform/adapters/twitchAdapter.ts`

Fill those stubs with your endpoint implementations.

## Run

1. From monorepo root, copy `.env.example` to `.env` and adjust values.
   - For Fly volume mount, set `BOT_DB_PATH=/data/maxslip.db`.
   - Candle ingestion depth is controlled by `BOT_MARKET_CANDLE_INTERVAL` and `BOT_MARKET_BACKFILL_DAYS`.
    - News ingestion cadence is controlled by `BOT_NEWS_INTERVAL_MS` and `BOT_NEWS_FETCH_LIMIT`.
    - LLM context compression cadence is controlled by `BOT_CONTEXT_SUMMARY_INTERVAL_MS`.
    - Semantic memory embeddings require `BOT_EMBEDDING_API_KEY` by default.
    - Farcaster API integration uses `NEYNAR_API_KEY`, `SIGNER_UUID`, and `BOT_FARCASTER_FID`.
    - Webhook listener binds on `BOT_WEBHOOK_HOST:BOT_WEBHOOK_PORT` and accepts Neynar POSTs at `BOT_WEBHOOK_NEYNAR_PATH`.
    - Neynar signature verification uses one secret: `NEYNAR_WEBHOOK_SECRET`.
    - BNKR is the LLM gateway. Set `BOT_LLM_ORCHESTRATOR_MODEL` (analysis/orchestration) and `BOT_LLM_WRITER_MODEL` (voice/replies/casts).
2. Install dependencies from repository root:

```bash
pnpm install
```

3. Start the bot worker:

```bash
pnpm --filter @maxslip/bot dev
```
