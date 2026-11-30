---
phase: 10-ai-translation-replies
fixed_at: 2026-11-30T14:20:00Z
review_path: .planning/phases/10-ai-translation-replies/10-REVIEW.md
iteration: 1
findings_in_scope: 8
fixed: 8
skipped: 0
status: all_fixed
---

# Phase 10: Code Review Fix Report

**Fixed at:** 2026-11-30T14:20:00Z
**Source review:** .planning/phases/10-ai-translation-replies/10-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 8 (CR-01, CR-02, WR-01 to WR-04, plus IN-04 and IN-05, which the caller allowed because each is small)
- Fixed: 8
- Skipped: 0
- Not touched by request: IN-01, IN-02, IN-03

`workflow.use_worktrees` is `false` in this repo, so every fix was edited and committed in the main checkout on `feat/phase-10-ai-translation`. No worktree, temp branch or recovery sentinel was created. The verification below ran in that same checkout, so it can be reproduced from it.

## Fixed Issues

### CR-01: Changing the provider base URL reuses the stored API key

**Files modified:** `apps/api/src/ai/ai-provider.service.ts`, `packages/types/src/index.ts`, `apps/web/components/ai/ai-provider-form.tsx`, `apps/web/lib/i18n/locales/*.json` (13), `apps/api/test/ai-settings.test.ts`
**Commit:** 2d83744
**Applied fix:** A PUT without `apiKey` that changes the URL origin now returns 400 `ai_api_key_required` and leaves the row untouched. The stored key may only go back to the origin it was entered for. The code is in `API_ERROR_CODES`, and the form maps it to a new `ai.errKeyRequired` string in all 13 locales. A test covers the 400 and an unchanged row, and a follow-up PUT with a new key succeeds.

### CR-02: Changelog auto-save persists Translate with AI drafts

**Files modified:** `apps/web/components/changelog/changelog-editor.tsx`, `apps/web/test/changelog-admin.test.tsx`
**Commit:** 484158c
**Applied fix:** `onDraft` sets an `aiDraftPending` flag. The auto-save gate is now the exported `shouldAutoSave()`, which is false while the flag is set. The flag clears only after an explicit Save draft or Publish succeeds. It covers the case where the user edits the title after translating: the AI text is in the same `translations` body, so pausing auto-save is the correct scope, not just not marking the form dirty. The status still shows "unsaved". The FAQ dialog and roadmap modal were checked. Neither has auto-save, because both only call `setTranslations` and save on submit, so they needed no change. The test is a unit test of the gate, since the web suite is static-render only with no DOM or timer harness.

### WR-01: Long content in a language outside the first chunk is detected as "und"

**Files modified:** `apps/api/src/ai/prompts.ts`, `apps/api/src/ai/translation.service.ts`, `apps/api/test/ai-translate-posts.test.ts`
**Commit:** cbd5d9a
**Applied fix:** The detection instruction now lists every `SUPPORTED_LOCALES` code in every call, however few targets that call has. The detected value is reduced to its base subtag and stored only if it is in `SUPPORTED_LOCALES`. Otherwise it becomes `null` ("und"). The source locale is never in the stored translations, because `expected` already excludes it. Tests cover the prompt content, `pt-BR` normalised to `pt` with no self-translation stored, and an unsupported code stored as unknown.

### WR-02: No "Show original" toggle when the source locale is unknown

**Files modified:** `apps/web/components/post/translation.tsx`, `apps/web/test/translation-display.test.tsx`, `apps/web/lib/i18n/locales/*.json` (13)
**Commit:** 8cb425b
**Applied fix:** `TranslationToggle` renders whenever a translation is shown. With a known source it keeps "Translated from {language}". With none it shows "Translated automatically". No existing `ai.*` key fit, so `ai.translatedAutomatically` was added in all 13 locales. 10-UI-SPEC.md does not define this case, so the wording is mine and worth a glance.

### WR-03: Retry-After applied to one job, not the workspace

**Files modified:** `apps/api/src/ai/queue.service.ts`, `apps/api/test/ai-translate-queue.test.ts`
**Commit:** 02bd33f
**Applied fix:** A per-workspace in-memory `pausedUntil` map is set on a 429 (to the same delay the job is re-sent with). `handle()` checks it after `lookup()`. A paused workspace's job is re-sent with `startAfter` equal to the remaining pause, with no provider call and no increment of `rateLimitedCount`. In memory means each API instance learns the pause from its own first 429, and a `ponytail:` comment marks that ceiling. The existing 429 test reused one workspace across three cases, which the pause now (correctly) defers, so it uses a workspace per case. A new test covers deferral without a provider call, and an unaffected second workspace.

### WR-04: 60 s deadline and 300 s job expiry shorter than the token budget

**Files modified:** `apps/api/src/ai/translation.service.ts`, `apps/api/src/ai/provider-client.ts`, `apps/api/src/ai/queue.service.ts`, `apps/api/test/ai-translation-budget.test.ts` (new)
**Commit:** fc03aff
**Applied fix:**
- Calls are planned to a 5,000-output-token budget (`planTranslationCalls`). It replaces the fixed 1,500-character threshold and the 5/4/4 split. It gives the same 5/4/4 split at about 1,800 characters, and more, smaller calls for longer content (at most 2 locales per call for the longest 5,100-character content).
- Each call's deadline is `min(150 s, 30 s + 20 ms per requested output token)`.
- The 400 "retry without response_format" in `chat()` now shares the original deadline instead of getting a second full one.
- `expireInSeconds` goes from 300 to 1800. The worst case is 7 planned calls plus 1 missing-locale call at 150 s each, which is 1200 s. A new test computes this from the planner and fails if the expiry is ever lower than that worst case.
- The new test file is `ai-translation-budget.test.ts`, which also checks the plan covers every locale exactly once.

### IN-04: API key not trimmed

**Files modified:** `packages/types/src/ai.ts`, `apps/api/test/ai-settings.test.ts`
**Commit:** dbbb528
**Applied fix:** `UpdateAiProviderInputSchema.apiKey` is `z.string().trim().min(1)...`, so the encrypted key and `apiKeyLast4` are the trimmed value. A test sends `"  key\n"` and checks the mask and the decrypted value.

### IN-05: Decrypt failure retried as a generic error

**Files modified:** `apps/api/src/ai/translation.service.ts`, `apps/api/src/ai/provider-client.ts`, `apps/api/src/ai/queue.service.ts`, `apps/api/src/ai/ai-provider.service.ts`, `packages/types/src/ai.ts`, `apps/web/components/ai/ai-provider-form.tsx`, `apps/web/lib/i18n/locales/*.json` (13), tests
**Commit:** c845c96
**Applied fix:** A decrypt failure now throws `AiProviderError("ai_secrets_key_invalid")`. The queue completes that job like `provider_auth_failed`: no retry, a code-only warn line, and no provider call. Test connection returns `ai_secrets_key_invalid` when a saved row will not open (it used to say `ai_not_configured`). The form maps it to a new `ai.errSecretsKeyInvalid` string in all 13 locales. Note that the 12h sweep still re-queues these rows. Each job now ends at the decrypt step, with no provider call or token spend, until the key is entered again.

## Skipped Issues

None. Every in-scope finding was confirmed against the code before it was changed.

## Verification

Run in the main checkout (`use_worktrees=false`), after all fixes:

| Check | Result |
|---|---|
| `@userhq/api` test | 80 files, 1009 tests passed |
| `@userhq/web` test | 47 files, 402 tests passed |
| `@userhq/types` test | 4 files, 46 tests passed |
| `@userhq/db` test | 1 file, 7 tests passed |
| `test:lint-rules` | 26 passed |
| Typecheck (types, db, web, api) | all exit 0 |
| Root `bun run lint` | exit 0 (unused-variable warnings only, no errors) |
| `@userhq/web` build | succeeded (vinext standalone output generated) |

Not run: the Playwright browser specs (`test:browser`) and the API e2e config, which are outside the requested scope.

---

_Fixed: 2026-11-30T14:20:00Z_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
