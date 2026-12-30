---
phase: quick-261231-1df
plan: "01"
subsystem: auth
tags: [better-auth, oauth, discord, apple, i18n]
requires: []
provides:
  - Optional Discord and Apple sign-in, each enabled by its env group
  - Public GET /api/v1/sign-in-providers
affects: [auth, login page, legal copy, operator docs]
tech-stack:
  added: []
  patterns:
    - Apple client secret signed per use through a clientSecret getter
    - All-or-nothing env groups checked in EnvSchema superRefine
key-files:
  created:
    - apps/api/src/auth/sign-in-providers.controller.ts
    - apps/api/test/sign-in-providers.test.ts
    - apps/web/test/login-buttons.test.tsx
  modified:
    - apps/api/src/auth/auth.ts
    - apps/api/src/env.ts
    - apps/api/src/app.module.ts
    - apps/api/src/analytics/auth-outcome.ts
    - packages/types/src/user.ts
    - packages/types/src/analytics.ts
    - apps/web/app/(app)/login/login-buttons.tsx
    - apps/web/app/(app)/login/page.tsx
    - apps/web/lib/api-server.ts
    - apps/web/lib/login-errors.ts
    - apps/web/components/icons/provider-icons.tsx
    - apps/web/lib/i18n/locales (all 13)
    - compose.yaml
    - .env.example
    - docs/deploy.md
    - docs/user-guide.md
    - CHANGELOG.md
key-decisions:
  - "Unverified Discord/Apple emails are mapped to null so no user row is created"
  - "disableTrustedOriginsCors keeps Apple's trusted origin from opening API CORS"
requirements-completed: [OPTIONAL-OAUTH-PROVIDERS]
actuals:
  tokens: 30000
  tasks: 3
  commits: 5
commits: 5
plan_head_before: 08b34dacf1b5db72b568b537bcad0ee4ef73caed
plan_head_after: 642c6dcf20261f34e145cd4fa1efd25a24e2b202
duration: 6min
completed: 2026-12-31
status: complete
---

# Quick 261231-1df: Discord and Apple OAuth Sign-in Summary

Optional Discord and Apple sign-in through Better Auth; each button appears on `/login` only when that provider's env group is set, and existing installs need no change.

## Task commits

| Task | RED | Implementation |
|------|-----|----------------|
| 1 Discord end to end | 51b5f15 | 4c53135 |
| 2 Apple | 847cc64 | ab7442b |
| 3 Copy, privacy text, docs | - | 642c6dc |

## TDD evidence

Both RED runs classified `RED_EVIDENCE_OK`:

- Task 1 target: `test/env.test.ts > optional sign-in providers > fails naming the missing half of a Discord pair` (loadEnv accepted a lone key).
- Task 2 target: `test/env.test.ts > Apple sign-in configuration > names every missing key of a partial group`.

The endpoint and callback tests also failed for the missing features, but Vitest's multiline diffs are not TAP-parseable, so the classifier was given single-line targets.

Tracer gate after Task 1: verify command re-run and passed before Task 2.

The CORS test was checked by setting `disableTrustedOriginsCors: false`: it fails, then passes again with `true`.

## Verification

- `bun run lint`: exit 0 (warnings only).
- `bun run typecheck`: exit 0.
- `bun run test`: first run exit 1. 3 tests in `apps/api/test/smtp-check.test.ts` failed with `Cannot find module .../apps/api/dist/scripts/smtp-check.js` (API not built). After `bun run --filter '@userhq/api' build`, that file passed 5/5.
- Other counts: lint rules 26, types 46, db 8, api 1074 of 1077 in the first run, web 413 (run separately, since the chain stopped at the API failure).
- `docker compose --env-file .env.example -f compose.yaml config -q`: passed.

## Deviations from Plan

- **[Rule 1] Test stub URL:** Better Auth requests `users/%40me`, not `users/@me`; the test stubs the `users/` prefix. Apple's test also stubs the JWKS endpoint, since the callback verifies the id_token.
- **Docs:** README, deploy.md and user-guide.md were updated as planned. `docs/user-guide.md` was copied to `~/.skills-manager/skills/userhq/references/user-guide.md` (outside the repo). That copy was older and now also has the backup-providers text. `skills-manager-cli` is not installed, so no redeploy was run; `~/.claude/skills/userhq` is a symlink and already current.
- **Commits on main:** `git.base-branch --is-protected main` reports true; committed there because the dispatch said to work on main. Nothing was pushed.

## Post-deploy checks (need real credentials)

- Discord: sign in with a verified account.
- Apple: on an https domain in Safari, sign in once sharing the email and once with Hide My Email, then cancel once and confirm "Sign-in canceled".
- Register the redirect URLs and the `SMTP_FROM` domain as described in `docs/deploy.md`.

## Known Stubs

None.

## Self-Check: PASSED

The three created files exist; commits 51b5f15, 4c53135, 847cc64, ab7442b and 642c6dc are in HEAD.
