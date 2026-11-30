---
phase: 10-ai-translation-replies
audited: 2026-11-30
asvs_level: 1
block_on: high
threats_total: 43
threats_closed: 43
threats_open: 0
status: secured
---

# Phase 10 — Security Audit

**Verdict: SECURED.** 43/43 threats closed: 41 numbered threats, plus T-10-SC, which is a mitigation in plan 03 and an accepted risk in the other plans. The security-relevant tests pass: 234 API tests in 15 files and 38 web tests in 5 files.

Paths are relative to the repo root.

## Threat Verification

| Threat ID | Category | Sev | Disposition | Evidence |
|---|---|---|---|---|
| T-10-01 | Info disclosure (job data/logs) | high | mitigate | Job data holds ids only: `apps/api/src/ai/queue.service.ts`. The key is decrypted in-process and used only in the Authorization header (`provider-client.ts`). Logs record ids, codes and counts. |
| T-10-02 | Prompt injection | high | mitigate | User content goes only into the user message, inside `<content>`, and the system message labels it data (`prompts.ts`). Output is checked with Zod before storage (`translation.service.ts`). |
| T-10-03 | Cross-tenant (jobs) | high | mitigate | The workspace comes from the row's own join, never from the payload. The AAD is the row's workspaceId. |
| T-10-04 | XSS | medium | mitigate | Translations are rendered as a text node or PlainText (`apps/web/components/post/translation.tsx`). |
| T-10-05 | DoS (migration) | high | mitigate | `0028_flawless_black_tom.sql` recreates `search` and `posts_search_gin`. |
| T-10-06 | SSRF | critical | mitigate | `common/outbound-http.ts`: public-only block lists; metadata ranges are always blocked; https only, with http allowed only behind the flag; DNS pinned per call (rebinding closed); redirects are not followed. |
| T-10-07 | Key disclosure | critical | mitigate | The settings select never reads the ciphertext. The DTO carries only the mask and the serializer enforces it. Error messages are fixed. |
| T-10-08 | Cross-tenant (settings) | high | mitigate | `TenantGuard` + `CurrentTenant`. `cross-tenant.test.ts` covers all 6 new routes. |
| T-10-09 | Ciphertext copy | medium | mitigate | AES-256-GCM with the workspaceId as AAD (`secrets.ts`). The tag length is pinned to 16 (UF-05 fix). |
| T-10-10 | EoP (API keys) | high | mitigate | Session-only routes, pinned in `automation-routes.test.ts`. |
| T-10-11 | DoS (test endpoint) | medium | mitigate | Limited to 10/min per user, with a 15 s deadline. |
| T-10-12 | Locale tampering | low | mitigate | A strict `SupportedLocaleSchema` validates the value, and only the session user's row is updated. |
| T-10-13 | Email HTML injection | high | mitigate | Every interpolation in `email/render.ts` goes through `escapeHtml`. |
| T-10-14 | Email/push disclosure | medium | mitigate | A translation is used only when `translated_hash = content_hash`. |
| T-10-15 | Tenant starvation | high | mitigate | `localConcurrency` 4 and `groupConcurrency` 2, grouped by workspace. The sweep takes at most 500 per workspace. |
| T-10-16 | 429 loops | medium | mitigate | A 30 s minimum delay and at most 10 re-sends. Retries are capped at 8. A 429 pauses that workspace. |
| T-10-17 | Stored output tampering | high | mitigate | A Zod schema checks each kind, and every locale is required. Writes are guarded by `content_hash`. |
| T-10-18 | Job/log disclosure | high | mitigate | As in T-10-01. |
| T-10-19 | EoP (sweep/enqueue) | high | mitigate | The workspace comes from the row's join. |
| T-10-20 | Key in form | high | mitigate | Uncontrolled password field, never pre-filled, cleared after save. |
| T-10-21 | Product switches EoP | medium | mitigate | `TenantGuard` + `settings:write`, with strict boolean input. |
| T-10-22 | Roadmap internals → AI | critical | mitigate | The input schema is strict and public-only. The service imports no roadmap table. A canary test covers it. |
| T-10-23 | Cross-tenant (assist) | high | mitigate | The gate checks product and workspace. The post is looked up by productId and number, the parent comment by postId. |
| T-10-24 | Prompt injection (assist) | medium | mitigate | The prompts treat input as data. The output goes through Zod and is never auto-posted. |
| T-10-25 | Rich-text tampering | high | mitigate | The structure is copied and only the text nodes change. The result is re-validated with `RichTextDocSchema`. |
| T-10-26 | DoS/cost (assist) | medium | mitigate | 20/min per user per route. Session-only, gated, with capped max_tokens and deadlines. |
| T-10-27 | SQL/LIKE injection | high | mitigate | Bound parameters, and LIKE metacharacters are escaped (`feedback/search.ts`). |
| T-10-28 | Cross-tenant (search) | high | mitigate | Search conditions are ANDed with the product scope. |
| T-10-29 | FAQ searchText | low | accept | Uses only public text. |
| T-10-30 | CJK ILIKE DoS | low | accept | Runs only for CJK queries and is scoped to one product. The `pg_trgm` upgrade path is noted. |
| T-10-31 | Read-path disclosure | medium | mitigate | Only the viewer's locale is selected. Public schemas have no `translations` key. |
| T-10-32 | Stored XSS | high | mitigate | Every render site uses `TranslatedValue`, which renders a text node or PlainText. |
| T-10-33 | Stale content | medium | mitigate | A hash CASE guard on the read and email paths. |
| T-10-34 | Admin AI fields | low | mitigate | These fields are null/false unless the viewer is an admin. |
| T-10-35 | Roadmap request (web) | critical | mitigate | Fields are picked explicitly in `translate-with-ai.tsx`. |
| T-10-36 | Overwrite integrity | medium | mitigate | Filled tabs start unselected, and overwriting asks for confirmation. Changelog auto-save pauses while an AI draft is pending (CR-02 fix). |
| T-10-37 | Auto-post | high | mitigate | Write with AI only fills the composer. |
| T-10-38 | Draft XSS | medium | mitigate | Drafts are textarea values. Rich text is re-validated on the server. |
| T-10-39 | Secrets errors | high | mitigate | Error messages are fixed (`secrets.ts`). |
| T-10-40 | Weak crypto key | medium | mitigate | The key must be base64 that decodes to 32 bytes, and the error never echoes it. |
| T-10-41 | `msg` HTML injection | medium | mitigate | Every `msg` result used in HTML is escaped. |
| T-10-SC (03) | Supply chain | high | mitigate | Exact pins. pg-boss has no install scripts. |
| T-10-SC (others) | Supply chain | low | accept | No other manifests changed. |

## Accepted Risks Log

- **T-10-29:** FAQ `searchText` holds only public question and answer text.
- **T-10-30:** The CJK ILIKE scan is limited to one product and to CJK queries. Upgrade to `pg_trgm` if this becomes slow.
- **T-10-SC:** Plans 01, 02 and 04–11 install no packages.

## Unregistered Flags

| ID | Sev | Finding | Status |
|---|---|---|---|
| UF-01 | medium | Portal post and comment edits were unthrottled, and each edit queues a 13-locale translation. | **Fixed.** `PATCH posts/:number` and `PATCH comments/:id` are now limited to 20/min per user (`UserThrottlerGuard`). |
| UF-02 | low | Search still matches old translations after an edit (IN-01). | Open, low. The search column is refreshed on the next translation. |
| UF-03 | low | Jobs ignore product and parent-post soft deletion (IN-02). | Open, low. Wasted provider calls only, with no exposure. |
| UF-04 | low | When `AI_ALLOW_PRIVATE_PROVIDER_URLS` is on, plain http goes to public hosts and 100.64/10 is allowed. | Open, low. The flag is off by default and documented for self-hosted LLMs. |
| UF-05 | low | The GCM tag length was not pinned. | **Fixed.** `authTagLength: 16` in `decryptSecret`. |

## Notes

- **T-10-02/24 residual:** a `</content>` inside user text is not neutralised. The impact is limited to steering the translation of the poster's own content. The output is Zod-checked and rendered as text.
- **T-10-15 test gap:** the queue test checks the retry policy, not `groupConcurrency` or the job group. The code is in place.
