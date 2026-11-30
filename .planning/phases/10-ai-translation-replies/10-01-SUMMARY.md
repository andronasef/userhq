---
phase: 10-ai-translation-replies
plan: "01"
subsystem: database
tags: [aes-256-gcm, drizzle, postgres, tsvector, env, secrets]
requires:
  - phase: 09
    provides: migrations through 0027, posts/comments/products/user tables
provides:
  - AI_SECRETS_KEY and AI_ALLOW_PRIVATE_PROVIDER_URLS env settings (validated at boot)
  - encryptSecret / decryptSecret / secretsKeyFromEnv (AES-256-GCM v1 envelope, AAD = workspaceId)
  - Migration 0028 with the whole phase schema
  - workspace_ai_providers table; translation columns on posts and comments; multilingual posts.search
  - products.ai_translation_enabled / ai_replies_enabled; user.locale
affects: [10-02, 10-03, 10-04, 10-05, 10-06, 10-07, 10-08, 10-09, 10-10, 10-11]
status: complete
commits: 3
plan_head_before: 19e7f7e25b6f2d9adae1b5e28f59a83e91a53667
plan_head_after: 03915ce4ed984f5e9391fff5b506e84ad9bbcf4a
actuals:
  tokens: 11000
  tasks: 3
  commits: 3
tech-stack:
  added: []
  patterns:
    - "Secrets error messages are fixed strings; node:crypto errors are caught and replaced"
    - "Generated md5 content_hash vs stored translated_hash for staleness detection"
key-files:
  created:
    - apps/api/src/ai/secrets.ts
    - apps/api/test/ai-secrets.test.ts
    - packages/db/src/schema/ai.ts
    - packages/db/migrations/0028_flawless_black_tom.sql
    - packages/db/migrations/meta/0028_snapshot.json
  modified:
    - apps/api/src/env.ts
    - .env.example
    - apps/api/test/support/test-app.ts
    - apps/api/test/env.test.ts
    - apps/api/test/account.test.ts
    - packages/db/src/schema/feedback.ts
    - packages/db/src/schema/tenancy.ts
    - packages/db/src/schema/auth.ts
    - packages/db/src/index.ts
    - packages/db/migrations/meta/_journal.json
key-decisions:
  - "AI_SECRETS_KEY stays optional; the boot check only rejects a present key that is not base64 of exactly 32 bytes"
  - "Hand-reordered the generated migration instead of regenerating (per plan)"
requirements-completed: []
---

# Phase 10 Plan 01: Foundation Summary

Master-key env settings, a tested AES-256-GCM secrets helper, and the whole phase schema in one reviewed migration (0028) with `posts_search_gin` recreated.

## Accomplishments

- `AI_SECRETS_KEY` is validated in `EnvSchema.superRefine` (base64, exactly 32 bytes). The issue message names the variable only. `AI_ALLOW_PRIVATE_PROVIDER_URLS` defaults to false.
- `apps/api/src/ai/secrets.ts`: `v1:iv:tag:ct` envelope, 12-byte random IV, AAD = workspaceId. Every failure throws the fixed message "secret decryption failed".
- Schema: provider table, translation columns and generated `content_hash` on posts and comments, multilingual `posts.search`, product AI switches (default true), `user.locale`.

## Migration review (Task 3)

drizzle-kit emitted `ALTER TABLE posts drop column search` and the re-add as the second and third statements, before `posts.translations` exists. The new expression references `translations`, so that order would have failed. It also did not re-emit `posts_search_gin`; dropping the column drops the index.

Fixes applied by hand (file reordered, not regenerated):
- Moved the search drop and add after `ALTER TABLE "posts" ADD COLUMN "translated_hash"`.
- **Appended `CREATE INDEX "posts_search_gin" ON "posts" USING gin ("search")` by hand** (yes, it was missing).

Final statement list: CREATE TABLE workspace_ai_providers; ADD user.locale; ADD comments source_locale, translations, content_hash, translated_hash; ADD posts source_locale, translations, content_hash, translated_hash; DROP posts.search; ADD posts.search (multilingual); CREATE INDEX posts_search_gin; ADD products ai_translation_enabled, ai_replies_enabled; ADD FK workspace_ai_providers -> workspaces ON DELETE cascade.

## Verification

- `db:check`: "Everything's fine".
- Full API suite: 69 files, 888 tests, all pass (posts, board and moderation search cases included).
- API and web typecheck pass. Root lint exits 0 (pre-existing warnings only).

## Deviations from Plan

**1. [Rule 3 - Blocking] Pre-existing red account tests blocked the full-suite gate**
- **Found during:** Task 3 full API suite
- **Issue:** 6 tests failed before any of this plan's behavior was involved. `GET /account` serializes `emailEnabled: this.env.EMAIL_ENABLED` as a boolean, but the `createTestApp` env literal never set `EMAIL_ENABLED`, so it returned 500. After fixing that, `account.test.ts` still asserted the pre-`emailEnabled` response shape. The cause is the earlier "disable comment emails by default" change, not the schema.
- **Fix:** `test-app.ts` sets `EMAIL_ENABLED: process.env.EMAIL_ENABLED === "true"` (mirrors `vitest.config.ts`); `account.test.ts` expects `emailEnabled: true` in the body and key list.
- **Files modified:** apps/api/test/support/test-app.ts, apps/api/test/account.test.ts
- **Commit:** 03915ce

None otherwise; the plan ran as written.

## Known Stubs

None.

## Threat Flags

None. T-10-05, T-10-39 and T-10-40 mitigations are in place (reviewed migration, fixed error messages with tests, strict key validation).

## Notes for later plans

- The `E'\n'` in the `content_hash` expression is a literal newline inside the SQL string (as generated); it is valid and stable.
- Requirements AIT-01/02/03/10/11/12 are only foundation-complete here (schema and secrets). They are not marked complete in REQUIREMENTS.md; later plans deliver the behavior.

## Self-Check: PASSED

All created files exist; commits 4162c07, d1ca95b and 03915ce are on the branch.
