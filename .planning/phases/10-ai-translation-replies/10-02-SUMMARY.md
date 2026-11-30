---
phase: 10-ai-translation-replies
plan: "02"
subsystem: i18n
tags: [i18n, locales, email, push, translation]
requires:
  - phase: 10-01
    provides: translation columns (source_locale, translations, content_hash, translated_hash)
provides:
  - settings.tabAi and the top-level "ai" namespace (49 keys) in all 13 web locale dictionaries
  - apps/api/src/i18n/messages.ts with msg(), MessageKey, MESSAGES (30 keys x 13 locales)
  - pickCurrentTranslation(row, locale) for hash-current translation selection
affects: [10-04, 10-08, 10-10, 10-11]
status: complete
commits: 2
plan_head_before: 14f82f5e18d6a0b55ef81c370d8bbd792cb5c81a
plan_head_after: 94b56bd8bb4db3025edeb21ec376af70c5429ea6
actuals:
  tokens: 30000
  tasks: 2
  commits: 2
tech-stack:
  added: []
  patterns:
    - "Single-pass function-replacer placeholder substitution (user values stay literal)"
    - "MESSAGES typed Record<SupportedLocale, Record<MessageKey,string>> so a missing key fails typecheck"
key-files:
  created:
    - apps/api/src/i18n/messages.ts
    - apps/api/test/messages.test.ts
  modified:
    - apps/web/lib/i18n/locales/en.json
    - apps/web/lib/i18n/locales/ar.json
    - apps/web/lib/i18n/locales/de.json
    - apps/web/lib/i18n/locales/es.json
    - apps/web/lib/i18n/locales/fr.json
    - apps/web/lib/i18n/locales/pt.json
    - apps/web/lib/i18n/locales/ru.json
    - apps/web/lib/i18n/locales/hi.json
    - apps/web/lib/i18n/locales/fil.json
    - apps/web/lib/i18n/locales/id.json
    - apps/web/lib/i18n/locales/ja.json
    - apps/web/lib/i18n/locales/ko.json
    - apps/web/lib/i18n/locales/zh.json
key-decisions:
  - "Email labels are label-only keys (emailViewPost, emailAdmin); plan 04 composes 'label: url' and 'name · Admin' so English output stays byte-identical"
  - "msg() takes locale as string | null | undefined and falls back to English for anything unsupported"
  - "pickCurrentTranslation is generic over the entry type, so it serves both posts and comments"
requirements-completed: []
---

# Phase 10 Plan 02: String Catalogs Summary

All phase UI strings and all email and push strings now exist in 13 languages, so plans 04, 08, 10 and 11 add no dictionary keys.

## Accomplishments

- **Web dictionaries:** `settings.tabAi` (after `tabWebhooks`) and a top-level `ai` object at the end of each file, 49 keys, natural translations in 12 languages (formal register kept where the existing dictionary uses it: de, es, fr, ru). Brace placeholders (`{mask}`, `{date}`, `{language}`, `{languages}`) are identical across locales. No existing key changed.
- **API catalog:** 30 keys covering every fixed string in `email/render.ts`, the `Deleted user` and `Anonymous` fallbacks from `email/worker.ts`, and the title and body strings of the five push enqueue paths (test, status change, reply, new post, new comment). English values were copied verbatim.
- **`msg`:** single-pass substitution with a function replacer, so a value such as `$& {name}` is inserted literally. No HTML escaping (documented; plan 04 escapes).
- **`pickCurrentTranslation`:** returns the locale entry only when `translatedHash === contentHash` and `sourceLocale !== locale`; otherwise null (T-10 integrity prohibition for AIT-10).

## Verification

- `bun run --filter '@userhq/web' test test/i18n-dictionaries.test.ts`: 13 passed.
- `grep -l '"ai": {'` and `grep -l '"tabAi"'` over the locale files: 13 each.
- `bun run --filter '@userhq/api' test test/messages.test.ts`: 19 passed (parity and placeholders per locale, English fidelity, msg, picker incl. stale/source/missing).
- API and web typecheck pass. Root lint exits 0 (pre-existing warnings only, none in the new files).
- `git diff HEAD` on `render.ts`, `push.service.ts` and `worker.ts` is empty (plan 04 wires the catalog in).

## Deviations from Plan

None - plan executed exactly as written.

## Known Stubs

None.

## Threat Flags

None. T-10-41 mitigation is in place: `msg` is plain substitution and documented as not escaping.

## Notes for later plans

- Russian "more comments" uses "Ещё комментариев: {count}" for both singular and plural keys to stay grammatical for any count.
- `{language}` in the web strings is expected to be filled with a language name by the caller; Russian `translatedFrom` and `replyLanguage` put the name after a colon so any case form works.

## Self-Check: PASSED

Files exist: apps/api/src/i18n/messages.ts, apps/api/test/messages.test.ts, 13 locale files. Commits 50b2bba and 94b56bd are on the branch.
