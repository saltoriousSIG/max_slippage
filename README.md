# Maximillion Slippage Monorepo

Environment config:

- Canonical env file is monorepo root `.env` (copy from `.env.example`).
- Use `BOT_` prefixes for bot runtime values and secrets.
- Embeddings use `BOT_EMBEDDING_API_KEY` (single key, no fallback env var).

Workspace layout:

- `apps/bot` - Phase 1 personality bot scaffold
- `apps/miniapp` - placeholder
- `apps/web` - placeholder
- `apps/contracts` - placeholder
