---
phase: quick-261231-1dg
plan: "01"
subsystem: web
tags: [navigation, command-bar, i18n, accessibility]
requires: []
provides:
  - Cmd+K / Ctrl+K command bar in the dashboard and shared header
affects:
  - apps/web/app/dashboard/[ws]/layout.tsx
  - apps/web/components/header.tsx
tech-stack:
  added: []
  patterns: [combobox + listbox on the existing Radix Dialog]
key-files:
  created:
    - apps/web/components/command-bar.tsx
    - apps/web/test/command-bar.test.tsx
  modified:
    - apps/web/app/dashboard/[ws]/layout.tsx
    - apps/web/components/header.tsx
    - apps/web/lib/i18n/locales/*.json (13)
    - docs/user-guide.md
    - CHANGELOG.md
key-decisions:
  - "The physical-key fallback (KeyK) applies only when the typed key is not a Latin letter, so Colemak and Dvorak shortcuts are not swallowed"
requirements-completed: [CMD-K-NAV]
status: complete
completed: 2026-12-31
duration: about 6 min
actuals:
  tokens: 6500
  tasks: 2
  commits: 3
commits: 3
plan_head_before: 642c6dcf20261f34e145cd4fa1efd25a24e2b202
plan_head_after: 0e8e0cb5a66841ef0fe3e4b822624997cb1d4d9c
---

# Quick 261231-1dg: Cmd+K Command Bar Summary

A Cmd+K / Ctrl+K command bar (also a header search button) that jumps to workspaces, the current workspace's products and pages, settings and account pages, built on the existing Radix Dialog and next/link with no new dependency, route or fetch.

## Commits

- `01d9ee6` test: failing tests for the command bar (RED, module missing)
- `00ea2aa` feat: command bar in the workspace dashboard, 2 strings in 13 locales
- `0e8e0cb` feat: command bar in the shared header, user guide, CHANGELOG

## Verification

- `bun run lint`: exit 0 (existing warnings elsewhere, none in the new or changed web files).
- `bun run typecheck`: all four packages pass.
- `bun run test` (after building packages and the API): exit 0. Lint rules 26, types 46, db 8, api 1077, web 420.
- No package manifest or lockfile changed.
- Tracer gate (auto mode): Task 1 verify passed before Task 2 started.
- Throwaway harness in headless Edge (scratchpad, real component and CSS, `next/link` and `next/navigation` stubbed): Meta+K and Control+K toggle, input focused, arrows wrap with the active row kept visible, Enter and click select and close, Esc closes, query resets on reopen, Arabic-layout key works, no horizontal overflow at 320px in Arabic.

## Deviations from Plan

**1. [Rule 1 - Bug] Narrowed the KeyK fallback**
- The plan matched `event.key === "k"` or `event.code === "KeyK"`. On Colemak the physical K key types "e", so Cmd+E would have opened the bar.
- The code check now applies only when `event.key` is not a Latin letter. Arabic and Russian layouts still work.
- File: `apps/web/components/command-bar.tsx`. Commit: `00ea2aa`.

**2. Small addition:** Enter is also ignored on `keyCode === 229`, which is how Safari reports the Enter that confirms CJK input.

**Note:** commits are on `main`, as the batch instructions directed.

## Not verified

- The plan's human checks in the running app with a real signed-in session: real `next/link` navigation, the `/account` view, and that a customer with no workspace sees no button.
- CJK input composition.

## Follow-up outside this repo

`AGENTS.md` asks for `docs/user-guide.md` to be copied to `~/.skills-manager/skills/userhq/references/user-guide.md` after it changes. Skipped, as instructed.

## Known Stubs

None.

## Self-Check: PASSED

- FOUND: apps/web/components/command-bar.tsx
- FOUND: apps/web/test/command-bar.test.tsx
- FOUND: 01d9ee6, 00ea2aa, 0e8e0cb (all ancestors of HEAD)
