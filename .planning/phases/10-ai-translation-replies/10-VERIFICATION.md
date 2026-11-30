---
phase: 10-ai-translation-replies
verified: 2026-11-30T16:30:00Z
status: human_needed
score: 8/8 roadmap success criteria verified; 12/12 requirements satisfied (AIT-07 gap closed in 0915339)
covered_files:
  - ".env.example"
  - ".planning/phases/10-ai-translation-replies/10-01-PLAN.md"
  - ".planning/phases/10-ai-translation-replies/10-01-SUMMARY.md"
  - ".planning/phases/10-ai-translation-replies/10-02-PLAN.md"
  - ".planning/phases/10-ai-translation-replies/10-02-SUMMARY.md"
  - ".planning/phases/10-ai-translation-replies/10-03-PLAN.md"
  - ".planning/phases/10-ai-translation-replies/10-03-SUMMARY.md"
  - ".planning/phases/10-ai-translation-replies/10-04-PLAN.md"
  - ".planning/phases/10-ai-translation-replies/10-04-SUMMARY.md"
  - ".planning/phases/10-ai-translation-replies/10-05-PLAN.md"
  - ".planning/phases/10-ai-translation-replies/10-05-SUMMARY.md"
  - ".planning/phases/10-ai-translation-replies/10-06-PLAN.md"
  - ".planning/phases/10-ai-translation-replies/10-06-SUMMARY.md"
  - ".planning/phases/10-ai-translation-replies/10-07-PLAN.md"
  - ".planning/phases/10-ai-translation-replies/10-07-SUMMARY.md"
  - ".planning/phases/10-ai-translation-replies/10-08-PLAN.md"
  - ".planning/phases/10-ai-translation-replies/10-08-SUMMARY.md"
  - ".planning/phases/10-ai-translation-replies/10-09-PLAN.md"
  - ".planning/phases/10-ai-translation-replies/10-09-SUMMARY.md"
  - ".planning/phases/10-ai-translation-replies/10-10-PLAN.md"
  - ".planning/phases/10-ai-translation-replies/10-10-SUMMARY.md"
  - ".planning/phases/10-ai-translation-replies/10-11-PLAN.md"
  - ".planning/phases/10-ai-translation-replies/10-11-SUMMARY.md"
  - "CHANGELOG.md"
  - "apps/api/package.json"
  - "apps/api/src/account/account.controller.ts"
  - "apps/api/src/ai/ai-assist.controller.ts"
  - "apps/api/src/ai/ai-assist.service.ts"
  - "apps/api/src/ai/ai-provider.service.ts"
  - "apps/api/src/ai/ai-settings.controller.ts"
  - "apps/api/src/ai/ai.module.ts"
  - "apps/api/src/ai/assist-prompts.ts"
  - "apps/api/src/ai/prompts.ts"
  - "apps/api/src/ai/provider-client.ts"
  - "apps/api/src/ai/queue.service.ts"
  - "apps/api/src/ai/secrets.ts"
  - "apps/api/src/ai/translation.service.ts"
  - "apps/api/src/ai/viewer-locale.ts"
  - "apps/api/src/auth/auth.ts"
  - "apps/api/src/auth/me.controller.ts"
  - "apps/api/src/common/outbound-http.ts"
  - "apps/api/src/email/render.ts"
  - "apps/api/src/email/worker.ts"
  - "apps/api/src/env.ts"
  - "apps/api/src/faq/portal-faq.controller.ts"
  - "apps/api/src/feedback/admin-posts.controller.ts"
  - "apps/api/src/feedback/comments.service.ts"
  - "apps/api/src/feedback/feedback.module.ts"
  - "apps/api/src/feedback/moderation.service.ts"
  - "apps/api/src/feedback/portal-posts.controller.ts"
  - "apps/api/src/feedback/posts.service.ts"
  - "apps/api/src/feedback/search.ts"
  - "apps/api/src/i18n/messages.ts"
  - "apps/api/src/products/products.controller.ts"
  - "apps/api/src/push/push.service.ts"
  - "apps/api/test/account.test.ts"
  - "apps/api/test/ai-assist.test.ts"
  - "apps/api/test/ai-entry-translate.test.ts"
  - "apps/api/test/ai-provider-client.test.ts"
  - "apps/api/test/ai-read-path.test.ts"
  - "apps/api/test/ai-secrets.test.ts"
  - "apps/api/test/ai-settings.test.ts"
  - "apps/api/test/ai-translate-posts.test.ts"
  - "apps/api/test/ai-translate-queue.test.ts"
  - "apps/api/test/ai-translation-budget.test.ts"
  - "apps/api/test/ai-translation.test.ts"
  - "apps/api/test/automation-routes.test.ts"
  - "apps/api/test/cross-tenant.test.ts"
  - "apps/api/test/email-render.test.ts"
  - "apps/api/test/email.test.ts"
  - "apps/api/test/env.test.ts"
  - "apps/api/test/messages.test.ts"
  - "apps/api/test/multilingual-search.test.ts"
  - "apps/api/test/outbound-http.test.ts"
  - "apps/api/test/portal-faq.test.ts"
  - "apps/api/test/products.test.ts"
  - "apps/api/test/push.test.ts"
  - "apps/api/test/support/fake-ai-provider.ts"
  - "apps/api/test/support/test-app.ts"
  - "apps/web/app/[ws]/[product]/p/[ref]/page.tsx"
  - "apps/web/app/dashboard/[ws]/[product]/board/[number]/post-detail-view.tsx"
  - "apps/web/app/dashboard/[ws]/[product]/settings/page.tsx"
  - "apps/web/app/dashboard/[ws]/[product]/settings/product-ai-form.tsx"
  - "apps/web/app/dashboard/[ws]/settings/ai/page.tsx"
  - "apps/web/app/dashboard/[ws]/settings/api-keys/page.tsx"
  - "apps/web/app/dashboard/[ws]/settings/page.tsx"
  - "apps/web/app/dashboard/[ws]/settings/webhooks/page.tsx"
  - "apps/web/app/layout.tsx"
  - "apps/web/components/ai/ai-provider-form.tsx"
  - "apps/web/components/ai/translate-with-ai.tsx"
  - "apps/web/components/board/post-row.tsx"
  - "apps/web/components/changelog/changelog-editor.tsx"
  - "apps/web/components/dashboard/board-table.tsx"
  - "apps/web/components/entry-locale-tabs.tsx"
  - "apps/web/components/faq/faq-portal.tsx"
  - "apps/web/components/faq/faq-question-dialog.tsx"
  - "apps/web/components/page-header.tsx"
  - "apps/web/components/plain-text.tsx"
  - "apps/web/components/post/comment-composer.tsx"
  - "apps/web/components/post/comment-item.tsx"
  - "apps/web/components/post/post-timeline.tsx"
  - "apps/web/components/post/translation.tsx"
  - "apps/web/components/roadmap/roadmap-item-modal.tsx"
  - "apps/web/lib/api-server.ts"
  - "apps/web/lib/i18n/context.tsx"
  - "apps/web/lib/i18n/index.ts"
  - "apps/web/lib/i18n/locales/ar.json"
  - "apps/web/lib/i18n/locales/de.json"
  - "apps/web/lib/i18n/locales/en.json"
  - "apps/web/lib/i18n/locales/es.json"
  - "apps/web/lib/i18n/locales/fil.json"
  - "apps/web/lib/i18n/locales/fr.json"
  - "apps/web/lib/i18n/locales/hi.json"
  - "apps/web/lib/i18n/locales/id.json"
  - "apps/web/lib/i18n/locales/ja.json"
  - "apps/web/lib/i18n/locales/ko.json"
  - "apps/web/lib/i18n/locales/pt.json"
  - "apps/web/lib/i18n/locales/ru.json"
  - "apps/web/lib/i18n/locales/zh.json"
  - "apps/web/lib/i18n/server.ts"
  - "apps/web/test/ai-assist-ui.test.tsx"
  - "apps/web/test/ai-settings.test.tsx"
  - "apps/web/test/changelog-admin.test.tsx"
  - "apps/web/test/faq-portal.test.tsx"
  - "apps/web/test/locale-sync.test.ts"
  - "apps/web/test/product-ai-form.test.tsx"
  - "apps/web/test/translation-display.test.tsx"
  - "bun.lock"
  - "packages/db/migrations/0028_flawless_black_tom.sql"
  - "packages/db/migrations/meta/_journal.json"
  - "packages/db/src/index.ts"
  - "packages/db/src/schema/ai.ts"
  - "packages/db/src/schema/auth.ts"
  - "packages/db/src/schema/feedback.ts"
  - "packages/db/src/schema/tenancy.ts"
  - "packages/types/src/account.ts"
  - "packages/types/src/ai.ts"
  - "packages/types/src/faq.ts"
  - "packages/types/src/feedback.ts"
  - "packages/types/src/index.ts"
  - "packages/types/src/tenancy.ts"
covered_digest: "v4:sha256:11d0838650f854ac16dfa231bf4cfc8fcc047a9fd5a00fcb2f2113d84cf60537"
behavior_unverified: 0
overrides_applied: 0
gaps:
  - truth: "Admins see a notice when content was written in a language outside the product's enabled locales (AIT-07, D-11, ROADMAP SC3)."
    status: partial
    reason: >-
      The notice only fires for the 13 platform locales. The translation prompt tells the model to answer "und"
      for any language outside SUPPORTED_LOCALES, and translation.service.ts stores every such answer as
      sourceLocale = null. SourceLocaleNotice returns null when sourceLocale is null. So a comment or post in
      Italian, Turkish, Vietnamese, Polish, etc. (by definition outside every product's enabled locales) shows
      no admin notice, and readers see "Translated automatically" instead of "Translated from {language}".
      D-05 says the source is "any language", and 10-RESEARCH.md planned "one of the 13 codes or BCP-47
      otherwise". The WR-01 review fix (cbd5d9a) collapsed unsupported languages to null and removed that case.
      ai-translate-posts.test.ts:141 now asserts the null behaviour, so the suite stays green.
    artifacts:
      - path: "apps/api/src/ai/prompts.ts"
        issue: "Line 47 asks for one of the 13 codes or \"und\", so an unsupported language is never named."
      - path: "apps/api/src/ai/translation.service.ts"
        issue: "Lines 211-215 store any code outside SUPPORTED_LOCALES as null, so the language is lost."
      - path: "apps/web/components/post/translation.tsx"
        issue: "Line 122: SourceLocaleNotice returns null when sourceLocale is null."
    missing:
      - "Ask the model for a BCP-47 base code for any language, using \"und\" only when it truly cannot tell."
      - "Store a well-formed code (for example /^[a-z]{2,3}$/) even when it is outside SUPPORTED_LOCALES. Keep excluding the source only from the 13 targets when it is one of them."
      - "Add an API test: an Italian comment is stored with sourceLocale \"it\", all 13 translations are stored, and the admin post view carries it so the notice renders."
      - "Add a web test: SourceLocaleNotice(\"it\", [\"en\"]) renders the notice."
human_verification:
  - test: "Settings → AI with a real OpenAI-compatible provider (OpenAI, OpenRouter or a local Ollama with AI_ALLOW_PRIVATE_PROVIDER_URLS=true): enter base URL, model and key, then Save, Test connection and reload."
    expected: "Test connection succeeds and shows the last-tested time. After reload the key field is empty, only the mask (…abcd) shows, and the network tab contains no key."
    why_human: "Tests use a fake provider. A live provider's JSON-mode behaviour, auth and latency cannot be checked with grep."
  - test: "With a live provider, post a German comment and a Hindi post on the portal. Wait for the worker, then read the post as an English visitor and as an Arabic visitor (switch ?lang or the language menu)."
    expected: "Each reader sees the text in their own language with 'Translated from German/Hindi · Show original'. The toggle restores the original. Before the job finishes, the original shows."
    why_human: "Translation quality, meaning-not-literal wording and the browser toggle interaction need a real model and a browser."
  - test: "Edit a translated post title in the browser, then reload as a reader in another language."
    expected: "The original (edited) text shows right away, with no stale translation. The new translation appears after the job runs."
    why_human: "End-to-end timing with a live worker. The unit tests cover the SQL guard, not the live UX."
  - test: "On a product with enabled locales [en, ar], post a comment in Japanese and view it as an admin in the dashboard and on the portal."
    expected: "The admin sees 'Written in Japanese, which is not one of this product's enabled languages.' A non-admin sees no notice."
    why_human: "Visual placement and copy of the notice in both surfaces."
  - test: "As an admin, open a Hindi comment and click Write with AI. Type notes in Arabic and generate."
    expected: "A polished Hindi reply fills the composer. Nothing is posted until Submit is clicked. Cancel leaves the composer as it was."
    why_human: "Live model output language and composer UX."
  - test: "In the changelog, FAQ and roadmap editors (product enabled [en, ar, fr], fr already filled), click Translate with AI."
    expected: "Only empty tabs are preselected. Selecting fr asks for confirmation before overwriting. Drafts appear in the chosen tabs only. Nothing is saved until Save. On a published changelog entry, auto-save does not fire after the AI draft."
    why_human: "Dialog flow, the confirm step and editor state need browser clicks."
  - test: "Set your account language to German in account settings. Trigger a comment digest email (Mailpit) and a push notification on a post with a current German translation."
    expected: "The email chrome and push text are German. The post title and comment body use the German translation."
    why_human: "Real email and push rendering on a device and inbox."
  - test: "Sign in on a fresh browser with no userhq_locale cookie for a user whose stored language is French."
    expected: "The UI switches to French and the cookie is set."
    why_human: "Cross-device cookie behaviour in a real browser."
  - test: "Search the portal board in Japanese, Arabic and German for a post written in English that has translations, and search the portal FAQ in a translated language."
    expected: "Each query finds the post or FAQ question."
    why_human: "Search UX in the browser. The API tests cover the SQL."
---

# Phase 10: AI Translation & Replies Verification Report

**Phase Goal:** As a workspace admin, I want to plug in my own OpenAI-compatible model so that everyone — customers and my team — reads feedback in their own language, and I can reply to anyone in theirs.
**Verified:** 2026-11-30T16:30:00Z
**Status:** human_needed (the AIT-07 gap was closed after this report; see Gap Closure)
**Re-verification:** No. This is the initial verification.

## Test runs (this verifier, same checkout)

| Command | Result |
|---|---|
| `bun run build:packages` | OK |
| `bun run --filter '@userhq/api' test` | 80 files, **1009 passed**, exit 0 |
| `bun run --filter '@userhq/web' test` | 47 files, **402 passed**, exit 0 |
| Skipped/only/todo scan over every AI-linked test file | none found |

## Goal Achievement

### Observable Truths (ROADMAP success criteria)

| # | Truth | Status | Evidence |
|---|---|---|---|
| 1 | An owner/admin saves base URL, key and model per workspace and tests the connection. The key is masked, encrypted with an ENV master key, and in no response or log. | ✓ VERIFIED | `ai-settings.controller.ts:29-66` (TenantGuard owner/admin, no @RequireScopes, so session-only). `ai-provider.service.ts:49` returns only `…last4`. Line 64 encrypts with AAD = workspaceId. Line 79 rejects an origin change without a new key (CR-01). `secrets.ts` uses AES-256-GCM with fixed error text. `env.ts:48,74-81` requires a 32-byte base64 key. `AiProviderSettingsSchema` (`types/ai.ts:10-17`) has no key field. Tests: `ai-settings.test.ts:73,100,190,217` (scans every response and log line for the plaintext and the ciphertext), `ai-secrets.test.ts`, cross-tenant `cross-tenant.test.ts:355-373`. |
| 2 | Each product has independent AI translation / AI replies switches, on by default. | ✓ VERIFIED | Migration `0028:...:37-39` adds `ai_translation_enabled`/`ai_replies_enabled DEFAULT true`. `products.controller.ts` PATCH `{ai}`. `product-ai-form.tsx:30-32`. The page passes `providerConfigured`. Tests: `products.test.ts`, `product-ai-form.test.tsx`. |
| 3 | Posts and comments are queued on create/edit, translated into all 13 locales and shown per viewer locale with "Translated from X · Show original". Admins get a notice for a non-enabled source language. | ✗ PARTIAL | Queue, 13 targets, display and toggle are all VERIFIED (see AIT-03/04/06). The admin notice fails for any language outside the 13 platform locales; see Gaps. |
| 4 | Provider errors, 429s and outages never block posting. Jobs retry with backoff under a per-workspace throttle. A 12h sweep re-queues missing or stale translations and backfills. | ✓ VERIFIED | `queue.service.ts:29-36` sets retryLimit 8, backoff and max 3600. Line 92 sets `groupConcurrency: 2` per workspace. Lines 162-186 handle the 429 workspace pause and the Retry-After re-send. Line 150 never throws from `enqueue`. Lines 20, 97-101, 197-237: cron `0 */12 * * *` and `sweep()` over `translated_hash IS DISTINCT FROM content_hash`, which also matches null for pre-feature rows. Tests: `ai-translate-queue.test.ts:161,176,202,224,282` and `ai-translate-posts.test.ts:242`. |
| 5 | "Write with AI" turns admin notes into a reply in the recipient's language and fills the composer. It never auto-posts. | ✓ VERIFIED | `ai-assist.service.ts:88-128` returns `{body, locale}` only and has no insert. The target is the parent comment's locale, then the post's (line 108). `comment-composer.tsx:175-186` calls `setBody(result.body)` only. Shown only when `viewer.aiReplies` (`posts.service.ts:806` `adminAiView`). Tests: `ai-assist.test.ts:115,132,250` (comment count unchanged) and `ai-assist-ui.test.tsx:32,38`. |
| 6 | "Translate with AI" fills admin-selected locale tabs as drafts and never touches internal roadmap fields. | ✓ VERIFIED | `translate-with-ai.tsx:32-45` preselects only empty tabs and confirms before overwriting. Lines 51-71 use an explicit key pick. Lines 127-137 send one request per selected locale and call `onDraft` only. Strict roadmap schema at `types/ai.ts:95-105`. The server checks the target is enabled (`ai-assist.service.ts:136`). Changelog auto-save pauses while a draft is pending (`changelog-editor.tsx` `shouldAutoSave`). Tests: `ai-entry-translate.test.ts:169` (internal canary never in any provider request; extra keys return 400), `ai-assist-ui.test.tsx:58-109`, `changelog-admin.test.tsx`. |
| 7 | Users set a stored language. Emails and push arrive in that language with translated content. | ✓ VERIFIED | `user.locale` column. `me.controller.ts` fills it once from cookie or Accept-Language. `account.controller.ts` PATCH. Web `context.tsx` `persistLocale`/`storedLocaleOnMount`. `email/worker.ts:154,171-172` uses the recipient locale and current-only CASE selects. `push.service.ts:288,312` uses `localesFor`/`titleFor` → `pickCurrentTranslation`. Tests: `account.test.ts:623-694`, `email.test.ts:1383`, `push.test.ts:1608`, `locale-sync.test.ts`, `messages.test.ts:47-59`. |
| 8 | Search matches original text and translations. Tenant-isolation, key-secrecy, public-privacy and queue retry/staleness tests pass. | ✓ VERIFIED | `posts.search` generated column with english, simple and `jsonb_to_tsvector(translations)` (migration line 32, `posts_search_gin` recreated). `search.ts:32-44` adds a CJK ILIKE fallback. FAQ `searchText` at `portal-faq.controller.ts:88` + `faq-portal.tsx` `matchesFaqQuery`. Tests: `multilingual-search.test.ts:110-140`, `portal-faq.test.ts:139-180`, cross-tenant inventory, `ai-read-path.test.ts:98,118,137` (no `"translations"` key in any response), and the queue tests. All pass. |

**Score:** 7/8 success criteria verified (0 present, behavior-unverified).

### User-specified checks

| Check | Result | Evidence |
|---|---|---|
| Translations target all 13 locales regardless of product enabled locales | ✓ VERIFIED | `translation.service.ts:202` `all = [...SUPPORTED_LOCALES]`; product `locales` is never read. Line 218 excludes only the detected source. Tests `ai-translate-posts.test.ts:107,129` cover 12 stored plus the source, and 13 when the source is unknown. |
| Stale translations never shown | ✓ VERIFIED | Every read is gated on `translated_hash = content_hash`: `posts.service.ts:794` (posts), `:852` (comments), `email/worker.ts:171-172`, `push.service.ts` via `pickCurrentTranslation`. Writes are guarded by `WHERE content_hash = <read hash>` (`translation.service.ts:105,136`). `content_hash` is a generated column, so an edit makes the row stale at once. Tests: `ai-read-path.test.ts:110`, `ai-translation.test.ts:171`, `ai-translate-posts.test.ts:263`, `email.test.ts:1383`, `push.test.ts:1608`. Search can still match stale translated wording (IN-01, info), but stale text is never displayed. |
| 12h sweep and backfill exist | ✓ VERIFIED | `queue.service.ts:20,97-101,197-237`. The schedule row is asserted in `ai-translate-queue.test.ts:161`. Backfill of rows with null `translated_hash` is asserted at `:282`. |
| Key never returned to the browser | ✓ VERIFIED | The response schema has no key field. The mask is built from `apiKeyLast4`. The web form uses a password input with no value (`ai-settings.test.tsx`). API keys cannot reach these routes (`automation-routes.test.ts`). The job payload holds `{kind,id}` only (`queue.service.ts:40-45`). |
| A product switch that is off enqueues nothing | ✓ VERIFIED | `queue.service.ts:129` `lookup` returns null unless the provider exists and `aiTranslationEnabled`. `enqueue` sends only then (line 149). `handle` re-checks (line 158). The sweep filters on the switch (lines 210, 219). Test `ai-translate-queue.test.ts:265`. |
| Emails and push use the recipient's stored locale | ✓ VERIFIED | See SC7. |
| Multilingual search for posts and FAQ | ✓ VERIFIED | See SC8. |
| Write with AI only fills the composer | ✓ VERIFIED | See SC5. The API has no write path. The client calls only `setBody`. |
| Translate with AI only fills drafts, only for selected locales | ✓ VERIFIED | See SC6. |
| Roadmap sends public fields only | ✓ VERIFIED | Strict server schema, an explicit client pick, and the canary test. |
| Phases 7/8/9 untouched | ✓ VERIFIED | `git diff 19e7f7e..HEAD --stat -- .planning/phases/07* 08* 09*` is empty. `workspace-feedback.service.ts` (phase 8) is unchanged, as 10-06-PLAN.md requires. The only touches to shared settings pages are the one-line AI tab entries in `settings/page.tsx`, `settings/webhooks/page.tsx` and `settings/api-keys/page.tsx`, which 10-08-PLAN.md lists explicitly (lines 11-13, 137). |

### Required Artifacts

| Artifact | Status | Details |
|---|---|---|
| `apps/api/src/ai/secrets.ts` | ✓ VERIFIED | AES-256-GCM v1 envelope, AAD = workspaceId |
| `packages/db/src/schema/ai.ts` + migration `0028_flawless_black_tom.sql` | ✓ VERIFIED | Provider table, hashes, translations, switches, `user.locale`, multilingual search plus GIN |
| `apps/api/src/i18n/messages.ts` | ✓ VERIFIED | 13-locale catalog, `pickCurrentTranslation`; used by email/render and push |
| `apps/api/src/ai/queue.service.ts` | ✓ VERIFIED | pg-boss 12.38.2, stately queue, group concurrency, sweep cron |
| `apps/api/src/ai/translation.service.ts` | ✓ VERIFIED (see gap on source detection) | Token-budget planning, missing-locale retry, edit-race guard |
| `apps/api/src/ai/provider-client.ts` | ✓ VERIFIED | Goes through `OutboundHttp` (SSRF-pinned), 429 Retry-After, JSON-mode fallback |
| `apps/api/src/ai/viewer-locale.ts` | ✓ VERIFIED | ?lang → cookie → stored → Accept-Language; not filtered by enabledLocales |
| `apps/api/src/ai/ai-settings.controller.ts`, `ai-provider.service.ts` | ✓ VERIFIED | Wired in `ai.module.ts` |
| `apps/api/src/ai/ai-assist.controller.ts`, `ai-assist.service.ts`, `assist-prompts.ts` | ✓ VERIFIED | Throttled 20/min per user, gated on switches |
| `apps/api/src/feedback/search.ts` | ✓ VERIFIED | Used by `posts.service.ts` listBoard and `moderation.service.ts` listAdminPosts |
| `apps/web/app/dashboard/[ws]/settings/ai/page.tsx`, `components/ai/ai-provider-form.tsx` | ✓ VERIFIED | Reachable from TabNav on all settings pages |
| `apps/web/app/dashboard/[ws]/[product]/settings/product-ai-form.tsx` | ✓ VERIFIED | Rendered by the product settings page |
| `apps/web/components/post/translation.tsx` | ✓ VERIFIED | Used in the portal post page, dashboard post detail, comment-item, post-row and board-table |
| `apps/web/components/ai/translate-with-ai.tsx` | ✓ VERIFIED | Used in the changelog editor, FAQ dialog and roadmap modal |
| `CHANGELOG.md` Unreleased | ✓ VERIFIED | Added/Changed entries present |

### Key Link Verification

| From | To | Via | Status |
|---|---|---|---|
| `comments.service.ts` create (`:265`) / update (`:347`) | `AiQueueService.enqueue` | after the transaction resolves | ✓ WIRED |
| `posts.service.ts` create (`:221`) / update (`:361`) | `AiQueueService.enqueue` | after the transaction resolves | ✓ WIRED |
| Admin replies (`workspace-feedback.service.ts:592`, `admin-posts.controller.ts:108`) | `CommentsService.createComment` | the same path, so they are enqueued too | ✓ WIRED |
| `queue.service.ts` worker | `translation.service.ts` | `handle()` dispatches by kind | ✓ WIRED |
| `portal-posts.controller.ts` / `admin-posts.controller.ts` | `resolveViewerLocale(req)` | passed to listBoard/getPostPage/listAdminPosts/getAdminPost | ✓ WIRED |
| web `api-server.ts` | API | forwards cookie and accept-language, adds `?lang=` | ✓ WIRED |
| `comment-composer.tsx` | `POST …/ai/reply` | `aiReplyPath` → `setBody` | ✓ WIRED |
| `translate-with-ai.tsx` | `POST …/ai/translate-entry` | one call per selected locale → `onDraft` | ✓ WIRED |
| `email/worker.ts`, `push.service.ts` | `messages.ts` | `msg(locale, …)` + current-translation select | ✓ WIRED |

### Data-Flow Trace (Level 4)

| Artifact | Data | Source | Real data | Status |
|---|---|---|---|---|
| `translation.tsx` TranslatedValue (portal/dashboard) | `post.translation`, `comment.translation` | `posts.service.ts:794` / `:852` CASE over `translations -> locale` | yes, DB jsonb written by the worker | ✓ FLOWING |
| `SourceLocaleNotice` | `sourceLocale`, `viewer.enabledLocales` | `posts.sourceLocale` / `adminAiView` products.locales | yes, but null for unsupported languages (gap) | ⚠️ PARTIAL |
| `faq-portal.tsx` filter | `searchText` | `portal-faq.controller.ts:88` from the question, answer and all translations | yes | ✓ FLOWING |
| `ai-provider-form.tsx` | `apiKeyMask` | `ai-provider.service.ts:49` | yes | ✓ FLOWING |

### Requirements Coverage

| Req | Plans | Status | Evidence |
|---|---|---|---|
| AIT-01 | 01, 05, 08 | ✓ SATISFIED | SC1 evidence; SSRF tests `ai-settings.test.ts:166`, `ai-provider-client.test.ts:91` |
| AIT-02 | 01, 08 | ✓ SATISFIED | SC2 evidence |
| AIT-03 | 03, 07 | ✓ SATISFIED | Durable pg-boss queue; per-workspace group concurrency; 429/Retry-After + workspace pause; backoff; enqueue never throws (`ai-translate-posts.test.ts:242`) |
| AIT-04 | 03, 07 | ✓ SATISFIED | All 13 targets (`translation.service.ts:202`); "by meaning" prompt (`prompts.ts:45`). Source detection names only the 13 locales (see the AIT-07 gap); translation still happens for any language. |
| AIT-05 | 07 | ✓ SATISFIED | 12h cron + sweep + backfill; tests at `ai-translate-queue.test.ts:161,282` |
| AIT-06 | 10 | ✓ SATISFIED | Viewer-locale translation with the toggle; the original shows until a current translation exists |
| AIT-07 | 10 | ✗ PARTIAL | The notice works for the 13 platform locales but never fires for content in any other language (sourceLocale is stored null). See Gaps. |
| AIT-08 | 09, 11 | ✓ SATISFIED | SC5 evidence |
| AIT-09 | 09, 11 | ✓ SATISFIED | SC6 evidence |
| AIT-10 | 02, 04 | ✓ SATISFIED | SC7 evidence |
| AIT-11 | 06 | ✓ SATISFIED | SC8 evidence |
| AIT-12 | all | ✓ SATISFIED | Cross-tenant inventory covers all 6 AI routes. Key-secrecy, privacy (`"translations"` never in a body; canary), and retry/staleness suites all pass. |

**Requirement score:** 11/12. No orphaned requirements: every one of AIT-01 to AIT-12 is claimed by a plan.

### Locked Decisions (D-01 … D-20)

| D | Status | Evidence |
|---|---|---|
| D-01 one provider per workspace, Settings → AI, Test connection | ✓ VERIFIED | `workspace_ai_providers` PK workspace_id; `settings/ai/page.tsx`; `POST …/ai/test` |
| D-02 AES-256-GCM, ENV master key, mask only, no logs | ✓ VERIFIED | `secrets.ts`, `env.ts:48-81`, `ai-settings.test.ts:217` |
| D-03 two product switches, default on | ✓ VERIFIED | Migration lines 37-39 |
| D-04 scope: post title/description, all comments including admin replies | ✓ VERIFIED | Hash over title+description; every comment goes through `createComment` |
| D-05 targets = all 13, source any language | ✓ VERIFIED for targets / PARTIAL for source naming | Targets verified. A source outside the 13 is translated but recorded as unknown (gap) |
| D-06 by meaning; preserve markdown/links/mentions/code | ✓ VERIFIED | `prompts.ts:45`; entry text-node rebuild test `ai-entry-translate.test.ts:118,238` |
| D-07 pg-boss, enqueue on create and edit | ✓ VERIFIED | `apps/api/package.json` pg-boss 12.38.2; enqueue sites above |
| D-08 per-workspace throttle, 429/Retry-After, backoff, never blocks | ✓ VERIFIED | `queue.service.ts:92,162-186`; tests |
| D-09 staleness by source hash | ✓ VERIFIED | Generated `content_hash`; read and write guards |
| D-10 12h sweep + backfill | ✓ VERIFIED | `queue.service.ts:20,197-237` |
| D-11 "Translated from X · Show original" + admin notice | ✗ PARTIAL | Toggle verified; the notice is missing for unsupported source languages, where the label falls back to "Translated automatically" |
| D-12 switch off / no provider → nothing enqueued | ✓ VERIFIED | `queue.service.ts:129,158`; test `:265` |
| D-13 Write with AI in dashboard and portal, item's language, context | ✓ VERIFIED | Both composers via `post-timeline.tsx:259,278`; context in `assist-prompts.ts` |
| D-14 fills composer, never auto-posts | ✓ VERIFIED | `ai-assist.test.ts:250` |
| D-15 Translate with AI, selected locales, drafts, no overwrite without choice, public roadmap only | ✓ VERIFIED | `translate-with-ai.tsx`; `shouldAutoSave`; canary test |
| D-16 stored user language synced with cookie | ✓ VERIFIED | `me.controller.ts`, `context.tsx`, `locale-sync.test.ts` |
| D-17 emails and push in the stored language with translations | ✓ VERIFIED | worker + push evidence |
| D-18 search original + translations | ✓ VERIFIED | `search.ts`, migration line 32, FAQ `searchText` |
| D-19 model routing (process) | N/A (process, not code) | The decision gate flags it as not found in artifacts; no code impact |
| D-20 phases 7/8/9 untouched | ✓ VERIFIED | Empty diff on their planning dirs; phase-8 service untouched; only the planned tab links |

### Decision Coverage

### Decision Coverage (warning)

1 decision(s) not found in shipped artifacts:

- **D-19** (Process): Planning, research and verification run on Opus; execution runs on Sonnet (`.planning/config.json` `models`).

This is a soft warning - verification status is unchanged.

`decision_coverage: {honored: 19, total: 20, not_honored: [D-19]}`

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|---|---|---|---|
| Full API suite (AI, queue, sweep, read path, search, email, push, cross-tenant) | `bun run --filter '@userhq/api' test` | 1009/1009 passed | ✓ PASS |
| Full web suite (translation display, AI UI, settings, locale sync, FAQ) | `bun run --filter '@userhq/web' test` | 402/402 passed | ✓ PASS |
| Unsupported source language stored as null | read `ai-translate-posts.test.ts:157-162` (asserts `sourceLocale` null for "tlh") and `translation.service.ts:213-214` | confirmed by the passing suite | ✓ PASS (confirms the gap) |

### Probe Execution

Step 7c: SKIPPED. The phase declares no `scripts/*/tests/probe-*.sh` probes.

### Test Quality Audit

| Test File | Linked Req | Skipped | Circular | Assertion Level | Verdict |
|---|---|---|---|---|---|
| ai-settings.test.ts | AIT-01, AIT-12 | 0 | no | Behavioral (response and log haystack scan) | OK |
| ai-translation.test.ts / ai-translate-posts.test.ts | AIT-03, AIT-04 | 0 | no | Value + behavioral (edit race) | OK |
| ai-translate-queue.test.ts | AIT-03, AIT-05, D-12 | 0 | no | Behavioral (pgboss tables, sweep order) | OK |
| ai-read-path.test.ts | AIT-06, AIT-07 | 0 | no | Value (payload minimality, stale) | OK. It does not cover an unsupported source language. |
| ai-assist.test.ts / ai-entry-translate.test.ts | AIT-08, AIT-09 | 0 | no | Behavioral (comment count, canary) | OK |
| multilingual-search.test.ts / portal-faq.test.ts | AIT-11 | 0 | no | Value | OK |
| email.test.ts / push.test.ts / account.test.ts | AIT-10 | 0 | no | Value | OK |

Disabled tests on requirements: 0. Circular patterns: 0. Insufficient assertions: 0.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|---|---|---|---|---|
| (all changed source files) | — | TBD/FIXME/XXX/TODO | none found | — |
| `packages/db/migrations/0028_flawless_black_tom.sql` | 32 | Search indexes all stored translations, including stale ones (review IN-01, not fixed) | ℹ️ Info | An edited post can still be found by its old translated wording until re-translated. Nothing stale is displayed. |
| `apps/api/src/ai/translation.service.ts` / `queue.service.ts` | 77-139 / 106-130 | Job path ignores product/parent-post soft deletion (review IN-02, not fixed) | ℹ️ Info | Queued jobs for a deleted product can spend tokens. No data exposure. |
| `apps/api/src/common/outbound-http.ts` | ~182 | With `AI_ALLOW_PRIVATE_PROVIDER_URLS=true`, plain http is allowed to public hosts too (review IN-03, not fixed) | ⚠️ Warning | Opt-in self-host flag. The key could travel in cleartext to a public http host. |
| `apps/api/src/ai/queue.service.ts` | 55 | In-memory per-workspace 429 pause (`ponytail:` marked) | ℹ️ Info | With several API instances, each learns its own 429. Documented ceiling. |

### Human Verification Required

These items are listed for UAT after the gap is closed. Status is `gaps_found` because of the AIT-07 gap; the items are still recorded in frontmatter `human_verification`.

1. **Live provider settings.** Save, Test connection and reload with a real OpenAI-compatible endpoint. The key is never shown, only the mask.
2. **Live translation display.** German comment and Hindi post read as English and Arabic visitors. "Translated from X · Show original" toggles. The original shows before the job finishes.
3. **Edit staleness in the browser.** An edited post shows the original until re-translated.
4. **Admin notice placement.** A Japanese comment on an [en, ar] product shows the notice to admins only, on the dashboard and the portal.
5. **Write with AI.** Arabic notes on a Hindi comment give a Hindi draft in the composer, with no auto-post.
6. **Translate with AI.** Changelog, FAQ and roadmap: preselection, the overwrite confirm, drafts only, and no auto-save on a published changelog entry.
7. **Localized email and push.** German account: Mailpit digest and device push are in German with translated title and body.
8. **Stored language on a new device.** No cookie plus a stored French language gives a French UI.
9. **Multilingual search UX.** Board and FAQ queries in ja/ar/de find translated content.

### Gaps Summary

There is one gap, and it has a single root cause. The source-language detection only ever names the 13 platform locales. Review fix WR-01 (`cbd5d9a`) made the prompt say "und" for everything else and made the service store null. That fixed a real self-translation bug, but it also removed the "any language" source case that D-05 and 10-RESEARCH.md planned for. As a result, content in Italian, Turkish, Polish, Vietnamese and other languages outside the 13:

- is still translated into all 13 locales (AIT-04 holds), but
- shows admins no "written in a language this product has not enabled" notice (AIT-07 / D-11 / SC3 fail for this case), and
- shows readers "Translated automatically" instead of "Translated from {language}".

The fix is small and contained to `prompts.ts`, `translation.service.ts` (store a validated BCP-47 base code even when it is unsupported), and one API test plus one web test. Every other requirement, decision and user-specified check is backed by code and passing tests. The API (1009) and web (402) suites both pass in this checkout. Phases 7, 8 and 9 are untouched beyond the planned settings-tab links.

---

_Verified: 2026-11-30T16:30:00Z_
_Verifier: Claude (gsd-verifier)_

## Gap Closure (orchestrator, 2026-11-30)

| Gap | Fix | Evidence |
|---|---|---|
| AIT-07: no notice or language name for languages outside the 13 locales | Commit `0915339`. The prompt asks for any BCP-47 base code. `normalizeSourceLocale` keeps any well-formed code and sets `und`, `mul`, `mis`, `zxx` and garbage to null. Targets are still all 13; the source is excluded only when it is one of them. `languageName` falls back to `Intl.DisplayNames`. | `apps/api/test/ai-translate-posts.test.ts`: an Italian post and comment store `sourceLocale` "it" with 13 translations, and the admin view carries it. `apps/web/test/translation-display.test.tsx`: `SourceLocaleNotice("it", ["en"])` renders, and the toggle reads "Translated from Italian". |

Re-run after the closure: the API suite passed 80 files and 1011 tests, and the web suite passed 47 files and 404 tests. Typecheck (types, db, api, web) and root lint are clean.

Security hardening from 10-SECURITY.md (UF-01 edit throttles, UF-05 GCM tag length) landed in `c077489`.

Remaining: the human UAT items listed under `human_verification` above. They need a live provider and real browser, email and push checks.
