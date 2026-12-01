---
phase: quick-261201-vpw
plan: "01"
subsystem: feedback-admin
tags: [translation, privacy, dashboard]
requirements: [VPW-01, VPW-02, VPW-03, VPW-04]
key-files:
  modified:
    - packages/types/src/feedback.ts
    - apps/api/src/feedback/workspace-feedback.service.ts
    - apps/api/src/feedback/workspace-feedback.controller.ts
    - apps/api/src/feedback/moderation.service.ts
    - apps/api/src/feedback/admin-posts.controller.ts
    - apps/api/test/ai-read-path.test.ts
    - apps/web/components/workspace-dashboard/workspace-requests-view.tsx
    - apps/web/components/workspace-dashboard/workspace-comments-view.tsx
    - apps/web/app/dashboard/[ws]/[product]/board/[number]/post-detail-view.tsx
    - apps/web/components/dashboard/board-table.tsx
    - apps/web/components/board/post-row.tsx
    - apps/web/test/translation-display.test.tsx
    - CHANGELOG.md
decisions:
  - "Reused currentPostTranslation/toPostTranslation and the loadTimeline CASE expression for list selects; only the viewer-locale entry is selected, never the translations column"
  - "AdminPostDetailSchema widens only post.author to WorkspaceAuthor; PublicPostDetailSchema untouched"
status: complete
completed: 2026-12-01
commits: 3
plan_head_before: 254f1ba8209fd24170730c56b72f4edf28c688aa
plan_head_after: b36099c731ff5bac9862eff0fa9f47c613586afe
actuals:
  tasks: 3
  commits: 3
---

# Quick 261201-vpw: Request detail submitter info, localized admin lists, toggle inside the request

Workspace Requests and Comments tabs now render the admin's-language translation, the dashboard request page shows the submitter's email and country (signed-in admins only), and "Show original" lives only inside the request.

## Commits

- d085f4f: Requests and Comments tabs in the admin's language (types, API, web, read-path test)
- cc1b12b: submitter email and country on the dashboard request page (admin-only, API-key and portal tests)
- b36099c: toggle removed from board table and portal row, hosted in the request content block; test and CHANGELOG updated

## Deviations from Plan

None - plan executed as written. Task 2 test was run red first, then green after implementation.

## Verification

- types, api, web typecheck: pass
- `bun run lint`: no errors; pre-existing unused-var warnings only, none in touched files
- API: ai-read-path, workspace-feedback, api-keys, portal, moderation, cross-tenant suites pass
- Web: full suite 408/408 pass
- Not run: the two human-check items (visual check in the browser as owner / Arabic UI)

## Known Stubs

None.

## Threat Flags

None. Email/location are gated by `!req.apiKey`; tests assert API-key and portal responses do not contain the submitter's email, and list responses contain no `"translations"` column or other-locale text.

## Self-Check: PASSED

Commits d085f4f, cc1b12b, b36099c exist on main; all listed files modified.
