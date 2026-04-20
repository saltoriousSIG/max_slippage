# Max Slippage Bot - Chat Handoff (CoinDesk Pivot)

Date: 2026-04-04
Repo: `maximillion_slippage`

## What we did so far

### Monorepo + bot foundation
- Set up monorepo structure with apps:
  - `apps/bot`
  - `apps/miniapp`
  - `apps/web`
  - `apps/contracts`
- Bootstrapped bot runtime, worker loop, TypeScript config, and workspace wiring.

### Database architecture (SQLite-first)
- Implemented SQLite connection + migration runner.
- Explicitly avoided Prisma/ORM; using raw SQL repositories.
- Squashed migrations into a single baseline:
  - `apps/bot/src/db/migrations/0001_init.sql`
- Current key tables include:
  - `users`
  - `interactions`
  - `market_candles`
  - `news_items`
  - `api_cache`
  - `jobs`
  - `bot_state`
  - `outbox_actions`
  - `schema_migrations`

### Persona + prompting system
- Defined/iterated system prompt files:
  - `apps/bot/src/brain/system_prompts/SOUL.md`
  - `apps/bot/src/brain/system_prompts/BRAIN.md`
  - `apps/bot/src/brain/system_prompts/IMPERATIVE.md`
- Tone locked to: confident/snarky French-Swiss elite personality.

### LLM provider + orchestration scaffolding
- Added BNKR provider via Vercel AI SDK openai-compatible adapter:
  - `apps/bot/src/clients/providers/bnkr.ts`
  - `apps/bot/src/clients/modelFactory.ts`
  - `apps/bot/src/clients/llmClient.ts`
- Refactored naming from `external/` to `clients/`.
- Added optional tool-calling path in LLM client (`maxSteps`, tool injection).

### Platform abstraction + services
- Added dispatcher/adapter pattern for multi-platform actions:
  - Farcaster implemented; Twitter/Twitch stubs.
- Added service layer:
  - `messagingService`
  - `identityService`
  - `contextCacheService`
  - `llmToolingService`

### Interaction model + identity cleanup
- Generalized interactions model (not Farcaster-specific IDs).
- Unified identity into one `users` table, including memory + platform mapping.
- Added last-reply pointers on `users` for fast reply tracking.

### Decision routing + tool usage policy in code
- Added trigger classification (`mention`, `reply_to_bot`, reserved `thread_followup`).
- Decision engine now routes to:
  - `reply_direct`
  - `reply_with_tools`
- `postReply` only attaches tools on tool route to reduce token overhead.

### Existing market/news ingestion implementation
- Market client abstraction currently implemented with providers:
  - Coinbase
  - Kraken
- News client abstraction currently implemented with provider:
  - CryptoCompare
- Ingestion handlers:
  - `fetchMarket` stores cache + durable candles.
  - `fetchNews` stores durable news + cache summaries.

## Decision made now

We are pivoting to **CoinDesk as the primary source for both historical price/candles and news**.

- Verified CoinDesk endpoints are usable for historical data and news.
- This is aligned with the low-cost, provider-agnostic architecture.
- We have **not implemented this pivot yet** in code.

## What we are about to do (next chat)

### 1) Add CoinDesk provider clients
- Add market provider implementation under `apps/bot/src/clients/market/providers/`.
- Add news provider implementation under `apps/bot/src/clients/news/providers/`.
- Map CoinDesk response formats to existing internal provider interfaces.

### 2) Switch ingestion to CoinDesk-first
- Update market/news client composition to use CoinDesk provider(s) as default primary source.
- Keep provider abstraction intact so additional sources can be layered later.

### 3) Decide fallback behavior
- Option A: CoinDesk-only for now (simplest).
- Option B: CoinDesk primary + legacy fallback (Coinbase/Kraken/CryptoCompare).

### 4) Verify schema compatibility
- Reuse existing tables (`market_candles`, `news_items`) if field mapping is sufficient.
- Only add migration if CoinDesk-specific metadata is truly needed.

### 5) Wire through tooling/context
- Ensure `llmToolingService` market/news tools read the updated CoinDesk-backed data path.
- Keep route-based tool invocation policy unchanged.

### 6) Validate runtime
- Run typecheck and bot startup smoke test after wiring.
- Confirm fetch jobs persist expected rows and cache entries.

## Constraints to keep in mind

- No implementation without explicit user confirmation in-chat.
- Keep stack lightweight and low-cost.
- No Prisma.
- Preserve generalized interaction model (not Farcaster-only assumptions).
- Long-term target is bespoke odds/quote engine from historical market behavior (not simple Polymarket market lookup).

## Useful reference docs

- `plan/MAX_SLIPPAGE.md`
- `plan/MAX_SLIPPAGE_FINANCIAL_TECHNICALS.md`
