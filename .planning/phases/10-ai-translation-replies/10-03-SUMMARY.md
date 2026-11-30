---
phase: 10-ai-translation-replies
plan: "03"
subsystem: api
tags: [pg-boss, openai-compatible, translation, nestjs, drizzle, vitest]
requires:
  - phase: 10-01
    provides: translation columns and content_hash on comments, workspace_ai_providers, AES-GCM secrets helper, AI_SECRETS_KEY
provides:
  - pg-boss ai-translate queue (stately policy) started by AiQueueService, enqueued after commit with id-only payloads
  - AiProviderClient (chat/completions over OutboundHttp) and AiProviderError codes
  - AiTranslationService.translateComment with an edit-race hash guard
  - resolveViewerLocale (query, cookie, Accept-Language, en; not filtered by enabledLocales)
  - PublicComment.sourceLocale and PublicComment.translation on the portal post page
  - startFakeAiProvider test fixture and an end-to-end tracer test
affects: [10-04, 10-05, 10-06, 10-07, 10-08, 10-09, 10-10, 10-11]
status: complete
commits: 1
plan_head_before: 426b0f0b9901dafdbb1dff50cfc1e660315baa7a
plan_head_after: dc3a7f1b26877cd228ecd5c2eb970b31505c5d30
actuals:
  tokens: 11000
  tasks: 2
  commits: 1
tech-stack:
  added: [pg-boss@12.38.2, "@opentelemetry/api@1.10.0"]
  patterns:
    - "Enqueue after the write transaction resolves; AiQueueService.enqueue never throws"
    - "Job payload is { kind, id } only; the handler re-reads the row and derives workspaceId from the post/product join"
    - "Translation write is UPDATE ... WHERE content_hash = hash-read-before-the-call (edit-race guard)"
    - "Read path selects only the viewer's translation entry through a SQL CASE, never the whole translations column"
key-files:
  created:
    - apps/api/src/ai/ai.module.ts
    - apps/api/src/ai/provider-client.ts
    - apps/api/src/ai/prompts.ts
    - apps/api/src/ai/translation.service.ts
    - apps/api/src/ai/queue.service.ts
    - apps/api/src/ai/viewer-locale.ts
    - apps/api/test/support/fake-ai-provider.ts
    - apps/api/test/ai-translation.test.ts
  modified:
    - apps/api/package.json
    - bun.lock
    - packages/types/src/feedback.ts
    - apps/api/src/feedback/feedback.module.ts
    - apps/api/src/feedback/comments.service.ts
    - apps/api/src/feedback/posts.service.ts
    - apps/api/src/feedback/portal-posts.controller.ts
key-decisions:
  - "Queue is created with retryLimit 3, retryDelay 30 s, backoff; full retry/429 handling and the sweep are plan 07"
  - "Source locale is stored as the base subtag of what the model reports ('und' becomes null); the entry for it is dropped from translations"
  - "Output schema strips unknown keys instead of rejecting them (AI-SPEC says strict); only picked fields are ever stored"
requirements-completed: [AIT-03, AIT-04, AIT-05, AIT-06, AIT-12]
---

# Phase 10 Plan 03: Translation Tracer Summary

A German portal comment is enqueued in pg-boss after commit, translated into all 13 locales by the workspace's OpenAI-compatible provider, stored with a detected source locale and a hash guard, and served on the public post page as the original plus the viewer's current translation.

## Accomplishments

- **Queue.** `AiQueueService` owns one `PgBoss` (max 4 connections, `application_name userhq-pgboss`), creates the `ai-translate` queue with the `stately` policy and works it with `localConcurrency 4`. It starts on bootstrap except under `NODE_ENV=test`, and stops gracefully on shutdown. `enqueue` looks up the comment's workspace, skips when there is no provider row or the product's AI translation switch is off, and otherwise sends `{ kind, id }` with `singletonKey kind:id` and `group { id: workspaceId }`. Every error is caught and logged at warn.
- **Provider client.** `AiProviderClient.chat` posts through `OutboundHttp` (no second HTTP client), sends the key only as `Authorization: Bearer`, and maps outcomes to `AiProviderError` codes whose message is the code itself.
- **Translation.** `translateComment` loads the comment, decrypts the provider key with AAD = workspaceId, skips letter-free content (stores empty translations and the hash, no provider call), calls the provider once for all 13 targets, validates with `TranslationResultSchema`, requires every non-source target, and writes with `WHERE content_hash = hash-read`. Logs carry ids, an outcome code and token counts only.
- **Read path.** `loadTimeline` and `getPostPage` take a `viewerLocale` (default `en`). The comment select adds `source_locale` and a `CASE` that returns only the viewer's `body` while `translated_hash = content_hash` and the source locale differs. `PublicComment` gains `sourceLocale` and `translation { locale, body }`. The portal post-page handler passes `resolveViewerLocale(req)`. The admin caller keeps the default until plan 10.
- **Tests.** `fake-ai-provider.ts` is a scriptable local OpenAI-compatible server reached through `receiverNetwork`. `ai-translation.test.ts` covers the German tracer (including en, de and ja readers, with ja not enabled on the product), the id-only job payload and header-only key, a provider-less workspace, the emoji-only skip, and the edit race. A mutation check (removing the hash guard) makes the edit-race test fail.

## Task Commits

1. Task 1 (tracer): `dc3a7f1` feat(10-03): tracer for German comment through pg-boss, provider and viewer-locale DTO
2. Task 2 (regression gate): no code changes were needed, so no commit.

## Verification

- `bun run build:packages && bun run --filter '@userhq/api' test test/ai-translation.test.ts test/comments.test.ts`: 2 files, 11 tests pass.
- Full API suite: 71 files, 911 tests pass, no existing expectation changed.
- api, types and web typecheck exit 0. Root lint exits 0 with only pre-existing warnings (none in files this plan touched).
- Acceptance greps: `"pg-boss": "12.38.2"` = 1, `"@opentelemetry/api": "1.10.0"` = 1, `sourceLocale` in `packages/types/src/feedback.ts` = 1, `AiModule` in `feedback.module.ts` = 2, `resolveViewerLocale` in `portal-posts.controller.ts` = 2.
- `bun pm untrusted`: 0 untrusted dependencies with scripts; no `trustedDependencies` added.
- Tracer gate: the automated verify was re-run end to end (it is the same command as Task 2's suite) and passed, so expansion was allowed.

## Deviations from Plan

**1. [Rule 2 - Missing critical] Comment edits re-enqueue translation**
- **Found during:** Task 1, wiring `CommentsService`
- **Issue:** The plan only enqueues from `createComment`. After an edit the stored translation is stale (hidden by the hash check) and nothing would refresh it until plan 07's sweep.
- **Fix:** `updateComment` awaits `aiQueue.enqueue("comment", id)` after the update commits, and returns `sourceLocale: null, translation: null`.
- **Files modified:** apps/api/src/feedback/comments.service.ts
- **Commit:** dc3a7f1

**2. [Rule 2 - Missing critical] Product AI switch honored by enqueue and translate**
- **Found during:** Task 1, enqueue lookup
- **Issue:** `products.ai_translation_enabled` exists from plan 01 and the same join already reads the product, so ignoring it would send content to a provider for products that switched AI off.
- **Fix:** Both `enqueue` and `translateComment` return early when the switch is off.
- **Files modified:** apps/api/src/ai/queue.service.ts, apps/api/src/ai/translation.service.ts
- **Commit:** dc3a7f1

**3. [Minor] Import and schema shape**
- pg-boss 12.38.2 exports `PgBoss` as a named export, so the code uses `import { PgBoss } from "pg-boss"` rather than a default import.
- `TranslationResultSchema` strips unknown keys rather than using `.strict()` as written in AI-SPEC, so a model adding a stray key does not burn retries. Only fields picked by the service are stored.

**Total deviations:** 3 (2 Rule 2, 1 minor). **Impact:** none on the plan's behavior; the first two close gaps the plan left to later plans.

## Known Limitations (for later plans)

- `OutboundHttp.post` still truncates responses at 8192 bytes and uses the network's 10 s deadline (RESEARCH Pitfall 1). A 13-locale reply for a long comment (comments allow 5000 characters) exceeds 8 KB, fails JSON parsing and surfaces as `provider_bad_output`, then retries. The tracer test fits inside the cap. Plan 05 adds per-call `maxBodyBytes` and `deadlineMs`, and the client should pass them then.
- 429 `Retry-After` handling, response_format fallback on HTTP 400, sweep, posts, and `groupConcurrency` are not implemented (plans 05 and 07).
- `resolveViewerLocale` does not read `user.locale` (the plan's order has no user step); add it when plan 11 persists it.

## Known Stubs

None.

## Threat Flags

None beyond the plan's register. T-10-01 (key never in job data, logs or request body; asserted by the test), T-10-02 (content only in a delimited user message, output schema-validated), T-10-03 (workspace derived from the row, AAD = workspaceId) and T-10-SC (exact pins, no install scripts) are mitigated.

## Self-Check: PASSED

All created files exist on disk and commit dc3a7f1 is on the branch.
