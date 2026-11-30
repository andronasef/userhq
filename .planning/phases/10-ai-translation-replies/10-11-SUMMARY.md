---
phase: 10-ai-translation-replies
plan: "11"
subsystem: web
tags: [react, ai, i18n, composer, locale-tabs, privacy, vitest]
requires:
  - phase: 10-09
    provides: POST .../ai/reply and .../ai/translate-entry, the {kind, locale, fields} result and the ai_* error codes
  - phase: 10-10
    provides: viewer.aiReplies (false for non-admins) and viewer.enabledLocales
  - phase: 10-02
    provides: the ai i18n namespace in all 13 locales
provides:
  - Write with AI in every CommentComposer (dashboard and portal), admin only
  - TranslateWithAi target picker wired into the changelog, FAQ and roadmap editors
  - aiReplyPath, defaultTargetSelection, overwrittenLocales and entryTranslateBody
  - An optional action slot on EntryLocaleTabs
  - CHANGELOG.md Unreleased entries for the whole phase
affects: []
status: complete
commits: 3
plan_head_before: de307f0b3bf96ed3b6589a54608e878261417915
plan_head_after: 55a3783b06749c8d7fe5a52f2aa793932f68cd51
actuals:
  tokens: 6000
  tasks: 3
  commits: 3
tech-stack:
  added: []
  patterns:
    - "Assist buttons only write to local UI state (composer text, editor tab state); persistence stays on the existing submit and save paths"
    - "Request bodies are built from an explicit per-kind key list and never spread the caller's object, so extra keys cannot reach the provider"
key-files:
  created:
    - apps/web/components/ai/translate-with-ai.tsx
    - apps/web/test/ai-assist-ui.test.tsx
  modified:
    - apps/web/components/post/comment-composer.tsx
    - apps/web/components/post/post-timeline.tsx
    - apps/web/app/dashboard/[ws]/[product]/board/[number]/post-detail-view.tsx
    - apps/web/app/[ws]/[product]/p/[ref]/page.tsx
    - apps/web/components/ai/ai-provider-form.tsx
    - apps/web/components/entry-locale-tabs.tsx
    - apps/web/components/changelog/changelog-editor.tsx
    - apps/web/components/faq/faq-question-dialog.tsx
    - apps/web/components/roadmap/roadmap-item-modal.tsx
    - CHANGELOG.md
key-decisions:
  - "Both composers call the dashboard admin route (aiReplyPath), since the admin session cookie is same-origin on the portal too"
  - "Translate with AI reads only the default-locale source fields, never the active tab, and is disabled until the source has text"
  - "The overwrite ConfirmDialog runs the translation inside its onConfirm and handles errors itself, so failures show in the picker dialog's alert rather than the confirm dialog"
requirements-completed: [AIT-08, AIT-09]
---

# Phase 10 Plan 11: Write with AI and Translate with AI UI Summary

Admins can draft replies from rough notes in the composer and fill locale tabs in the changelog, FAQ and roadmap editors with AI translations; both only fill local state and persist through the normal submit and save.

## Accomplishments

- **Write with AI (AIT-08, D-13, D-14).** `CommentComposer` takes `aiReplies` and `replyLocale`. With `aiReplies` on, the action row becomes space-between with a ghost Sparkles trigger on the left. The trigger opens a notes panel (label, `rows=3`, `maxLength` 4000, `dir="auto"`, the `ai.replyLanguage` hint when the parent comment's language is known, Cancel and Write reply). Existing composer text is copied into the notes when the panel opens. Cmd/Ctrl+Enter generates, and Write reply is disabled while notes are empty. Both textareas and the trigger are disabled while pending, and the panel sets `aria-busy`. Success sets the composer body (also through `onDraftChange`), closes the panel, clears the notes, focuses the composer with the caret at the end and shows `ai.replyReady` as a status line that clears on the next edit or on submit. Errors show `t(aiErrorMessageKey(code))` in the existing alert slot and keep the panel and notes. Nothing calls submit.
- **Plumbing.** `PostTimeline` takes `aiReplies` and passes it to both composers, plus the parent comment's `sourceLocale` as `replyLocale` to the reply composer. The dashboard post view and the portal post page pass `viewer.aiReplies`. `aiErrorMessageKey` now maps `ai_rate_limited` and `ai_bad_output`; `ai_provider_error` and unknown codes still fall through to `ai.errUnreachable`.
- **Translate with AI (AIT-09, D-15).** `TranslateWithAi` renders nothing without targets, otherwise an outline Sparkles button that opens a Dialog (`max-w-md`) of native checkboxes labelled with `LOCALE_CATALOG` native names, with the filled dot on tabs that already have text. Empty tabs start checked. Selecting a filled tab opens a `ConfirmDialog` (`ai.overwriteConfirm` with an `Intl.ListFormat` list). Requests run one locale at a time against `.../ai/translate-entry` and each result goes to `onDraft`. The first error stops the run, shows the mapped message in the dialog and keeps drafts already received. The dialog ignores outside click, Escape and close while pending. Success closes it and toasts `ai.translateDone`. Nothing is saved.
- **Editors.** `EntryLocaleTabs` has an `action` slot at the end of the header row, before the default-locale label. The changelog editor (also marks the entry dirty), FAQ dialog and roadmap modal pass `TranslateWithAi` with `targets` = enabled locales minus the default, `sourceLocale` = the default, and `filled` from `translationsStatus`. The roadmap `getFields` reads only the `publicTitle` and `publicDescription` state.
- **Privacy (T-10-35).** `entryTranslateBody` picks keys per kind and never spreads `fields`; the roadmap body is `publicTitle` and `publicDescription` only. Test 6 passes an `internalNotes: "CANARY"` key and asserts it is absent from the serialized JSON.
- **Changelog.** `CHANGELOG.md` Unreleased extends the 10-04 entries with the provider settings, background translation and sweep, Write with AI, Translate with AI and multilingual search (Added), plus the board search change and its boot migration (Changed). The two existing entries and every released version are untouched. There is no Fixed entry because the phase fixed no user-reported bug.

## Task Commits

1. Task 1: `0deae1a` feat(10-11): Write with AI in the reply composer on the dashboard and portal
2. Task 2: `953b551` feat(10-11): Translate with AI in the changelog, FAQ and roadmap editors
3. Task 3: `55a3783` docs(10-11): record the AI translation and replies phase in the changelog

## Verification

- `ai-assist-ui.test.tsx` has 8 tests (Tests 1-8 of the plan, with the helpers split into separate cases) and passes. `ai-settings.test.tsx` and `faq-admin.test.tsx` stay green.
- Acceptance: `grep -c aiReplies post-timeline.tsx` is 5; `aiReplyPath` exported once; `aiReplies={viewer.aiReplies}` appears once in each of the two views; `grep -rl TranslateWithAi apps/web/components | wc -l` is 4; `action` count in `entry-locale-tabs.tsx` is 3; the Unreleased section has one `### Added` and 3 lines mentioning AI.
- Phase gate: `build:packages`, `db:check` ("Everything's fine"), `lint` (exit 0, warnings only in untouched API test files), types, API and web typecheck all exit 0. API suite: 79 files, 1000 tests pass. Web suite: 47 files, 400 tests pass. Web build (`vinext build`) exits 0 and generates the standalone output.
- Local Postgres at 127.0.0.1:5432 was reachable for the precondition.

## Deviations from Plan

**1. [Minor] Composer behavior taken from the approved UI spec**
- The plan text describes a simpler panel. The approved 10-UI-SPEC adds the `replyLocale` prop with the `ai.replyLanguage` hint and copying existing composer text into the notes, so both were built as specified. No new i18n keys were needed (all already in the 13 locales).

**2. [Minor] `disabled` prop on `TranslateWithAi`**
- The server requires a non-empty title or question, so the trigger is disabled while the source is empty instead of sending a request that would fail validation.

**3. [Minor] One commit per task for the two TDD tasks**
- Tasks 1 and 2 are `tdd="true"` inside an `execute` plan, matching the earlier plans in this phase. Tests and implementation landed in the same commit for each task; no separate RED run was made.

**4. [Self-corrected] Misplaced prop edit**
- A scripted edit first added `aiReplies` to `SourceLocaleNotice` in the dashboard view, which typecheck caught. Fixed before the Task 1 commit.

**Total deviations:** 4 minor. **Impact:** none on scope.

## Known Stubs

None.

## Threat Flags

None beyond the plan's register. T-10-35 (public-field allowlist and canary test), T-10-36 (filled tabs unchecked plus overwrite confirmation, drafts unsaved), T-10-37 (the generate handler only sets composer state) and T-10-38 (drafts are textarea values or validated server-side) are mitigated.

## Limitations

- The dialogs and the composer panel are covered by static-render and pure-helper tests; the click-through flow (open, generate, error alert, overwrite confirm) was not exercised in a browser here.

## Phase Readiness

This is the last plan of phase 10. AIT-08 and AIT-09 are implemented end to end; the phase is ready for verification.

## Self-Check: PASSED

- Created files exist: `apps/web/components/ai/translate-with-ai.tsx`, `apps/web/test/ai-assist-ui.test.tsx`.
- Commits `0deae1a`, `953b551` and `55a3783` are ancestors of HEAD.
