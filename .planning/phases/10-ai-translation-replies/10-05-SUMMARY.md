---
phase: 10-ai-translation-replies
plan: "05"
subsystem: api
tags: [openai-compatible, ssrf, aes-256-gcm, nestjs, settings, vitest]
requires:
  - phase: 10-01
    provides: workspace_ai_providers table, AES-GCM secrets helper, AI_SECRETS_KEY and AI_ALLOW_PRIVATE_PROVIDER_URLS
  - phase: 10-03
    provides: AiProviderClient tracer, AiModule, fake AI provider fixture
provides:
  - OutboundHttp.post per-call options (maxBodyBytes, deadlineMs, allowPrivate) and response headers
  - Hardened AiProviderClient (256 KB / 60 s, Retry-After on 429, JSON-mode fallback, validateProviderUrl)
  - AiProviderService (getSettings, saveSettings, removeSettings, testConnection, loadRuntime)
  - AiSettingsController (GET/PUT/DELETE workspaces/:ws/ai, POST workspaces/:ws/ai/test)
  - AiProviderSettingsSchema, UpdateAiProviderInputSchema, AiTestConnectionResultSchema, AI_ERROR_CODES
affects: [10-06, 10-07, 10-08, 10-09, 10-10, 10-11]
status: complete
commits: 2
plan_head_before: 0e3e70387dd8f28444c834269cdade420b615a78
plan_head_after: 45d92b9de29c7f70c63d843571e8e7e2ac73dbf7
actuals:
  tokens: 13000
  tasks: 2
  commits: 2
tech-stack:
  added: []
  patterns:
    - "Per-call OutboundPostOptions; the webhook and push callers pass none and keep the 8192-byte / network-deadline behavior"
    - "Private-URL flag is an allow-list (10/8, 100.64/10, 127/8, 172.16/12, 192.168/16, ::1, fc00::/7 minus fd00:ec2::254); everything else stays blocked"
    - "Browser-facing settings select never reads the ciphertext; the mask is built from the stored last4"
key-files:
  created:
    - apps/api/src/ai/ai-provider.service.ts
    - apps/api/src/ai/ai-settings.controller.ts
    - packages/types/src/ai.ts
    - apps/api/test/ai-provider-client.test.ts
    - apps/api/test/ai-settings.test.ts
  modified:
    - apps/api/src/common/outbound-http.ts
    - apps/api/src/ai/provider-client.ts
    - apps/api/src/ai/ai.module.ts
    - packages/types/src/index.ts
    - apps/api/test/outbound-http.test.ts
    - apps/api/test/cross-tenant.test.ts
    - apps/api/test/automation-routes.test.ts
key-decisions:
  - "Saving a settings change resets lastTestedAt to null (the saved config is untested until Test connection runs)"
  - "configured is true only when a row exists and AI_SECRETS_KEY is set"
requirements-completed: []
requirements-advanced: [AIT-01, AIT-12]
---

# Phase 10 Plan 05: Provider Client Hardening and AI Settings API Summary

Workspace owners/admins can save, mask-read, replace, remove and test an OpenAI-compatible provider. The key is AES-256-GCM encrypted (AAD = workspaceId) and never leaves the server. The provider client now handles long answers, 429 Retry-After and providers that reject JSON mode.

## Accomplishments

- **OutboundHttp.** `post(url, headers, body, options?)` takes `maxBodyBytes`, `deadlineMs` and `allowPrivate`, and returns response `headers` for calls that pass options. `validateTarget` takes `allowPrivate`. With the flag, `http:` and private/loopback addresses are allowed; 169.254/16, fe80::/10, fd00:ec2::254 (any spelling), 0.0.0.0/8, `::` and URL credentials are always rejected. `systemOutboundNetwork.request` picks `node:http` for http URLs; address pinning is unchanged.
- **AiProviderClient.** Reads `AI_ALLOW_PRIVATE_PROVIDER_URLS` from ENV and passes `maxBodyBytes 262144` and `deadlineMs` (default 60 s) on every call. This closes the 10-03 limitation, so translations of long comments into 13 locales are no longer cut at 8 KB or 10 s. `AiProviderError.retryAfterSeconds` comes from the exported `parseRetryAfter` (delta-seconds or HTTP-date, clamped 0..86400). On HTTP 400 with `json` set it resends once without `response_format`. Errors stay fixed code strings.
- **Settings API.** `GET/PUT/DELETE /workspaces/:ws/ai` and `POST /workspaces/:ws/ai/test`, behind `TenantGuard` with the workspace taken from `CurrentTenant`. PUT is throttled 30/min and test 10/min per user. PUT with no `AI_SECRETS_KEY` is 409 `ai_secrets_key_missing`; PUT without `apiKey` keeps the existing ciphertext (400 `validation_failed` with no row); the input schema is strict. Test connection sends a 1-token chat with a 15 s deadline and returns `ok` plus the `AiProviderError` code.
- **Contracts.** `packages/types/src/ai.ts` exports the settings, input and test-result schemas and `AI_ERROR_CODES`. `ai_secrets_key_missing` was also added to `API_ERROR_CODES` so `ApiException` can carry it.
- **Inventories.** `AiSettingsController` is pinned as session-only; four `/workspaces/:ws/ai` entries are in `CROSS_TENANT_ROUTES`.

## Task Commits

1. Task 1: `2e2b9df` feat(10-05): provider client hardening and per-call outbound options
2. Task 2: `45d92b9` feat(10-05): workspace AI settings API with encrypted key and test connection

## Verification

- Task 1 verify (`outbound-http`, `ai-provider-client`, `webhook-worker`): 3 files, 60 tests pass. `grep -c allowPrivate apps/api/src/common/outbound-http.ts` is above 2.
- Task 2 verify (`ai-settings`, `cross-tenant`, `automation-routes`, `public-contract`): 4 files, 145 tests pass. `AiSettingsController` appears once in automation-routes.test.ts; `/workspaces/:ws/ai` appears 4 times in cross-tenant.test.ts.
- Full API suite: 73 files, 954 tests pass (the noisy `UnclassifiedProbeController` stack in the output is an intentional negative test).
- api, types and web typecheck exit 0. Root lint exits 0 (pre-existing warnings only, none in touched files).

## Deviations from Plan

**1. [Minor] `validateProviderUrl` is a method on `AiProviderClient`, not a free function**
- The plan asks for an exported `validateProviderUrl(raw)` that calls `outbound.validateTarget`. `OutboundHttp` is private to the client, so the method lives there and the settings service calls `this.client.validateProviderUrl`.

**2. [Minor] `OutboundResponse.headers` is optional and only set for calls that pass options**
- Existing webhook tests assert `toEqual({ statusCode, body })`, and the plan requires them to stay unchanged. Webhook and push callers pass no options, so their responses are byte-for-byte as before.

**3. [Rule 2 - Missing critical] Saving resets `lastTestedAt`**
- A stale "tested at" next to a changed URL, model or key would be misleading, so the upsert sets it to null.

**4. [Minor] `ai_secrets_key_missing` added to `API_ERROR_CODES`**
- Required by the typed `ApiException` constructor; the rest of `AI_ERROR_CODES` lives in `ai.ts` as planned.

**Total deviations:** 4 (1 Rule 2, 3 minor). **Impact:** none on the plan's behavior.

## Known Stubs

None.

## Threat Flags

None beyond the plan's register. T-10-06 (SSRF: allow-list, metadata carve-out, always-blocked ranges, tested at the OutboundHttp, client and settings layers), T-10-07 (key and ciphertext absent from every response and captured log line, asserted in ai-settings.test.ts), T-10-08 (four cross-tenant entries), T-10-10 (session-only pin) and T-10-11 (10/min throttle, 15 s deadline) are mitigated. T-10-09 relies on plan 01's AAD test.

## Self-Check: PASSED

- Created files exist: ai-provider.service.ts, ai-settings.controller.ts, packages/types/src/ai.ts, ai-provider-client.test.ts, ai-settings.test.ts.
- Commits `2e2b9df` and `45d92b9` are ancestors of HEAD.
