---
phase: quick-261201-ea9
plan: "01"
subsystem: docs
tags: [docs, ai, i18n, in-app-guide]
requires: []
provides:
  - "Admin AI section in docs/user-guide.md"
  - "ai-features section in the in-app guide, 13 locales"
  - "AI env rows in docs/deploy.md"
affects: [docs, apps/web/content/guide]
tech-stack:
  added: []
  patterns: ["registry.ts inlines each <locale>.md as JSON.stringify(markdown); regenerate it after every .md edit"]
key-files:
  created: []
  modified:
    - README.md
    - docs/README.md
    - docs/user-guide.md
    - docs/deploy.md
    - docs/automation-api.md
    - apps/web/content/guide/factory.ts
    - apps/web/content/guide/registry.ts
    - apps/web/content/guide/ar.md
    - apps/web/content/guide/de.md
    - apps/web/content/guide/en.md
    - apps/web/content/guide/es.md
    - apps/web/content/guide/fil.md
    - apps/web/content/guide/fr.md
    - apps/web/content/guide/hi.md
    - apps/web/content/guide/id.md
    - apps/web/content/guide/ja.md
    - apps/web/content/guide/ko.md
    - apps/web/content/guide/pt.md
    - apps/web/content/guide/ru.md
    - apps/web/content/guide/zh.md
    - apps/web/test/guide.test.tsx
decisions:
  - "Left uncommitted on protected main per instruction; orchestrator commits as `docs: document AI features (Phase 10)`."
  - "CHANGELOG.md untouched: it logs features and fixes, not docs-only changes."
metrics:
  tasks: 3
  completed: 2026-12-01
status: complete
commit: f5ac4a7
commits: 0
plan_head_before: 1300f81fbc143ab65d96f1605e7edc1372749d4f
plan_head_after: 1300f81fbc143ab65d96f1605e7edc1372749d4f
---

# Phase quick-261201-ea9 Plan 01: Document Phase 10 AI features Summary

Phase 10 AI features (provider setup, product switches, automatic translation with the 12-hour sweep and Translate missing now, Write with AI, Translate with AI, usage panel, what is sent, who can use it) are now documented in the user guide, the 13-locale in-app guide, README, the deployment runbook and the automation API reference.

`commits: 0` is deliberate. `main` is protected and the orchestrator was told to commit, so every change is left uncommitted. The values above are not a failed-commit signal.

## What changed

- **docs/user-guide.md**: intro now names v0.6.0 and lists Translate missing now as the Unreleased change (stale v0.3.0/Charcoal sentence removed). The operator row names the AI encryption key. New section `## Translate feedback and draft replies with AI` sits between "Choose which portal features customers see" and "Personal appearance and notifications". It has 8 subsections and 3 troubleshooting rows.
- **In-app guide**: `ai-features` section between faq-system and themes-push in all 13 locales. Each has the same 6 cards, a heading equal to the locale's nav label, and that locale's own UI labels from `lib/i18n/locales/<locale>.json` quoted verbatim. `factory.ts` gains the `aiFeatures` label type and a Sparkles nav item in "Portals & Roadmaps". `registry.ts` inlines all 13 regenerated markdown strings plus 13 `aiFeatures` labels (39 changed lines, nothing else). `guide.test.tsx` gets one `ai-features` ID assertion.
- **README.md**: AI Translation & Replies bullet after Multi-Language.
- **docs/deploy.md** section 3: `EMAIL_ENABLED`, `AI_SECRETS_KEY` (with the `openssl rand -base64 32` recipe, rotation and invalid-value consequences) and `AI_ALLOW_PRIVATE_PROVIDER_URLS`. Placeholders only.
- **docs/automation-api.md**: `admin` scope row lists AI routes as session-only; product PATCH row documents `ai.translation` / `ai.replies` (a key can flip them but cannot configure or run AI). No Scopes or Endpoints key cells changed.
- **docs/README.md**: admin row mentions AI translation and replies.
- **Outside the repo (policy sync)**: `docs/user-guide.md` and `docs/automation-api.md` copied to `~/.skills-manager/skills/userhq/references/` (confirmed in sync at HEAD before copying; `~/.claude/skills/userhq` is a symlink to it).

## Check results

| Check | Result |
| --- | --- |
| 13-locale parity script (inline == .md, section order, 6 cards, 8 UI labels, 13 nav labels) | exit 0 |
| Heading equals nav label in every locale | pass |
| `bun run build:packages` | exit 0 |
| `@userhq/web` typecheck | exit 0 |
| `guide.test.tsx` + `i18n-dictionaries.test.ts` | 22 passed |
| Full `@userhq/web` suite | 47 files, 404 tests passed |
| `bun run lint` | exit 0 (pre-existing warnings only) |
| user-guide grep gates (heading ==1, Translate missing now >=2, v0.6.0 >=1) | pass |
| deploy / README / automation-api / docs README grep gates | pass |
| Scopes/Endpoints table keys vs HEAD | unchanged (exit 0) |
| Relative link and anchor check | broken=6 (the 6 pre-existing README emoji-heading anchors); no new broken links |
| Skill references vs repo docs (`cmp`) | identical |
| `CHANGELOG.md` | untouched |
| `apps/api/test/automation-routes.test.ts` | ran (dev Postgres was up); 11 passed |

## Deviations from Plan

None to the content. One note on ordering: the Task 1 verify chain runs `guide.test.tsx`, which iterates all 13 locales. After Task 1 only English had the section, so the new `ai-features` assertion failed for the other locales. It passed once Task 2 finished, so the Task 1 gate effectively cleared at the end of Task 2. This is a plan sequencing quirk, not a code defect.

## Known Stubs

None.

## Threat Flags

None. The docs add no new endpoints or trust boundaries.

## Self-Check: PASSED

All 21 listed repo files are modified in the working tree, the new section exists in all 13 locale files and in `registry.ts`, and no commit was made.
