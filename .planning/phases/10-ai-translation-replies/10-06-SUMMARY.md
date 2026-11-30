---
phase: 10-ai-translation-replies
plan: "06"
subsystem: search
tags: [postgres, tsvector, cjk, faq, search]
requires:
  - phase: 10-01
    provides: multilingual posts.search column (english + simple + translations)
provides:
  - postSearchMatch / postSearchRank helpers with CJK ILIKE fallback
  - FAQ searchText (original + all translations) and matchesFaqQuery filter
affects: [10-07, 10-08]
status: complete
commits: 2
plan_head_before: 80ba9574ca7b04d3ac530fb37c023fc63aef5105
plan_head_after: b482acd3e753caa16ded07ce107d09e4c1130457
actuals:
  tokens: 9000
  tasks: 2
  commits: 2
key-files:
  created:
    - apps/api/test/multilingual-search.test.ts
  modified:
    - apps/api/src/feedback/search.ts
    - apps/api/src/feedback/posts.service.ts
    - apps/api/src/feedback/moderation.service.ts
    - packages/types/src/faq.ts
    - apps/api/src/faq/portal-faq.controller.ts
    - apps/web/components/faq/faq-portal.tsx
    - apps/api/test/portal-faq.test.ts
    - apps/web/test/faq-portal.test.tsx
key-decisions:
  - "Stop-word-only queries stay empty via a numnode(english tsquery) > 0 guard; no new migration was needed (10-01 column reused)"
  - "CJK ILIKE pattern is a bound parameter with backslash, percent and underscore escaped"
requirements-completed: [AIT-11]
---

# Phase 10 Plan 06: Multilingual Search Summary

Post board search (portal and admin) now matches original text and any stored translation in english and simple configs, with an escaped ILIKE fallback for CJK; FAQ questions carry a lower-cased `searchText` that the portal filters on.

## Accomplishments
- `postSearchMatch` / `postSearchRank` in `search.ts`; `listBoard` and `listAdminPosts` use them (zero inline `to_tsquery('english'` left in either). `workspace-feedback.service.ts` untouched (phase 8, D-20).
- FAQ `searchText` is optional on `PublicFaqQuestionSchema`; `matchesFaqQuery` falls back to the old substring logic when absent.
- Tests: `multilingual-search.test.ts` (original, translation, CJK, wildcard, cross-product, stop-word, portal and admin); FAQ API and web cases.

## Verification
Full API suite 74 files / 962 tests pass; web 43 files / 372 tests pass; api, types, web typecheck pass; root lint exit 0 (pre-existing warnings only).

## Deviations from Plan

**1. [Plan inconsistency] `q=深%` expectation**
- The plan listed "q=深% returns only D" while also requiring wildcards be literal. Literal semantics means no title containing "深%" exists, so the result is empty. The test asserts the empty result (which is what proves `%` is not a wildcard); the positive CJK case is covered by `q=深色`.

No migration was added (db:check not affected).

## Known Stubs
None.

## Threat Flags
None.

## Self-Check: PASSED
Files and commits ff55168, b482acd verified present.
