---
phase: quick-261201-eq1
plan: "01"
subsystem: ai
tags: [ai, failover, providers, drizzle, i18n]
requires: []
provides:
  - up to 3 ordered AI providers per workspace (Primary, Backup 1, Backup 2) with automatic failover
affects: [apps/api/src/ai, apps/web/components/ai, packages/db, packages/types]
key-files:
  created:
    - packages/db/migrations/0030_ai_provider_failover.sql
    - packages/db/migrations/meta/0030_snapshot.json
    - apps/api/test/ai-failover.test.ts
  modified:
    - packages/db/src/schema/ai.ts
    - packages/types/src/ai.ts
    - packages/types/src/index.ts
    - apps/api/src/ai/*.ts (provider-client, ai-provider.service, ai-settings.controller, ai-assist.service, translation.service, queue.service, usage.service)
    - apps/web/components/ai/ai-provider-form.tsx
    - apps/web/components/ai/ai-usage-dashboard.tsx
key-decisions:
  - "Failover only on provider_unreachable, provider_rate_limited, provider_auth_failed, provider_model_not_found, provider_bad_output; any other error is rethrown at once."
  - "One usage row per provider attempt, with a nullable provider host column."
  - "Queue 429 pause only when every provider failed; job expiry raised 1800 to 4200 s (3 x 1200 s)."
  - "Add/remove/move serialize on a workspaces row FOR UPDATE; positions renumbered densely."
requirements-completed: [AI-BACKUP-PROVIDERS]
status: complete
commit: b2e9b24
commits: 0
plan_head_before: 61295c90a7d67f39e9c01d60ebe9367d57f2daa6
plan_head_after: 61295c90a7d67f39e9c01d60ebe9367d57f2daa6
actuals:
  tokens: 0
  tasks: 4
  commits: 0
---

# Phase quick-261201-eq1 Plan 01: Multiple AI providers with failover Summary

A workspace can hold up to 3 ordered AI providers; assists and translation jobs fall through to the next one on provider-side failure, and the usage log records every attempt with its provider host.

**No commit was made.** The user instruction was "`main` is protected. Do NOT commit"; every change is left uncommitted in the working tree. `commits: 0` and `plan_head_after == plan_head_before` reflect that, not a docs-only run. `actuals.tokens` is 0 because no diff was measured on the chars/4 scale.

## What changed

- **DB:** migration 0030 turns `workspace_ai_providers` from one row per workspace into an ordered list (`id` uuid PK, `position`), and adds `ai_usage_events.provider`. Existing rows become position 0 and their ciphertext still opens (AAD = workspaceId).
- **Types:** `AI_MAX_PROVIDERS = 3`, list-shaped `AiProviderSettings`, `MoveAiProviderInput`, `provider` on the usage `recent` rows.
- **API:** `withFailover`, `AiProviderService` (add/update/remove/move/test/loadProviders), routes `POST providers`, `PUT|DELETE providers/:id`, `POST providers/:id/test`, `POST providers/:id/move`. Assist and translation use `withFailover`; the queue tests provider presence with `EXISTS`.
- **Web:** provider list with per-card Save/Test/Move/Remove, Add backup provider, Provider column in the usage dashboard, 8 new i18n keys in 13 locales.
- **Docs:** `docs/user-guide.md`, 13 in-app guide `.md` files plus `registry.ts` (re-inlined, verified), `CHANGELOG.md`.

## Deviations from Plan

**1. [Rule 3 - Blocking] `ai_provider_limit` missing from the error-code union**
- **Found during:** Task 1 typecheck (TS2345).
- **Fix:** added `"ai_provider_limit"` to `API_ERROR_CODES` in `packages/types/src/index.ts` (not in the plan's file list); rebuilt packages.

**2. [Rule 1 - Bug] drizzle-kit migration SQL**
- **Found during:** Task 1.
- **Issue:** drizzle-kit emitted the primary-key drop commented out.
- **Fix:** hand-wrote `0030_ai_provider_failover.sql` (drop `workspace_ai_providers_pkey`, add `id`, `position`, `provider`, index). `db:check` passes and the db migrate test covers the single-row upgrade.

No other deviations. Plan-mandated `ponytail:` notes mark two ceilings: no overall deadline across providers in assist, and the non-retryable queue branch.

## Checks (all run from the working tree, nothing committed)

| Check | Result |
| --- | --- |
| plan grep checks | pass |
| `bun run lint` | exit 0, 40 warnings, none in this diff |
| `bun run test:lint-rules` | 26 pass, 0 fail |
| `bun run typecheck` | types, db, web, api all exit 0 |
| `bun run build:packages` | exit 0 |
| `db:check` | "Everything's fine" |
| `@userhq/types` test | 4 files, 46 tests pass |
| `@userhq/db` test | 1 file, 8 tests pass |
| `@userhq/web` test | 47 files, 408 tests pass |
| api vitest (excl. `postgres-throttler-storage.test.ts`) | 80 files, 1032 tests pass |
| guide sync | 13 `.md` files changed; `registry.ts` contains `JSON.stringify` of all 13 |
| `git status` | changes present in `apps/api/src/ai`, `apps/web/components/ai`, `CHANGELOG.md` |

The 3 known failures in `postgres-throttler-storage.test.ts` were excluded as instructed.

## Known Stubs

None.

## Threat Flags

None. The new routes are session-only (no `@RequireScopes`), tenant-scoped by workspace id, and covered in `cross-tenant.test.ts`; keys never leave the service except through `loadProviders`.

## Self-Check: PASSED

Created files exist (`0030_ai_provider_failover.sql`, `0030_snapshot.json`, `ai-failover.test.ts`). No commit hashes to verify by instruction.
