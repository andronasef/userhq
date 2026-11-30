---
phase: 10-ai-translation-replies
plan: "07"
subsystem: api
tags: [pg-boss, translation, queue, sweep, nestjs, drizzle, vitest]
requires:
  - phase: 10-03
    provides: tracer pipeline (AiQueueService, AiTranslationService.translateComment, hash guard, fake provider)
  - phase: 10-05
    provides: AiProviderError with retryAfterSeconds, hardened provider client
  - phase: 10-06
    provides: multilingual search over stored translations
provides:
  - AiTranslationService.translatePost with chunked calls and a missing-locale retry
  - PostTranslationResultSchema and null-aware translation prompt
  - post create/edit enqueue hooks (after commit)
  - AiQueueService.sweep(limitPerWorkspace) and AiQueueService.handle(job)
  - ai-translate-sweep schedule ("0 */12 * * *" UTC), AI_SWEEP_QUEUE, MAX_RATE_LIMITED_RESENDS
affects: [10-08, 10-09, 10-10, 10-11]
status: complete
commits: 2
plan_head_before: 0cd45103949f9276370351ba322f60f7df5c67d7
plan_head_after: 6195e98c785537f21b1d4234497d6509c04a8d22
actuals:
  tokens: 15000
  tasks: 2
  commits: 2
tech-stack:
  added: []
  patterns:
    - "One shared load/guarded-write path for comments and posts; the write is always UPDATE ... WHERE content_hash = hash-read"
    - "429 completes the job and sends a delayed copy (startAfter = max(Retry-After, 30 s), rateLimitedCount + 1); at 10 it rethrows to pg-boss backoff"
    - "Sweep is one ranked SQL statement per kind (row_number per workspace), sent through the same singleton-keyed path as enqueue"
key-files:
  created:
    - apps/api/test/ai-translate-posts.test.ts
    - apps/api/test/ai-translate-queue.test.ts
  modified:
    - apps/api/src/ai/translation.service.ts
    - apps/api/src/ai/prompts.ts
    - apps/api/src/ai/queue.service.ts
    - apps/api/src/feedback/posts.service.ts
    - apps/api/test/support/fake-ai-provider.ts
key-decisions:
  - "Existing ai-translate queues keep their policy, so start() calls updateQueue to refresh retry settings on every boot instead of only creating"
  - "sweep() returns the ids it selected per kind (the plan only logs counts), so tests are deterministic while the worker is running"
  - "Queue handler is a public handle(job) method so retry, 429 and gate behavior is tested without waiting for pg-boss timers"
requirements-completed: [AIT-03, AIT-04, AIT-05, AIT-12]
---

# Phase 10 Plan 07: Post Translation and Queue Hardening Summary

Posts and comment edits now go through the same guarded translation pipeline as new comments, and the queue throttles per workspace, honors Retry-After, retries with backoff, respects the product switch, and repairs or backfills missing translations every 12 hours.

## Accomplishments

- **Posts.** `translatePost` loads title and description by id (skipping deleted, merged or switched-off rows), returns early when `translated_hash` already equals `content_hash`, and writes with the `content_hash` guard. A null description stays null in every entry. The comment and post paths share one `run` so the gate and the guard are not duplicated.
- **Chunking.** Content up to 1,500 characters makes one call for all 13 targets; longer content makes 3 calls of 5, 4 and 4. The first call's detected source locale is authoritative and later groups drop it. Missing locales get exactly one more call for only those; if any is still missing the job throws `provider_bad_output` and nothing is stored as current.
- **Hooks.** `PostsService` takes an optional `AiQueueService` and awaits `enqueue("post", id)` after the create and update transactions resolve. The comment edit hook was already added in 10-03 and is reused, not duplicated.
- **Queue.** `ai-translate` is created or refreshed with retryLimit 8, retryDelay 30, backoff, retryDelayMax 3600. The worker runs `localConcurrency 4` and `groupConcurrency 2`, so one workspace never has more than 2 active jobs. `ai-translate-sweep` is a `singleton` queue scheduled at `0 */12 * * *` UTC with a worker that calls `sweep()`.
- **Error policy.** The handler first checks the product switch and provider row (queued jobs become no-ops, D-12). A 429 completes the job and sends a copy with `startAfter = max(Retry-After, 30)` and `rateLimitedCount + 1`, up to 10 times. `provider_auth_failed` logs the code at warn and completes. Everything else rethrows for pg-boss backoff.
- **Sweep.** One SQL statement per kind ranks eligible rows per workspace (`row_number`, newest first), keeps up to 500, and sends them through the same singleton-keyed path as `enqueue`. Eligible means: product not deleted and switched on, provider row present, row and its post not deleted, post not merged, `translated_hash IS DISTINCT FROM content_hash`. Logs carry counts only. The same pass is the backfill for content created before the feature.

## Task Commits

1. Task 1: `5f779cc` feat(10-07): post translation with chunking, missing-locale retry and post edit hooks
2. Task 2: `6195e98` feat(10-07): harden ai-translate queue with 429 re-send, per-workspace concurrency and 12h sweep

## Verification

- Task 1 verify (`ai-translate-posts`, `ai-translation`, `posts`, `comments`, plus `post-edit`): 5 files, 37 tests pass. `aiQueue` count is 3 in `posts.service.ts` and 3 in `comments.service.ts`; `translatePost` count in `queue.service.ts` is 1.
- Task 2 verify (`ai-translate-queue`, `ai-translate-posts`, `ai-translation`): 3 files, 17 tests pass. Greps: cron string 1, `groupConcurrency` 1, `rateLimitedCount` 3.
- Full API suite: 76 files, 975 tests pass (the `UnclassifiedProbeController` stack in the output is an intentional negative test).
- api typecheck exits 0. Root lint exits 0 with only pre-existing warnings, none in touched files.

## Deviations from Plan

**1. [Rule 1 - Bug] max_tokens had no room for JSON overhead**
- **Found during:** Task 1, chunking
- **Issue:** The planned `ceil(chars x targets x 1.3 / 3)` gives about 56 tokens for a 10-character comment into 13 locales, which a real provider would cut off mid-object (the fake provider ignores it).
- **Fix:** Added `40 x targets + 200` to the formula, still capped at 16,000.
- **Files modified:** apps/api/src/ai/translation.service.ts
- **Commit:** 5f779cc

**2. [Rule 3 - Blocking] An existing queue is not reconfigured by createQueue**
- **Found during:** Task 2, queue configuration
- **Issue:** 10-03 queues already exist with retryLimit 3 in any database that has run the tracer; `if (!getQueue) createQueue` would never apply the new retry settings.
- **Fix:** `start()` calls `updateQueue` with the retry options when the queue exists.
- **Files modified:** apps/api/src/ai/queue.service.ts
- **Commit:** 6195e98

**3. [Minor] Test 3 asserts the observed pg-boss retry shape**
- **Issue:** The plan expects `retry_count 1` after one failed attempt. pg-boss 12.38.2 leaves `retry_count` at 0 while the job waits in `retry` and counts the retry when it is fetched again.
- **Resolution:** The test asserts state `retry`, `retry_count 0` and a `start_after` at least 25 s ahead. Behavior is as the plan intends (backoff with up to 8 retries).

**4. [Minor] sweep() returns selected ids; handler is a public method**
- `sweep()` returns `{ comment: string[], post: string[] }` instead of nothing, and the worker body is `handle(job)`. Both exist so tests can assert exact selections and error policy without racing the running worker or waiting on 30 s timers.

**5. [Minor] Fake provider updates**
- `fake-ai-provider.ts` now answers only the targets named in the system prompt and keeps null fields null, so chunk and null-description tests are possible. `fieldsOf` is typed `string | null`. Existing tests are unchanged and still pass.

**Total deviations:** 5 (1 Rule 1, 1 Rule 3, 3 minor). **Impact:** none on the plan's behavior.

## Known Stubs

None.

## Known Limitations

- Chunk groups run sequentially (the first call decides the source locale). A 5,000-character post takes up to 4 provider calls per job; throughput relies on the 4 local workers and the 2-per-workspace cap.
- The sweep selects up to 500 rows per workspace per kind but sends them one by one; at 1,000 sends per workspace this is slow but bounded and runs every 12 hours.
- Other code paths that rewrite post titles or descriptions (moderation, merge) do not enqueue directly; the 12-hour sweep repairs them.

## Threat Flags

None beyond the plan's register. T-10-15 (group concurrency 2, local 4, 500 sweep cap; queue configuration asserted), T-10-16 (30 s floor, 10 re-sends, auth failures not retried), T-10-17 (schema per kind, every target required, guarded write; edit-race and missing-locale tests), T-10-18 (job data is kind, id and rateLimitedCount; logs carry ids, codes and counts), T-10-19 (workspace derived from the row's own join; provider-less workspace gets nothing in the sweep test) are mitigated.

## Self-Check: PASSED

- Created files exist: ai-translate-posts.test.ts, ai-translate-queue.test.ts.
- Commits `5f779cc` and `6195e98` are ancestors of HEAD.
