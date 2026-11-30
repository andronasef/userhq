---
phase: 10-ai-translation-replies
plan: "10"
subsystem: api-web
tags: [i18n, translation, nestjs, drizzle, react, privacy]
requires:
  - phase: 10-03
    provides: resolveViewerLocale, comment translation CASE and PublicComment.sourceLocale/translation
  - phase: 10-04
    provides: user.locale, locale cookie sync, I18nProvider storedLocale
  - phase: 10-05
    provides: AiProviderService.getSettings(...).configured
  - phase: 10-07
    provides: post translations, source_locale, translated_hash
  - phase: 10-09
    provides: AI assist APIs (aiReplies gating feeds plan 11)
provides:
  - PostTranslationViewSchema; sourceLocale and translation on PublicPostRow, PublicPostDetail and AdminPostRow
  - PostViewer.aiReplies and PostViewer.enabledLocales (admin only)
  - currentPostTranslation, toPostTranslation, adminAiView in posts.service.ts
  - resolveViewerLocale reads the signed-in user's stored language (after cookie, before Accept-Language)
  - TranslationScope, TranslatedValue, TranslationToggle, SourceLocaleNotice, languageName
affects: [10-11]
status: complete
commits: 3
plan_head_before: c38f72acace38e3ccd395d1c1a7ee2dcadc26eda
plan_head_after: 8bef2539f8438ab1dc1318790aa7f3b9e45b379e
actuals:
  tokens: 9500
  tasks: 3
  commits: 3
tech-stack:
  added: []
  patterns:
    - "Post reads select one translations entry through a SQL CASE (current hash, source differs); the whole column is never selected"
    - "adminAiView runs only for admins: non-admin viewers get aiReplies false and enabledLocales null without a query"
    - "One client TranslationScope per post or comment; TranslatedValue renders React text or PlainText only"
key-files:
  created:
    - apps/api/test/ai-read-path.test.ts
    - apps/web/components/post/translation.tsx
    - apps/web/test/translation-display.test.tsx
  modified:
    - packages/types/src/feedback.ts
    - apps/api/src/feedback/posts.service.ts
    - apps/api/src/feedback/moderation.service.ts
    - apps/api/src/feedback/portal-posts.controller.ts
    - apps/api/src/feedback/admin-posts.controller.ts
    - apps/api/src/ai/viewer-locale.ts
    - apps/api/src/auth/auth.ts
    - apps/web/components/plain-text.tsx
    - apps/web/components/board/post-row.tsx
    - apps/web/components/dashboard/board-table.tsx
    - apps/web/components/post/comment-item.tsx
    - apps/web/components/post/post-timeline.tsx
    - apps/web/components/page-header.tsx
    - apps/web/app/dashboard/[ws]/[product]/board/[number]/post-detail-view.tsx
    - apps/web/app/[ws]/[product]/p/[ref]/page.tsx
    - apps/web/lib/i18n/index.ts
    - apps/web/lib/i18n/server.ts
    - CHANGELOG.md
key-decisions:
  - "The stored user language sits between the cookie and Accept-Language, on both the API and the web resolver"
  - "Better Auth declares user.locale as an additional field (input false), so req.user.locale is available to resolveViewerLocale with no extra query"
  - "Web getRequestLocale asks /me for the stored language only when there is no locale cookie (getMe is request-cached)"
requirements-completed: [AIT-06, AIT-07]
---

# Phase 10 Plan 10: Translated Posts and Comments Display Summary

Posts and comments now show in the viewer's language on the portal and in the dashboard, with a "Translated from {language} · Show original" toggle; the original shows until a current translation exists. Admins get a notice for content written outside the product's enabled locales, and the post viewer carries the `aiReplies` flag plan 11 needs.

## Accomplishments

- **Read path (D-09, D-11).** `listBoard`, `getPostPage`, `listAdminPosts` and `getAdminPost` select `sourceLocale` and a single translations entry through `currentPostTranslation(locale)`, which returns a value only while `translated_hash = content_hash` and the source differs from the viewer locale. Title, description and slug stay the originals. Admin detail also localizes the timeline comments.
- **Admin-only data (AIT-07).** `adminAiView` returns the product's enabled locales and whether Write with AI is available (switch on and a configured workspace provider). It runs only for admins; anonymous and non-admin viewers get `aiReplies: false`, `enabledLocales: null`.
- **Stored language carry-over (D-16, from 10-04).** `resolveViewerLocale` now orders `?lang`, cookie, `user.locale`, Accept-Language. `locale` is declared on the Better Auth user so the session user carries it. On the web, `resolveLocale` gained `storedLang` and `getRequestLocale` uses `/me`'s locale when there is no cookie.
- **Display.** `translation.tsx` holds the scope, the translated value, the toggle (Languages icon, `min-h-6` button, per UI-SPEC S3) and the admin notice (`role="note"`). Wired into portal post rows, the dashboard table, both detail pages and every comment; `PageHeader.title` accepts a node. User-content elements get `dir="auto"`.
- **Tests.** `ai-read-path.test.ts` (7 tests: current, stale, same-locale, payload minimality, admin notice data, aiReplies gating, locale order incl. stored language) and `translation-display.test.tsx` (12 tests). Mutation check: removing the `locale` additional field fails the stored-language test.

## Task Commits

1. Task 1: `ba69c00` feat(10-10): post translations, admin notice data and aiReplies on the read path
2. Task 2: `65bccfa` feat(10-10): translated post rows with a Show original toggle
3. Task 3: `8bef253` feat(10-10): translated post pages and comments with the admin source-language notice

## Verification

- Task 1 verify set (ai-read-path, posts, board, dashboard-board, moderation, public-contract, canary-roadmap-leak) plus auth and account: 9 files, 97 tests pass.
- Full API suite: 79 files, 1000 tests pass. Full web suite: 46 files, 392 tests pass. Types suite: 46 pass.
- api, types and web typecheck exit 0; root lint exits 0 (pre-existing warnings only); `@userhq/web build` succeeds (checked because `i18n/server.ts` now imports `api-server`, which already imports it back; both uses are at call time).
- Acceptance greps: `resolveViewerLocale` in admin-posts.controller.ts = 3, portal-posts.controller.ts = 3; `currentPostTranslation` in moderation.service.ts = 3; no `translations: posts.translations` select; no `dangerouslySetInnerHTML` in translation.tsx; `TranslationScope` appears in 6 files; `title: React.ReactNode` in page-header.tsx = 1.

## Deviations from Plan

**1. [Rule 2 - Missing critical] Stored account language in the viewer locale (carry-over from 10-04)**
- **Found during:** Task 1 and Task 3
- **Issue:** The plan did not cover `user.locale`: `resolveViewerLocale` and the web `getRequestLocale` ignored it, so a signed-in user without a cookie read content by Accept-Language.
- **Fix:** API: `locale` additional field on the Better Auth user and a `user.locale` step in `resolveViewerLocale`. Web: `storedLang` option in `resolveLocale` and a `/me` lookup in `getRequestLocale` when no cookie exists. Tested in `ai-read-path.test.ts` and `translation-display.test.tsx`.
- **Files modified:** apps/api/src/auth/auth.ts, apps/api/src/ai/viewer-locale.ts, apps/web/lib/i18n/index.ts, apps/web/lib/i18n/server.ts
- **Commits:** ba69c00, 8bef253

**2. [Rule 3 - Blocking] Synthetic post and viewer objects in board-table.tsx**
- **Issue:** The new required DTO fields broke the web typecheck for the `PostActionsMenu` props built in the table.
- **Fix:** set `sourceLocale`, `translation: null`, `aiReplies: false`, `enabledLocales: null` explicitly.
- **Commit:** 65bccfa

**3. [Rule 2] `PlainText` accepts `dir`** so translated and original text render with `dir="auto"` (UI-SPEC S3). Commit 65bccfa.

## Auth gates

None.

## Known Stubs

None.

## Threat Flags

None. `locale` on the session user is not a new endpoint; it is read only server-side by `resolveViewerLocale`.

## Self-Check: PASSED
