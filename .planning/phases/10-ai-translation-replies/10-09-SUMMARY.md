---
phase: 10-ai-translation-replies
plan: "09"
subsystem: api
tags: [openai-compatible, nestjs, zod, rich-text, privacy, vitest]
requires:
  - phase: 10-05
    provides: AiProviderService.loadRuntime, AiProviderClient, UserThrottlerGuard pattern, ai_* error vocabulary
  - phase: 10-08
    provides: products.ai_replies_enabled and products.ai_translation_enabled switches
provides:
  - POST workspaces/:ws/products/:product/ai/reply (Write with AI draft)
  - POST workspaces/:ws/products/:product/ai/translate-entry (changelog, FAQ, roadmap public fields)
  - AiAssistService.draftReply and translateEntry
  - assist-prompts.ts (buildReplyMessages, buildEntryTextsMessages, extractDocTexts, rebuildDocTexts)
  - AiReplyInputSchema, AiReplyResultSchema, AiEntryTranslateInputSchema, AiEntryTranslateResultSchema, EntryTextsResultSchema
affects: [10-10, 10-11]
status: complete
commits: 2
plan_head_before: a92555b28ffc324eebf27bad4a5f6d09e1fa75ed
plan_head_after: 8eed79af9c772886ae79ff9525c9216fb079c145
actuals:
  tokens: 12600
  tasks: 2
  commits: 2
tech-stack:
  added: []
  patterns:
    - "One private gate() (product switch + loadRuntime + product locales) and one private complete() (chat, JSON parse, schema, error mapping) shared by both assists"
    - "Rich text is translated as a flat ordered string list: the doc is walked once, only text-node strings are replaced in a structuredClone, and the result is re-validated"
    - "Privacy by input type: the roadmap input is a strict two-field schema, so internal fields cannot be expressed, and the service imports no roadmap table"
key-files:
  created:
    - apps/api/src/ai/assist-prompts.ts
    - apps/api/src/ai/ai-assist.service.ts
    - apps/api/src/ai/ai-assist.controller.ts
    - apps/api/test/ai-assist.test.ts
    - apps/api/test/ai-entry-translate.test.ts
  modified:
    - packages/types/src/ai.ts
    - packages/types/src/index.ts
    - apps/api/src/ai/ai.module.ts
    - apps/api/test/cross-tenant.test.ts
    - apps/api/test/automation-routes.test.ts
key-decisions:
  - "Entry translation is governed by the AI translation switch, not the replies switch (plan discretion); a test proves the replies switch does not gate it"
  - "The reply result locale is the known target locale when there is one, and the model-reported locale only when the post and parent comment have no detected locale"
  - "A roadmap or changelog request with nothing translatable (all null or blank) returns the fields unchanged without calling the provider"
  - "The entry result is a discriminated union on kind (changelog, faq, roadmap), because a plain union of the all-optional translation schemas would strip the FAQ and roadmap keys"
requirements-completed: []
requirements-advanced: [AIT-08, AIT-09, AIT-12]
---

# Phase 10 Plan 09: Write with AI and Translate with AI Assist APIs Summary

Admins can draft a reply from rough notes in the language of the post or comment being answered, and draft a translation of a changelog entry, FAQ question or roadmap item's public text into one enabled locale. Both return a draft only; nothing is posted or saved.

## Accomplishments

- **Reply draft (D-13, D-14).** `POST .../ai/reply` takes `{ postNumber, parentCommentId?, notes }`. The post is loaded by `tenant.productId` plus number (not deleted, not merged) and the parent comment by id plus post id, so another product's post or another post's comment is a 404. The target language is `parent.sourceLocale ?? post.sourceLocale`, named in the system prompt; with neither, the prompt asks for the language of the item and the model-reported locale is returned. Post, parent comment and notes each sit in their own JSON-encoded `<content>` tag, and the system message forbids adding promises, dates or features beyond the notes. Temperature 0.4, 1500 tokens, 60 s. No comment is ever created (the test asserts the count is unchanged).
- **Entry translation (D-15).** `POST .../ai/translate-entry` takes a strict discriminated union on `kind`. The service builds one ordered string list (plain fields, then rich-text text nodes), makes one provider call (temperature 0.2, `maxTokens = min(16000, ceil(chars * 1.3 / 3) + 256)`, 90 s), requires an equal-length answer, rebuilds the fields and doc, and validates them through the existing changelog, FAQ and roadmap translation schemas. `extractDocTexts` skips codeBlock text, code-marked text and whitespace-only text, so code never reaches the provider; `rebuildDocTexts` returns a deep copy with marks, link hrefs and attrs untouched and throws on a count mismatch.
- **Privacy (AIT-09, T-10-22).** The roadmap member accepts only `publicTitle` and `publicDescription`; any other key, at the top level or in `fields`, is a 400. The service imports no roadmap table. The test seeds `CANARY-INTERNAL-7f3c` in the internal title, description, notes and deadline of a real roadmap item and asserts it is absent from every captured provider request body in the file.
- **Guards.** Both routes sit behind `TenantGuard`, are session-only (no `@RequireScopes`), and are throttled 20/min per user via `UserThrottlerGuard`. Gate: the product switch (replies or translation) and a loadable workspace provider, otherwise 409 `ai_not_configured` with no provider call (covers a false switch, no provider row, and no `AI_SECRETS_KEY`). Error mapping: provider 429 is 429 `ai_rate_limited`, unparseable or schema-invalid output is 502 `ai_bad_output`, any other provider failure is 502 `ai_provider_error`. Logs carry workspace id, product id, outcome code and token counts only.
- **Contracts and inventories.** New schemas in `packages/types/src/ai.ts`; `ai_not_configured`, `ai_provider_error`, `ai_rate_limited` and `ai_bad_output` added to `API_ERROR_CODES` so `ApiException` can carry them. `AiAssistController` is pinned session-only in `automation-routes.test.ts`; both routes are in `CROSS_TENANT_ROUTES`.

## Task Commits

1. Task 1: `2550fa3` feat(10-09): Write with AI reply endpoint
2. Task 2: `8eed79a` feat(10-09): Translate with AI entry endpoint for changelog, FAQ and roadmap

## Verification

- Task 1 verify (`ai-assist`, `cross-tenant`, `automation-routes`, `public-contract`): 4 files, 143 tests pass. `grep -c AiAssistController automation-routes.test.ts` is 1; `grep -c 'ai/reply' cross-tenant.test.ts` is 2.
- Task 2 verify (`ai-entry-translate`, `ai-assist`, `cross-tenant`, `canary-roadmap-leak`): 4 files, 132 tests pass. `grep -c 'translate-entry' cross-tenant.test.ts` is 2; the non-comment `roadmapItemInternals` count in `ai-assist.service.ts` is 0.
- Full API suite: 78 files, 993 tests pass (the stack traces in the output are the expected 502 and negative-probe logs).
- api, types and web typecheck exit 0. Root lint exits 0 (pre-existing warnings only, none in touched files).

## Deviations from Plan

**1. [Minor] One commit per task instead of RED/GREEN commits**
- Both tasks are `tdd="true"` inside a `type: execute` plan, and the prior plans in this phase commit once per task. For Task 1 the test file was written first and run RED (5 of 7 failed on the missing route, 2 passed because they assert 404 or untouched state). For Task 2 the implementation was written before its test file, so there is no RED run for it; the privacy canary is asserted directly against every captured request body instead.

**2. [Minor] Added error codes to `API_ERROR_CODES`**
- `ApiException` is typed on that list and the four `ai_*` assist codes were only in `AI_ERROR_CODES`, the same situation as `ai_secrets_key_missing` in 10-05.

**3. [Minor] Entry result shape is `{ kind, locale, fields }` as a discriminated union**
- The plan says "locale plus fields". A plain union of the three all-optional translation schemas would let the serializer strip FAQ and roadmap keys, so `kind` discriminates.

**4. [Minor] Whitespace-only and blank strings are not sent**
- Blank plain fields and whitespace-only text nodes are kept as they are, so the string count sent equals the strings that carry text.

**Total deviations:** 4 minor. **Impact:** none on behavior or scope.

## Known Limitations

- Each text node is translated as its own string, so a sentence split by bold or link marks is translated in fragments and may lose context (the prompt tells the model to keep leading and trailing spaces). A whole-paragraph strategy would need a marker format and is not worth it for changelog-scale content.
- A model that returns an empty string for a field is accepted; the admin reviews every draft before saving.

## Known Stubs

None.

## Threat Flags

None beyond the plan's register. T-10-22 (strict public-only roadmap input, no roadmap table in the service, canary test), T-10-23 (post by productId plus number, parent by id plus postId, 404 tests and cross-tenant entries), T-10-24 (content tags plus schema-validated output, never auto-posted), T-10-25 (structure copied, text nodes only, revalidated with the existing schemas) and T-10-26 (20/min, session-only, switches, capped tokens and deadlines) are mitigated and tested.

## Next Phase Readiness

Plan 10-11 can add the "Write with AI" and "Translate with AI" buttons against these routes. AIT-08 and AIT-09 stay open until the UI exists, so requirements were not marked complete here.

## Self-Check: PASSED

- Created files exist: assist-prompts.ts, ai-assist.service.ts, ai-assist.controller.ts, ai-assist.test.ts, ai-entry-translate.test.ts.
- Commits `2550fa3` and `8eed79a` are ancestors of HEAD.
