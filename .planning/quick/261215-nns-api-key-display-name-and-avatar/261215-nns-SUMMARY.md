---
phase: quick-261215-nns
plan: "01"
subsystem: api-keys
tags: [api-keys, integration-actor, drizzle, i18n]
requires: []
provides:
  - "workspace_api_keys.display_name / avatar_url (migration 0031)"
  - "PATCH /workspaces/:ws/api-keys/:id (session-only, identity fields only)"
  - "Settings UI: public name + picture on create, Edit dialog per key"
affects: [api-keys, portal author display, dashboard author display]
key-files:
  created:
    - packages/db/migrations/0031_api_key_display_identity.sql
    - packages/db/migrations/meta/0031_snapshot.json
    - apps/web/components/api-keys/edit-api-key-dialog.tsx
  modified:
    - packages/db/src/schema/api-keys.ts
    - packages/db/migrations/meta/_journal.json
    - packages/types/src/api-keys.ts
    - apps/api/src/api-keys/api-key.service.ts
    - apps/api/src/api-keys/api-keys.controller.ts
    - apps/api/test/api-key-attribution.test.ts
    - apps/api/test/api-keys.test.ts
    - apps/api/test/cross-tenant.test.ts
    - apps/web/components/api-keys/create-api-key-dialog.tsx
    - apps/web/components/api-keys/api-keys-manager.tsx
    - apps/web/lib/i18n/locales/*.json
    - apps/web/test/api-keys.test.tsx
    - docs/api-quickstart.md
    - docs/automation-api.md
    - CHANGELOG.md
decisions:
  - "avatarUrl regex inlined in packages/types/src/api-keys.ts (index.ts re-exports it, so importing UPLOAD_URL_PATTERN would be circular), same as rich-text.ts"
  - "updateKey rewrites the integration user row matched by id AND email, so past content updates immediately and human accounts can never match"
status: complete
completed: 2026-12-15
commits: 3
plan_head_before: 02431f72025882e5b9ac9b77de3bec775e6982de
plan_head_after: 99f39e0c2deea523cb19bec911b6406940b47fb0
actuals:
  tasks: 3
  commits: 3
---

# Phase quick-261215-nns Plan 01: API key public name and picture Summary

Owners and admins can give a workspace API key an optional public name and picture; key-made posts, comments and replies show them as the author, and editing them updates earlier content immediately.

## Commits

- a1837cd feat: db columns + migration 0031, types, service (`integrationIdentity`, `updateKey`), PATCH route, API tests
- 10b435c feat: settings UI (identity fields in create dialog, Edit dialog per row incl. revoked keys), 6 strings x 13 locales, web tests
- 99f39e0 docs: api-quickstart, automation-api, CHANGELOG

## Verification

- lint (exit 0, only pre-existing warnings), repo typecheck, db:check, types tests (46), web tests (411, 47 files): all pass
- API suites api-key-attribution, api-keys, cross-tenant, automation-routes, comments, posts, portal: 207 tests pass
- postgres-throttler-storage.test.ts not run, per plan

## Deviations from Plan

None - plan executed as written.

Note: `bun install` bumped the `apps/web` version in `bun.lock` (0.5.1 to 0.6.0), a pre-existing drift. It was left uncommitted.

## Known Stubs

None.

## Threat Flags

None. All threat-register mitigations (avatar regex, stripped PATCH body, session-only route, tenant-scoped 404, id+email user update) are implemented and covered by tests.

## Self-Check: PASSED

- 3 commits present on HEAD; created files exist.
