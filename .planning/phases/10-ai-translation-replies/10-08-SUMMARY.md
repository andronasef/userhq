---
phase: 10-ai-translation-replies
plan: "08"
subsystem: web
tags: [settings, ai, nextjs, nestjs, vitest]
requires:
  - phase: 10-02
    provides: ai i18n namespace and settings.tabAi
  - phase: 10-05
    provides: GET/PUT/DELETE /workspaces/:ws/ai, POST /ai/test, AiProviderSettings schemas
provides:
  - Settings -> AI route and AiProviderForm (save, test connection, remove)
  - aiErrorMessageKey(code) mapping server codes to ai.* copy keys
  - getWorkspaceAi(ws) server read
  - ProductAiSwitchesSchema, ProductDetail.ai, UpdateProductInput.ai
  - ProductAiForm with immediate-save AI translation and AI replies switches
affects: [10-10, 10-11]
status: complete
commits: 2
plan_head_before: 84dc3d6d7e394b61bc6846d96b2344c6ece70648
plan_head_after: be273e7589996668724c9e365a811ca5cdd87d5f
actuals:
  tokens: 7350
  tasks: 2
  commits: 2
tech-stack:
  added: []
  patterns:
    - "API key input is uncontrolled (ref) so the key is never in React state or SSR markup; only a boolean tracks emptiness"
    - "Product AI switches save on change (optimistic, revert + error toast on failure), no Save button"
key-files:
  created:
    - apps/web/components/ai/ai-provider-form.tsx
    - apps/web/app/dashboard/[ws]/settings/ai/page.tsx
    - apps/web/app/dashboard/[ws]/[product]/settings/product-ai-form.tsx
    - apps/web/test/ai-settings.test.tsx
    - apps/web/test/product-ai-form.test.tsx
  modified:
    - apps/web/lib/api-server.ts
    - apps/web/app/dashboard/[ws]/settings/page.tsx
    - apps/web/app/dashboard/[ws]/settings/webhooks/page.tsx
    - apps/web/app/dashboard/[ws]/settings/api-keys/page.tsx
    - apps/web/app/dashboard/[ws]/[product]/settings/page.tsx
    - packages/types/src/tenancy.ts
    - apps/api/src/products/products.controller.ts
    - apps/api/test/products.test.ts
key-decisions:
  - "The key input is uncontrolled rather than a controlled empty string, because a controlled input renders value=\"\" in markup and the plan's no-value-attribute assertion would fail"
  - "Settings -> AI returns notFound when the AI settings read fails (for example a non-admin 403), rather than showing a blank form that looks unconfigured"
  - "Product ai input is a strict partial: unknown keys and non-boolean values are rejected with 400"
requirements-completed: [AIT-01, AIT-02]
---

# Phase 10 Plan 08: Settings -> AI and Product AI Switches Summary

Admins can configure, test and remove the workspace AI provider at Settings -> AI (the stored key is never rendered), and each product has independent AI translation and AI replies switches, on by default, that save immediately.

## Accomplishments

- **Settings -> AI.** New route mirroring the webhooks page, with an AI tab added last in the General, API Keys and Webhooks tab bars. `AiProviderForm` has base URL, model and a password key field that always starts empty and shows only the server mask as a hint. Save sends the key only when typed, then clears the input. Test connection toasts success or a mapped error and updates the last-tested time. Remove uses the existing ConfirmDialog. The privacy notice is always shown. A missing `AI_SECRETS_KEY` shows the destructive alert and disables Save.
- **Error copy.** `aiErrorMessageKey` maps provider and AI error codes to `ai.*` keys, with `ai.errUnreachable` as the fallback. Raw server messages are never displayed.
- **Product API.** `ProductDetail.ai` (`{translation, replies}`) is returned by GET and PATCH; `PATCH { ai: {...} }` maps to `ai_translation_enabled` and `ai_replies_enabled`. Existing TenantGuard and `settings:write` scope apply unchanged.
- **Product UI.** `ProductAiForm` renders two switch cards copied from the features form, saves each change immediately, reverts with `errorCopy` on failure, and links to Settings -> AI when no provider is configured (switches stay editable). The product settings page reads the workspace AI settings and treats a failed read as not configured.

## Task Commits

1. Task 1: `9fcabfd` feat(10-08): Settings -> AI page with provider form, test connection and remove
2. Task 2: `be273e7` feat(10-08): per-product AI translation and AI replies switches

## Verification

- Task 1 verify (`ai-settings`, `webhooks`, `api-keys`): 3 files, 10 tests pass. `tabAi` in all four settings pages; one `type="password"`; `getWorkspaceAi` present.
- Task 2 verify: `bun run build:packages`, API `products` + `cross-tenant` (130 tests), web `product-ai-form` pass.
- Full web suite: 45 files, 380 tests pass. Full API suite: 76 files, 977 tests pass.
- Typecheck for types, api and web exits 0. Root lint exits 0 (pre-existing warnings only).

## Deviations from Plan

**1. [Rule 1 - Bug] Uncontrolled API key input**
- **Found during:** Task 1 (writing Test 1)
- **Issue:** A controlled `value=""` input serializes `value=""`, contradicting the "no value attribute" requirement.
- **Fix:** Ref-based uncontrolled input plus a `hasKey` boolean for the Save-disabled rule. This also keeps the key out of React state entirely.
- **Files modified:** apps/web/components/ai/ai-provider-form.tsx
- **Commit:** 9fcabfd

**2. [Rule 3 - Blocking] Typecheck errors in the new code**
- `/s` regex flag is unavailable for the web tsconfig target (replaced with `[\s\S]`), and `errorCopy` needed a cast for the caught `unknown`. Fixed before committing.

**Total deviations:** 2 auto-fixed. **Impact:** none on scope.

The plan lists `ai-settings.test.tsx` Test 2 and 4 as separate cases; they are covered by "always shows the privacy notice..." and "hides test, remove and the key hint when not configured". The "Test 3" API 400 and switch-persistence cases live in `apps/api/test/products.test.ts`.

## Known Stubs

None.

## Threat Flags

None. T-10-20 (key never rendered or retained) and T-10-21 (strict boolean input, existing guards) are mitigated and tested.

## Next Phase Readiness

Ready for 10-09 and later plans. Product `ai` switches are exposed on `ProductDetail` for the runtime gating in the composer and translation UI.

## Self-Check: PASSED

- Created files exist on disk (form, page, product form, both tests).
- Commits `9fcabfd` and `be273e7` are ancestors of HEAD.
