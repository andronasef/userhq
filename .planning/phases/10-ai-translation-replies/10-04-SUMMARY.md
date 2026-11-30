---
phase: 10-ai-translation-replies
plan: "04"
subsystem: i18n
tags: [i18n, email, push, account, locale-sync]
requires:
  - phase: 10-01
    provides: user.locale column, translation columns on posts and comments
  - phase: 10-02
    provides: msg() catalog and pickCurrentTranslation
  - phase: 10-03
    provides: resolveViewerLocale
provides:
  - MeResponse.locale, Account.locale, UpdatePreferencesInput.locale
  - GET /me lazy default for user.locale (cookie, then Accept-Language)
  - I18nProvider storedLocale/signedIn props, storedLocaleOnMount, persistLocale
  - apiServer forwards Accept-Language
  - Localized comment digest emails and push notifications with current translations
affects: [10-08, 10-10, 10-11]
status: complete
commits: 3
plan_head_before: 3ab90aac9653182fea1251c36e798ee79875f388
plan_head_after: fa46ca96c5a995b55631a81d9fb14ff268062118
actuals:
  tokens: 30000
  tasks: 3
  commits: 3
tech-stack:
  added: []
  patterns:
    - "Current-translation CASE in SQL keyed on the recipient's locale (email worker), selected only when translated_hash = content_hash"
    - "English email keeps the bare <html> tag; lang/dir only for non-English locales"
key-files:
  created:
    - apps/web/test/locale-sync.test.ts
  modified:
    - packages/types/src/account.ts
    - packages/types/src/tenancy.ts
    - apps/api/src/auth/me.controller.ts
    - apps/api/src/account/account.controller.ts
    - apps/api/test/account.test.ts
    - apps/web/app/layout.tsx
    - apps/web/lib/i18n/context.tsx
    - apps/web/lib/api-server.ts
    - apps/api/src/email/render.ts
    - apps/api/src/email/worker.ts
    - apps/api/src/push/push.service.ts
    - apps/api/test/email-render.test.ts
    - apps/api/test/email.test.ts
    - apps/api/test/push.test.ts
    - CHANGELOG.md
key-decisions:
  - "Email post URLs and slugs keep the original title; only the displayed title and comment text are translated"
  - "Push for new posts and replies stays original (content has no translation yet); status change and new comment use the current post-title translation when previews are on"
  - "UpdatePreferencesInputSchema is a strict object with at least one field, so commentEmails alone and locale alone both work"
requirements-completed: [AIT-10]
---

# Phase 10 Plan 04: Stored Language, Localized Email and Push Summary

A signed-in user's language is stored on the account (filled once from the cookie or Accept-Language on the first `/me`), synced with the locale cookie in both directions, and used to render comment digest emails and push notifications with current translations.

## Accomplishments

- **Stored language (D-16).** `AccountSchema`, `MeResponseSchema` and `ANONYMOUS_ME` carry `locale`. `/me` reads `user.locale` (Better Auth's session user does not carry it), and when it is null fills it once through `resolveViewerLocale` with an `UPDATE ... WHERE locale IS NULL`. `PATCH /account/preferences` accepts `locale` and `commentEmails` independently; unknown properties, an empty body and unsupported locales return 400.
- **Web sync.** `I18nProvider` takes `storedLocale` and `signedIn`. On mount, with no cookie, it adopts the stored language (sets the cookie, refreshes the router when it differs from the server-rendered locale). `setLocale` fires `persistLocale` without waiting; failures are swallowed. All existing callers go through `setLocale`. `apiServer` forwards `accept-language`.
- **Email (D-17).** `renderCommentEmail` takes `locale` and builds every fixed string through `msg`; English output is unchanged (bare `<html>`, same text). Non-English emails get `lang`, and Arabic gets `dir="rtl"`. The worker selects the recipient's locale and a SQL CASE for the current comment-body and post-title translation; stale translations return null and the original is used. Translated text goes through the same snippet and `escapeHtml` path.
- **Push (D-17).** Every enqueue path loads recipient locales and builds title and body through `msg`. Status change and new comment use `pickCurrentTranslation` for the post title when previews are on.

## Task Commits

1. Task 1: `3061f7a` feat(10-04): stored user language on /me and account preferences
2. Task 2: `8b81321` feat(10-04): sync locale cookie with the account language
3. Task 3: `fa46ca9` feat(10-04): emails and push in the recipient's language

## Verification

- Full API suite: 71 files, 922 tests pass. Web suite passes. api, types and web typecheck exit 0; root lint exits 0 (pre-existing warnings only).
- Task verify commands: `account.test.ts` + `auth.test.ts` (28 pass), web `locale-sync`, `language-switcher-places`, `i18n-dictionaries` (19 pass), `email-render`, `email`, `push`, `push-worker`, `messages` (113 pass).
- Acceptance greps: `account/preferences` in context.tsx = 1, `storedLocale` in layout.tsx = 1, `accept-language` in api-server.ts >= 1, `msg(` in render.ts >= 8 and push.service.ts >= 10, `locale` in worker.ts >= 2.
- Stale-translation prohibition covered: the email worker test seeds a comment with a mismatching `translated_hash` and asserts the original is sent; the push test does the same for the post title. The worker test also asserts that `<b>x</b>` in a seeded translation is HTML-escaped (T-10-13).

## Deviations from Plan

**1. [Rule 1 - Test expectation] Existing account tests assert the exact GET /account shape**
- **Issue:** `account.test.ts` compares the full body and key list; the new `locale` field made them fail.
- **Fix:** added `locale: null` and `"locale"` to those two assertions. No behavior expectation changed.
- **Commit:** 3061f7a

**2. [Minor] English `<html>` tag**
- The plan says to set `lang` on the html element but also requires byte-identical English output. English (and unset or unsupported locales) keep the bare `<html>`; only other locales get `lang`.

**Total deviations:** 2. **Impact:** none on the plan's behavior.

## Known Limitations

- `resolveViewerLocale` still does not read `user.locale` for signed-in API reads (plan 03 noted this); the web sync makes the cookie match the stored value, so reads follow it in practice. Plan 11 can add the user step.
- Reply push bodies (a snippet of the reply) and new-post push bodies stay in the original language by design.

## Known Stubs

None.

## Threat Flags

None. T-10-12 (strict schema, session user's row only), T-10-13 (escaped translated text) and T-10-14 (recipient filters unchanged, current-only translations) are mitigated and tested.

## Self-Check: PASSED

Created and modified files exist, and commits 3061f7a, 8b81321 and fa46ca9 are on the branch.
