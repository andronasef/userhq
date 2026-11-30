---
status: complete
quick_id: 261201-2gl
commit: a3a4056
---

# Quick 261201-2gl: AI usage dashboard

Settings → AI now shows usage for the last 30 days:
- 4 stat tiles: requests, failed (%), input tokens, output tokens
- a daily stacked ok/failed bar chart
- a by-feature table
- the 50 most recent requests, with a "Failures only" filter

## How it works

- **Storage:** each AI operation is one row in the new `ai_usage_events` table (migration 0029). A row holds the feature, outcome code, model, tokens, duration and product, but never the content or keys. Rows older than 30 days are pruned in the 12h sweep.
- **Recording:** `AiUsageService` records at three places: test connection, assist (reply / translate_entry) and the translation worker (posts / comments).
- **Endpoint:** `GET /api/v1/workspaces/:ws/ai/usage`, owner/admin only and session-only. It is added to the cross-tenant registry.
- **Web:** `components/ai/ai-usage-dashboard.tsx` adds no new dependency. Its `ai.usage*` copy is in all 13 locales.

## Verification

- lint: 0 errors
- typecheck: all 4 workspaces pass
- lint-rule tests: 26/26
- types: 46/46
- web: 404/404
- API: 1015/1015
- `drizzle-kit check`: clean

## Deviation

The executor halted on the protected-`main` guard. The orchestrator committed to `main` itself, as the user had already approved committing on `main` and re-tagging v0.6.0.
