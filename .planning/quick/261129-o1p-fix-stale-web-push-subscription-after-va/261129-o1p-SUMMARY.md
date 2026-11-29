---
phase: quick-261129-o1p
plan: "01"
subsystem: web-push-pwa
tags: [web-push, vapid, pwa, manifest, service-worker]
requires: []
provides:
  - stale-VAPID-key push subscription replacement and self-heal
  - installable admin dashboard PWA (manifest, PNG icons, SW registration)
affects: [apps/web]
tech-stack:
  added: []
  patterns: ["PushManager-taking helper for easy faking in node tests"]
key-files:
  created:
    - apps/web/lib/push.ts
    - apps/web/lib/push.test.ts
    - apps/web/public/manifest.webmanifest
    - apps/web/public/icons/icon-192.png
    - apps/web/public/icons/icon-512.png
    - apps/web/public/icons/icon-maskable-512.png
    - apps/web/public/icons/apple-touch-icon.png
    - apps/web/app/dashboard/layout.tsx
    - apps/web/components/register-service-worker.tsx
  modified:
    - apps/web/app/(app)/account/push-preferences.tsx
    - apps/web/public/sw.js
    - apps/web/test/push-sw.test.ts
    - CHANGELOG.md
decisions:
  - "Fix is client-only; server upsert is already idempotent"
  - "dashboard layout repeats icon/shortcut because vinext replaces the root icons key per segment"
metrics:
  completed: 2026-11-29
status: complete
actuals:
  tasks: 3
  commits: 3
plan_head_before: a5b21130363232ce1de269b5308eafe235744f47
plan_head_after: 35c9e1afef69305395e4857b9473af220d63bd1f
commits: 3
---

# Phase quick-261129-o1p Plan 01: Stale web push subscription and dashboard PWA Summary

Push subscriptions made under an old VAPID key are now unsubscribed and replaced on Enable, matching ones are re-POSTed on /account mount, and /dashboard is an installable PWA with manifest, PNG icons and an early-registered service worker.

## Commits

- d77b8c2 fix: lib/push.ts (sameKey, ensurePushSubscription), tests, account component
- 766b569 feat: PNG icons rendered from the brand mark and manifest.webmanifest
- 35c9e1a feat: dashboard layout metadata + RegisterServiceWorker, sw.js PNG icon/badge, push-sw test, CHANGELOG

## Verification

- `vitest run` (apps/web): 41 files, 363 tests passed
- `bun run --filter @userhq/web typecheck`: exit 0
- `bun run lint`: exit 0 (pre-existing warnings only)
- Icon/manifest node check: ok; grep gates for sw.js and dashboard layout: ok
- No package.json / bun.lock changes; no new script file

## Deviations from Plan

**1. [Rule 1 - Bug] push.test.ts typecheck error** - `subscribe.mock.calls[0][0]` typed as empty tuple (TS2493). Cast the calls array; fixed in 35c9e1a.

**2. [Rule 3 - Blocking] `@userhq/types` dist missing** - 24 web test files initially failed to resolve `@userhq/types` (unbuilt gitignored dist, pre-existing). Ran `bun run --filter @userhq/types build` (no install, no tracked changes); full suite then passed.

**3. Branch** - first commit was refused by the protected-branch guard on `main`; the coordinator created `fix/push-stale-sub-dashboard-pwa` and work resumed there.

## Known Stubs

None.

## Threat Flags

None.

## Self-Check: PASSED

All created files present; commits d77b8c2, 766b569, 35c9e1a on HEAD.
