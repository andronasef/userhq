---
phase: 10-ai-translation-replies
reviewed: 2026-11-30T12:00:00Z
depth: standard
files_reviewed: 73
files_reviewed_list:
  - apps/api/package.json
  - apps/api/src/account/account.controller.ts
  - apps/api/src/ai/ai-assist.controller.ts
  - apps/api/src/ai/ai-assist.service.ts
  - apps/api/src/ai/ai-provider.service.ts
  - apps/api/src/ai/ai-settings.controller.ts
  - apps/api/src/ai/ai.module.ts
  - apps/api/src/ai/assist-prompts.ts
  - apps/api/src/ai/prompts.ts
  - apps/api/src/ai/provider-client.ts
  - apps/api/src/ai/queue.service.ts
  - apps/api/src/ai/secrets.ts
  - apps/api/src/ai/translation.service.ts
  - apps/api/src/ai/viewer-locale.ts
  - apps/api/src/auth/auth.ts
  - apps/api/src/auth/me.controller.ts
  - apps/api/src/common/outbound-http.ts
  - apps/api/src/email/render.ts
  - apps/api/src/email/worker.ts
  - apps/api/src/env.ts
  - apps/api/src/faq/portal-faq.controller.ts
  - apps/api/src/feedback/admin-posts.controller.ts
  - apps/api/src/feedback/comments.service.ts
  - apps/api/src/feedback/feedback.module.ts
  - apps/api/src/feedback/moderation.service.ts
  - apps/api/src/feedback/portal-posts.controller.ts
  - apps/api/src/feedback/posts.service.ts
  - apps/api/src/feedback/search.ts
  - apps/api/src/i18n/messages.ts
  - apps/api/src/products/products.controller.ts
  - apps/api/src/push/push.service.ts
  - apps/api/test/support/fake-ai-provider.ts
  - apps/api/test/support/test-app.ts
  - apps/web/app/[ws]/[product]/p/[ref]/page.tsx
  - apps/web/app/dashboard/[ws]/[product]/board/[number]/post-detail-view.tsx
  - apps/web/app/dashboard/[ws]/[product]/settings/page.tsx
  - apps/web/app/dashboard/[ws]/[product]/settings/product-ai-form.tsx
  - apps/web/app/dashboard/[ws]/settings/ai/page.tsx
  - apps/web/app/dashboard/[ws]/settings/api-keys/page.tsx
  - apps/web/app/dashboard/[ws]/settings/page.tsx
  - apps/web/app/dashboard/[ws]/settings/webhooks/page.tsx
  - apps/web/app/layout.tsx
  - apps/web/components/ai/ai-provider-form.tsx
  - apps/web/components/ai/translate-with-ai.tsx
  - apps/web/components/board/post-row.tsx
  - apps/web/components/changelog/changelog-editor.tsx
  - apps/web/components/dashboard/board-table.tsx
  - apps/web/components/entry-locale-tabs.tsx
  - apps/web/components/faq/faq-portal.tsx
  - apps/web/components/faq/faq-question-dialog.tsx
  - apps/web/components/page-header.tsx
  - apps/web/components/plain-text.tsx
  - apps/web/components/post/comment-composer.tsx
  - apps/web/components/post/comment-item.tsx
  - apps/web/components/post/post-timeline.tsx
  - apps/web/components/post/translation.tsx
  - apps/web/components/roadmap/roadmap-item-modal.tsx
  - apps/web/lib/api-server.ts
  - apps/web/lib/i18n/context.tsx
  - apps/web/lib/i18n/index.ts
  - apps/web/lib/i18n/server.ts
  - packages/db/migrations/0028_flawless_black_tom.sql
  - packages/db/src/index.ts
  - packages/db/src/schema/ai.ts
  - packages/db/src/schema/auth.ts
  - packages/db/src/schema/feedback.ts
  - packages/db/src/schema/tenancy.ts
  - packages/types/src/account.ts
  - packages/types/src/ai.ts
  - packages/types/src/faq.ts
  - packages/types/src/feedback.ts
  - packages/types/src/index.ts
  - packages/types/src/tenancy.ts
findings:
  critical: 2
  warning: 4
  info: 5
  total: 11
status: issues_found
---

# Phase 10: Code Review Report

**Reviewed:** 2026-11-30T12:00:00Z
**Depth:** standard
**Files Reviewed:** 73
**Status:** issues_found

## Summary

This review covers the phase 10 source changes (diff base `19e7f7e`):
- the AI provider settings and encrypted key storage
- the outbound SSRF guard
- the translation pipeline (prompts, chunking, the pg-boss queue and the 12h sweep)
- the stale-hash read paths in posts, comments, email, push and FAQ
- the public DTOs
- the web translation scope and toggle
- the Write with AI and Translate with AI editor flows

The 13 locale JSON files in scope are message data. They were not reviewed as source and are left out of the list above.

These areas held up under tracing:
- **Tenant scoping:** every AI service scopes its queries by workspace and product. The translation worker derives the workspace from the row's own joins, never from the job payload.
- **Public DTOs:** they select one locale's translation through an explicit column select.
- **Enqueue timing:** jobs are enqueued after the transaction commits.
- **Stale-hash guards:** both reads (`translated_hash = content_hash`) and writes (`WHERE content_hash = row.hash`) check the hash.
- **Rendering:** translated text renders through `PlainText`, never as HTML.
- **Rich text:** Tiptap structure survives text-node rebuilds.
- **Write with AI:** it never auto-posts.
- **Roadmap Translate:** it sends public fields only.
- **API keys:** the global guard rejects API keys on the AI routes.
- **Error output:** no error path echoes the provider key.

Two defects break the phase's own guarantees:
1. Any admin can send the stored provider key to a server of their choice by changing the base URL without re-entering the key.
2. In the changelog editor, AI translation drafts are auto-saved, and go live on published entries, three seconds after they are generated.

The necessity reference (`~/.claude/gsd-core/references/necessity-review.md`) was not read for this review. Necessity was not assessed, so the frontmatter omits `necessity:`.

## Critical Issues

### CR-01: Changing the provider base URL reuses the stored API key, which lets anyone who sets the URL take the key

**File:** `apps/api/src/ai/ai-provider.service.ts:52-71`
**Issue:** When `input.apiKey` is undefined, `saveSettings` copies the existing `apiKeyCiphertext` unchanged (lines 58-65). It then upserts the row with the new `input.baseUrl` (lines 67-71); `baseUrl` is only checked for SSRF (line 52). The very next `testConnection` (lines 80-93), or any queued translation job, decrypts the key and sends it as `Authorization: Bearer <key>` to the new host.

So any owner or admin of the workspace can recover the plaintext key by pointing `baseUrl` at a server they control and pressing Test connection. That includes an admin who never saw the key and a compromised admin account. The phase requires the key to stay write-only, never returned and never logged. The test at `ai-settings.test.ts:87` only covers keeping the key with an unchanged URL.
**Fix:** Require a fresh key whenever the provider origin changes.
```ts
} else {
  const [existing] = await this.db
    .select({ baseUrl: workspaceAiProviders.baseUrl, apiKeyCiphertext: workspaceAiProviders.apiKeyCiphertext, apiKeyLast4: workspaceAiProviders.apiKeyLast4 })
    .from(workspaceAiProviders)
    .where(eq(workspaceAiProviders.workspaceId, workspaceId))
    .limit(1);
  if (!existing) throw new ApiException("validation_failed", 400, "An API key is required.");
  if (new URL(existing.baseUrl).origin !== new URL(input.baseUrl).origin) {
    throw new ApiException("validation_failed", 400, "Re-enter the API key when changing the provider URL.");
  }
  key = { apiKeyCiphertext: existing.apiKeyCiphertext, apiKeyLast4: existing.apiKeyLast4 };
}
```
Add a test: changing `baseUrl` without `apiKey` returns 400, and the stored row keeps its old URL.

### CR-02: Changelog auto-save persists Translate with AI drafts without review and publishes them on live entries

**File:** `apps/web/components/changelog/changelog-editor.tsx:624-630` (onDraft) and `:235-263` (auto-save)
**Issue:** `onDraft` calls `setIsDirty(true)` and merges the AI output into `translations`. For any existing entry, the debounced auto-save effect fires whenever `isDirty` is true. Its only guard is `if (!entryId || !isDirty || isSaving) return;`, with no check on the published state. After 3 s it PATCHes `translations` to the server.

On a published changelog entry, unreviewed machine translations therefore go public within three seconds of clicking Translate with AI. This contradicts D-15, which says AI output is a draft saved only through the normal save, and the 10-11 summary's "Nothing is saved". The FAQ and roadmap dialogs have no auto-save, so this only affects the changelog.
**Fix:** Keep AI drafts out of the auto-save path. The smallest fix is to stop marking the form dirty from `onDraft` and track AI drafts separately, so only the explicit Save or Publish action sends them.
```tsx
onDraft={(loc, fields) => {
  setHasUnsavedAiDraft(true); // shown as "unsaved"; auto-save ignores it
  setTranslations((prev) => ({ ...prev, [loc]: { ...prev[loc], ...(fields as ChangelogTranslation) } }));
}}
```
Also either leave `translations` out of the auto-save body or skip auto-save while `hasUnsavedAiDraft` is set, and clear the flag on an explicit save. Add a test that a published entry is not PATCHed after `onDraft` until the user saves.

## Warnings

### WR-01: Long content in a language outside the first chunk is detected as "und", which stores a self-translation and no source locale

**File:** `apps/api/src/ai/translation.service.ts:177-195`, `apps/api/src/ai/prompts.ts:46`
**Issue:** Text longer than `CHUNK_CHARS` (1500) is split into the groups `[en, ar, de, es, fr]`, `[pt, ru, hi, fil]` and `[id, ja, ko, zh]`. Only the first call's detected locale is used (lines 190-193). The prompt tells the model to report the source as "one of the target codes, or "und" when it is not one of them", and the first call's targets are only en/ar/de/es/fr.

A long post in Japanese, Russian, Hindi, Portuguese and the like is therefore stored with `sourceLocale = null`. `expected` then covers all 13 locales, so a same-language "translation" of the post is stored for its own locale. Readers in that locale are served the model's rewrite instead of the author's text, and WR-02 hides the way back. The detected value is also never checked against `SUPPORTED_LOCALES`, so any string the model returns is stored and sent in public DTOs. It renders as text, so this is not an XSS vector.
**Fix:** Ask for detection against the full locale list, separate from the translation targets. For example, add a `detectFrom: SUPPORTED_LOCALES` line to the prompt and use it in every chunk's call. Then validate the result:
```ts
const base = detected.trim().toLowerCase().split(/[-_]/)[0];
source = (SUPPORTED_LOCALES as readonly string[]).includes(base) ? base : null;
```

### WR-02: When the source locale is unknown, readers see the translation but get no "Show original" toggle

**File:** `apps/web/components/post/translation.tsx:85` vs `:70-73`
**Issue:** `TranslatedValue` shows the translated text whenever `scope.hasTranslation` is set. `TranslationToggle` returns `null` when `!scope.sourceLocale`. A post or comment stored with `sourceLocale = null` (any "und" detection, and every long post covered by WR-01) is therefore shown machine-translated with no label and no way to see the original. That breaks D-11 (machine translation is always labelled and reversible). On the API side, `currentPostTranslation` (`posts.service.ts:795`) serves the translation in this case because `NULL IS DISTINCT FROM locale` is true.
**Fix:** Render the toggle whenever `hasTranslation` is set, and use generic wording when the language is unknown:
```tsx
if (!scope?.hasTranslation) return null;
const label = scope.sourceLocale
  ? t("ai.translatedFrom", { language: languageName(scope.sourceLocale, locale) })
  : t("ai.translatedAutomatically");
```

### WR-03: Retry-After is applied to one job, not the workspace, so a backlog keeps hitting a rate-limited provider

**File:** `apps/api/src/ai/queue.service.ts:158-165`
**Issue:** On `provider_rate_limited`, only the failing job is completed and re-sent with `startAfter = max(Retry-After, 30)`. The other active job in the same group (`groupConcurrency: 2`) and every queued job for that workspace keep calling the provider straight away. Each one is then rate-limited and re-sent separately. During a sweep backlog (up to 500 rows per kind per workspace), this hammers the provider for the whole Retry-After window. It burns each job's 10 rate-limit resends, after which the error is rethrown into pg-boss's 8 retries, and rows end up failed until the next 12h sweep. This defeats the "honour 429 / Retry-After" requirement wherever it matters.
**Fix:** Record a per-workspace pause and check it before calling the provider:
```ts
// on 429
this.pausedUntil.set(target.workspaceId, Date.now() + delay * 1000); // or a DB column for multi-instance
// at the top of handle(), after lookup()
const until = this.pausedUntil.get(target.workspaceId);
if (until && until > Date.now()) {
  await this.send(this.boss, data, target.workspaceId, Math.ceil((until - Date.now()) / 1000));
  return;
}
```
Re-sending a deferred job this way should not count against `rateLimitedCount`. With more than one API instance, store the pause on `workspace_ai_providers`.

### WR-04: The 60 s provider deadline and the 300 s job expiry are shorter than the token budget the service requests

**File:** `apps/api/src/ai/provider-client.ts:7`, `apps/api/src/ai/translation.service.ts:152`, `apps/api/src/ai/queue.service.ts:27`
**Issue:**
- **Deadline vs output size:** `maxTokens` can reach 16,000. A 5,000-char post or comment, chunked into 5 locales, needs about 6-8k output tokens per call, but each call has a hard 60 s deadline (`DEFAULT_DEADLINE_MS`). At 50-100 tok/s, typical for hosted mid-tier models and optimistic for local Ollama (an explicitly supported self-host target), that is well over 60 s.
- **Retry cost:** a timed-out call surfaces as `provider_unreachable`, so the job is retried 8 times and swept again every 12h. Every attempt is billed, and the translation never lands.
- **Job expiry:** one job can make up to four 60 s calls, plus the 400 fallback re-call, which exceeds `expireInSeconds: 300`. pg-boss then expires the job mid-flight and retries it while the original is still spending tokens.
**Fix:**
- Derive the deadline from the request size, for example `deadlineMs: Math.min(300_000, 30_000 + maxTokens * 25)`.
- Reduce `CHUNK_CHARS` or the chunk sizes so the worst case fits.
- Set `expireInSeconds` above the job's worst-case total, for example `groups × deadline + margin`, or 900.

## Info

### IN-01: The post search vector keeps matching stale translations after an edit

**File:** `packages/db/migrations/0028_flawless_black_tom.sql:32` (mirrored in `packages/db/src/schema/feedback.ts`, the `search` generated column)
**Issue:** `jsonb_to_tsvector('simple', translations, '["string"]')` indexes `translations` whatever `translated_hash` says. After an author edits a post, searches still match the old translated wording until the re-translation lands, or indefinitely if it keeps failing (see WR-04). Read paths hide stale translations, but search does not.
**Fix:** Clear `translations` (or the stale part) in the same update that changes the content, or accept the gap and document it.

### IN-02: The per-job load ignores product deletion, and for comments, parent-post deletion

**File:** `apps/api/src/ai/translation.service.ts:74` and `:105`; `apps/api/src/ai/queue.service.ts` `lookup()`
**Issue:** The sweep filters `products.deletedAt IS NULL` and `posts.deletedAt IS NULL` (queue.service.ts:189-199). The job path checks only the row's own `deletedAt`. Jobs already queued for a product being deleted, or for comments on a deleted post, still call the provider and spend tokens.
**Fix:** Add `isNull(products.deletedAt)`, and for comments `isNull(posts.deletedAt)`, to the `load()` queries.

### IN-03: AI_ALLOW_PRIVATE_PROVIDER_URLS also allows plain http to public hosts

**File:** `apps/api/src/common/outbound-http.ts:182`
**Issue:** The flag is meant for a local Ollama or LAN provider. The protocol check, however, allows `http:` for any host once it is set, so the bearer key can be sent in cleartext over the public internet. With the flag on, Test connection's distinct `auth_failed` / `unreachable` / `bad_output` codes also work as a blind internal port scanner for admins.
**Fix:** Allow `http:` only when the resolved address is private or loopback, and keep `https:` required for public addresses.

### IN-04: The API key is not trimmed before it is encrypted and masked

**File:** `apps/api/src/ai/ai-provider.service.ts:56`
**Issue:** A key pasted with a trailing newline or space is stored as-is, and `apiKeyLast4` then shows the whitespace. Every call then fails with `provider_auth_failed`, and the reason is hard to see.
**Fix:** Trim it in the shared Zod schema (`z.string().trim().min(1)`) or before `encryptSecret`.

### IN-05: A decrypt failure is retried as a generic error on every job and every sweep

**File:** `apps/api/src/ai/translation.service.ts:210-211`
**Issue:** If `AI_SECRETS_KEY` is rotated or the ciphertext is corrupt, decryption throws. That error is wrapped as `new Error("translation failed")`, so every queued row is retried 8 times and requeued every 12h, with no clear signal beyond a "failed" log line. `provider_auth_failed` is handled as non-retryable, but this equivalent case is not.
**Fix:** Map decrypt failures to a dedicated non-retryable code, for example `ai_secrets_key_invalid`. Complete the job the way auth failures are completed (queue.service.ts:153-156), and show it in the settings page status.

---

_Reviewed: 2026-11-30T12:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
