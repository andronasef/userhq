# Phase 10: AI Translation & Replies - Research

**Researched:** 2026-11-30
**Domain:** Postgres-backed job queue (pg-boss), OpenAI-compatible LLM calls over guarded outbound HTTP, secret encryption, multilingual full-text search, per-user locale delivery
**Confidence:** HIGH for codebase facts and pg-boss API; MEDIUM for provider portability and queue tuning

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Provider integration
- **D-01:** One provider per **workspace**: base URL, API key, model, plus a "Test connection" button. It must work with any OpenAI-compatible `/chat/completions` endpoint (OpenAI, OpenRouter, Groq, local Ollama/LM Studio and so on). It is configured on a new workspace settings page (**Settings → AI**) that follows the existing `settings/webhooks/` page pattern. Workspace owners/admins only.
- **D-02:** The API key is stored **encrypted in the DB** with AES-256-GCM. The master key comes from a new ENV variable (for example `AI_SECRETS_KEY`). The provider key is never stored in ENV. It is never returned to the browser; responses show a mask only (`sk-…abcd`), and replacing the key requires typing a new one. The key must not appear in logs or error messages.
- **D-03:** Each product has two independent switches, **AI translation** and **AI replies**. Both default **on**; they take effect only when the workspace has a provider configured. They go in product settings.

#### Auto-translation of user content
- **D-04:** Scope: post `title` + `description`, and all comments, including admin replies (which are comments with `isAdmin=true`).
- **D-05:** **Targets = all platform UI locales** (`SUPPORTED_LOCALES`, currently 13), regardless of the product's `enabledLocales`. The owner was explicit that a product's enabled locales exist for the editor (manual changelog/FAQ translations), while every platform language is available to every reader. **Source = any language**, detected by the model.
- **D-06:** Translate **by meaning, not literally**. Preserve markdown, links, @mentions, code and product names.
- **D-07:** Use a **real Postgres-backed job queue**, not a hand-rolled `setInterval`: **pg-boss**, unless research finds a blocking incompatibility with Node 24 / pg 8 / the Bun isolated linker. If it does, pick the nearest Postgres-only queue and record why. Do not add Redis. Enqueue on create and on edit.
- **D-08:** Per-workspace throttling so one tenant's backlog cannot exhaust its own provider limits or starve other tenants. Honor 429 and `Retry-After`. Retry with exponential backoff. A provider failure never blocks or slows a user action, and the original text shows until the translation is ready.
- **D-09:** **Staleness by source hash.** Store a hash of the translated source text. When content is edited and the hash changes, existing translations are stale and must be re-queued. Stale translations should not be shown as current.
- **D-10:** A **reconciliation sweep every 12 hours**, as a pg-boss cron or schedule. It finds content with missing or stale translations (for example, enqueue failed, a job died, the content was edited, the provider was down) and re-queues it, throttled. This same sweep is the **backfill** for content that predates the feature. The owner explicitly wants the backfill.
- **D-11:** Display: the portal and the dashboard show each item in the viewer's current locale, with a subtle "Translated from {language} · Show original" toggle. Admins also see a notice when the source language is **not** among the product's enabled locales.
- **D-12:** A product with AI translation off, or a workspace with no provider, enqueues nothing new. Existing stored translations may still be shown.

#### AI replies
- **D-13:** The admin reply composer gets "✨ Write with AI", in both the dashboard and the portal when the user is an admin. The admin types notes or a draft in any language or style. The AI writes a polished reply **in the language of the item being answered**: the comment's detected source locale when replying to a comment, the post's when replying to the post. Context: post title/description and the parent comment.
- **D-14:** The result **fills the composer for review and editing. It never auto-posts.** Once posted, it is a normal comment and is auto-translated like any other.

#### Editor translation (changelog, FAQ, roadmap)
- **D-15:** The existing locale-tab editors (`apps/web/components/entry-locale-tabs.tsx`) for changelog, FAQ and roadmap get "✨ Translate with AI". The admin picks target locales from the product's enabled locales, and the source is the entry's `sourceLocale` content. Results fill the tabs as **drafts** and save only through the normal save. Existing manual translations are not overwritten unless the admin selects that locale. On roadmap items, only **public** fields are sent or translated; internal fields never reach the AI (core privacy constraint).

#### User language
- **D-16:** Add a **stored per-user language preference** in account settings (`apps/web/app/(app)/account/language-preference.tsx` today only sets the `userhq_locale` cookie). Keep the cookie in sync with it. Default it from the cookie or Accept-Language.
- **D-17:** Emails (`apps/api/src/email/*`) and push notifications (`apps/api/src/push/*`) are rendered in the recipient's stored language, with post/comment content in that language's translation when one is available and the original otherwise.

#### Search
- **D-18:** Post search and FAQ search match the original **and** stored translations, so a query in any supported language finds content. The current post search is an English-only tsvector (`to_tsvector('english', …)`), so research picks the approach (for example a `simple`-config tsvector over the original plus translations).

#### Process
- **D-19:** Planning, research and verification run on Opus; execution runs on Sonnet (`.planning/config.json` `models`).
- **D-20:** Phases 7, 8 and 9 (appearance, workspace-dashboard, admin-api; partially-built directories that are not in ROADMAP) are **out of scope**. Do not modify or redo them.

### Claude's Discretion
- Schema shape. The suggested direction reuses the existing pattern of `sourceLocale` + `translations jsonb Record<locale,{…}>` plus `localize()` from changelog/FAQ/roadmap, adding a source hash and per-locale metadata. A side table is also acceptable if research shows it is better for staleness, sweep and search.
- The prompt design and output format (JSON response with detected locale + per-locale fields). Whether to translate all 13 locales in one call or in chunks.
- The exact throttle numbers, and the job batching and dedupe keys.

### Deferred Ideas (OUT OF SCOPE)
- Migrating the existing email/push/webhook workers onto pg-boss.
- Per-workspace usage/cost dashboards and token budgets.
- Translating workspace/product names, tags, categories and status labels.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| AIT-01 | Each workspace configures one OpenAI-compatible provider (base URL, API key, model) with a connection test. The key is stored encrypted at rest (AES-256-GCM, master key from ENV), never in ENV itself, and never returned to the browser (masked only). | `workspace_ai_providers` table; `apps/api/src/ai/secrets.ts` (node:crypto GCM envelope); `AI_SECRETS_KEY` in `apps/api/src/env.ts`; `AiSettingsController` at `workspaces/:ws/ai`; test-connection = 1-token chat call through `OutboundHttp`; Pattern 4, Pitfalls 3/4/9 |
| AIT-02 | Each product has two independent switches, "AI translation" and "AI replies", on by default once the workspace provider is configured. | `products.ai_translation_enabled` / `ai_replies_enabled` boolean default true; extend `UpdateProductInputSchema` with a separate `ai` object (not `ProductFeaturesSchema`); product settings form |
| AIT-03 | New and edited posts and comments, including admin replies, are queued in a durable Postgres-backed queue. Workers throttle per workspace, honor 429/Retry-After, retry with backoff. | pg-boss 12.40.0 queue `ai-translate` (policy `stately`, `singletonKey`, `group.id = workspaceId`, `groupConcurrency`); post-commit enqueue in `posts.service.ts` / `comments.service.ts`; Pattern 1/2, Pitfalls 1/2/5 |
| AIT-04 | The model detects the source language and translates by meaning into all 13 `SUPPORTED_LOCALES`. | One JSON-output chat call per item (13 locales), chunked by size; Zod-validated output; Pattern 3 |
| AIT-05 | 12-hour reconciliation sweep re-queues missing/stale content; same sweep backfills. | `boss.schedule('ai-translate-sweep', '0 */12 * * *')`; generated `content_hash` column vs stored `translated_hash`; per-workspace cap; Pattern 2 |
| AIT-06 | Portal and dashboard show posts/comments in viewer locale with "Translated from X · Show original"; original until ready. | DTO adds `sourceLocale` + `translation` (only when hash current); viewer locale resolver not filtered by `enabledLocales`; web toggle component; Pattern 5, Pitfall 6 |
| AIT-07 | Admins see a notice when content is outside the product's enabled locales. | Admin-only DTO flag (`sourceOutsideEnabledLocales`) or computed client-side from `sourceLocale` + product locales on admin views |
| AIT-08 | "Write with AI" turns admin notes into a reply in the language of the comment/post, with context; fills composer, never auto-posts. | `POST workspaces/:ws/products/:product/ai/reply` (stateless, synchronous, returns `{ body, locale }`); server reads context tenant-scoped; Pattern 6 |
| AIT-09 | "Translate with AI" fills selected locale tabs as drafts; never overwrites without selection; never sends internal roadmap fields. | `POST workspaces/:ws/products/:product/ai/translate-entry` with strict per-kind Zod input; ProseMirror text-node extraction; roadmap kind accepts only `publicTitle`/`publicDescription`; Pattern 7 |
| AIT-10 | Stored per-user language preference synced with cookie; emails and push in that language with translated content. | `user.locale` column; `/account/preferences` accepts `locale`; email worker renders by recipient locale with server-side string table; push composed with recipient locale; Pitfall 8 |
| AIT-11 | Search finds posts and FAQ content by original or stored translation. | Generated `search` column adds `simple` config + `jsonb_to_tsvector('simple', translations, '["string"]')` (spiked OK on PG18); CJK ILIKE fallback; FAQ `searchText` in DTO; Pattern 8, Pitfall 7 |
| AIT-12 | Tenant isolation, key-secrecy, public-response privacy, queue retry/staleness tests. | Extend `cross-tenant.test.ts`, `automation-routes.test.ts`, `public-contract.test.ts`; new `ai-secrets.test.ts`, `ai-translate-queue.test.ts`, `ai-entry-translate.test.ts` (roadmap internal-field canary); fake provider via `startReceiver` |
</phase_requirements>

## Project Constraints (from CLAUDE.md)

- Bun 1.4.2 for installs/workspaces/scripts; **Node 24 runs the API**. No `bun --bun`, no `bun test` for Nest code. Vitest on Node.
- NestJS 12 with Standard Schema + Zod 4: `@Body({ schema })`, `StandardSchemaSerializerInterceptor` + `@SerializeOptions({ schema })` on every public handler. No class-validator, no nestjs-zod.
- Drizzle 0.45.3 + drizzle-kit 0.31.11 + `pg` 8.23.1. Migrations generated at dev time and committed under `packages/db/migrations/`; applied at boot under the advisory lock. drizzle-kit not shipped in prod.
- **Public DTOs use explicit `select()` column maps and hand-written `Public*` Zod schemas.** Never `drizzle-zod`-derived or RQB exclusion-mode schemas for public responses.
- **Tenant isolation:** every query scoped by product/workspace, enforced by guards, covered by a cross-tenant test suite that grows with each feature.
- **Privacy:** internal roadmap fields must be unreachable from any public endpoint — and (D-15) from the AI provider.
- `apps/web` may not import `@userhq/db`, `drizzle-orm`, `pg`, `sharp`, `better-auth` (except `better-auth/react`/`better-auth/cookies`).
- Never commit secrets/`.env`. Conventional commits. Update `CHANGELOG.md` on meaningful changes. Ask before destructive actions.
- GSD workflow enforcement: edits happen inside `/gsd-execute-phase`.
- Phases 07/08/09 out of scope (D-20).

## Summary

pg-boss has **no blocking incompatibility** with this stack: v12.40.0 is ESM, needs Node `>=22.12.0`, depends on `pg ^8.23.1` (exactly the workspace pin), manages its own `pgboss` schema under its own transactional advisory lock, and so never collides with Drizzle's migrator (`MIGRATION_LOCK_KEY = 727001`) or drizzle-kit snapshots. It has one non-obvious requirement: `@opentelemetry/api ^1.9.0` is a **required** peer (statically imported by `dist/telemetry.js`); add `@opentelemetry/api@1.10.0` to `apps/api` explicitly so the Bun isolated linker resolves it. Its `stately` policy + `singletonKey` gives per-entity dedupe, and `group: { id: workspaceId }` + `groupConcurrency` gives cross-node per-workspace fairness without hand-rolled throttle tables. [VERIFIED: npm registry + node_modules dist inspected in prior session]

The biggest integration risks are **in this repo, not in libraries**: (1) `OutboundHttp` caps response bodies at 8192 bytes, returns no headers (so no `Retry-After`), and uses a 10 s deadline — an LLM call needs ~64 KB+, header access and ~60 s; it must be extended, not bypassed, because it is the SSRF guard. (2) The SSRF guard blocks private ranges, which conflicts with D-01's "local Ollama/LM Studio" — gate that behind an explicit self-host env flag. (3) Edit forms, slugs and email links all use the original `title`/`body`; translations must be **added beside** originals in DTOs, never substituted. (4) Push payloads are composed at enqueue time inside the comment transaction, before any translation exists. (5) Two inventory tests (`automation-routes.test.ts`, `public-contract.test.ts`) fail on any new route that is not classified.

Search: a `simple`-config tsvector built from the original plus `jsonb_to_tsvector('simple', translations, '["string"]')` works as a STORED generated column on Postgres 18 (spiked in the dev container this session). CJK text is not word-segmented by any built-in config, so CJK queries need an `ILIKE` fallback.

**Primary recommendation:** Add pg-boss 12.40.0 (+ `@opentelemetry/api` 1.10.0) to `apps/api`, store translations as `translations jsonb` + `source_locale` + `translated_hash` columns on `posts`/`comments` with a generated `content_hash`, run one `ai-translate` stately queue grouped by workspace plus a 12 h `ai-translate-sweep` schedule, and route every provider call through an extended `OutboundHttp`.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Provider config + key encryption | API / Backend | Database | Key only ever decrypted in API memory; web sees mask |
| Test connection | API / Backend | — | Outbound call must pass SSRF guard; key never in browser |
| Enqueue on create/edit | API / Backend | Database (pgboss schema) | Post-commit in services that own writes |
| Translation worker + sweep | API / Backend | Database | pg-boss workers in the API process |
| Staleness detection | Database | API | Generated `content_hash` column; SQL comparison |
| Pick viewer translation | API / Backend | — | Only the viewer's locale and only if current leaves the API |
| "Translated from X · Show original" toggle | Browser / Client | Frontend Server (RSC) | RSC renders translation by default; client toggles original |
| Write with AI / Translate with AI | API / Backend | Browser (fills composer/tabs) | Context read server-side; roadmap internals structurally excluded |
| User locale preference | Database (`user.locale`) | Browser (cookie sync) | Server needs it for email/push with no request context |
| Multilingual search | Database | API | Generated tsvector + GIN index |
| FAQ search | Browser / Client | API (adds `searchText`) | FAQ search is already client-side substring |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| pg-boss | 12.40.0 (pin exact; `exact = true` in `bunfig.toml` does this) | Durable Postgres job queue, retries/backoff, cron, singleton/stately dedupe, group concurrency | Locked by D-07; Postgres-only, no Redis; 4.8M weekly downloads, MIT [VERIFIED: npm registry; legitimacy seam] |
| @opentelemetry/api | 1.10.0 | Required peer of pg-boss | pg-boss `peerDependencies` has it with no `peerDependenciesMeta.optional`; `dist/manager.js` → `dist/telemetry.js` imports it statically [VERIFIED: npm registry + dist inspected]. Already in `bun.lock` transitively at 1.10.0 |
| node:crypto | Node 24 built-in | AES-256-GCM (`createCipheriv('aes-256-gcm')`), `createHash('sha256')` | Stdlib; no dependency [CITED: nodejs.org/api/crypto.html] |
| Existing `OutboundHttp` | in-repo | All provider HTTP calls (SSRF-pinned) | Already the outbound trust boundary for webhooks |

### Supporting (already installed)
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| zod | 4.6.5 | Validate model JSON output, AI endpoint inputs, provider settings | Every boundary |
| @nestjs/throttler | 6.7.1 | Per-user throttle on AI endpoints (`UserThrottlerGuard` + `@Throttle`) | Write with AI, Translate with AI, Test connection |
| drizzle-orm | 0.45.3 | Schema + queries | New columns/table |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| pg-boss | graphile-worker | Also Postgres-only, but D-07 locks pg-boss and no blocker exists |
| `fetch` | `openai` SDK | Adds a dependency and its own HTTP stack that bypasses the SSRF-pinned `OutboundHttp`. Rejected |
| jsonb columns on posts/comments | side table `content_translations(entity, id, locale, …)` | Side table gives per-locale rows but needs joins on every board read and a separate search path. Columns match the existing changelog/FAQ/roadmap pattern and keep search a single generated column. Use columns |

**Installation:**
```bash
bun add --filter @userhq/api pg-boss@12.40.0 @opentelemetry/api@1.10.0
```

**Version verification:** `npm view pg-boss version` → `12.40.0` (published 2026-11-25); `npm view @opentelemetry/api version` → `1.10.0` (2026-10-20). [VERIFIED: npm registry, this session]

## Package Legitimacy Audit

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| pg-boss | npm | Package ~10 yrs; **this release 5 days** | 4,822,167/wk | github.com/timgit/pg-boss | [SUS] (reason: `too-new` — release age only) | Flagged — planner must add checkpoint |
| @opentelemetry/api | npm | ~7 yrs; release 41 days | 145,165,027/wk | github.com/open-telemetry/opentelemetry-js | [OK] | Approved |

Neither has a `postinstall` script (seam `postinstall: null`). No new entry in root `trustedDependencies` is needed.

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** `pg-boss` [WARNING: flagged as suspicious — verify before using.] The flag is only release recency (12.40.0 is 5 days old). The planner inserts a `checkpoint:human-verify` before install. Fallback if the owner prefers an aged release: `12.38.2` (2026-11-10) — but the API surface above (`groupConcurrency`, `group.tier`) was read from the 12.40.0 dist; re-check `dist/types.d.ts` if pinning older.

## Architecture Patterns

### System Architecture Diagram

```
 Portal/Dashboard user ──POST post/comment──▶ PostsService / CommentsService
                                               │ (db.transaction: insert/update row)
                                               │ commit
                                               ▼
                                  AiTranslationService.enqueue(kind,id,workspaceId)
                                  ├─ product.ai_translation_enabled? provider configured? ── no ─▶ skip (D-12)
                                  └─ boss.send('ai-translate', {kind,id}, {singletonKey, group:{id:ws}})
                                               │ (errors caught + logged; user request already done)
                                               ▼
   pgboss schema (Postgres) ◀──────── 12h cron 'ai-translate-sweep' ── finds content_hash ≠ translated_hash
                                               │                       or missing, per-workspace capped, enqueues
                                               ▼
                          boss.work('ai-translate', {groupConcurrency, localConcurrency})
                                               │ load row (current text) + provider (decrypt key)
                                               │ already current? → complete
                                               ▼
                          AiClient.chat() ── OutboundHttp (https, public IP pinned, 60s, 256KB) ──▶ Provider /chat/completions
                                               │ 429 → re-send with startAfter = Retry-After, complete
                                               │ 5xx/timeout → throw → pg-boss retry w/ backoff
                                               ▼
                          Zod-validate JSON → UPDATE row SET translations, source_locale, translated_hash = <hash used>
                                               WHERE content_hash = <hash used>   (edit-race guard)

 Reader ──GET board/post──▶ API resolves viewer locale (?lang → cookie → user.locale → Accept-Language)
                            selects translations->locale only if translated_hash = content_hash
                            DTO: original + {sourceLocale, translation|null} ──▶ RSC renders translation, toggle to original
```

### Recommended Project Structure
```
apps/api/src/ai/
├── ai.module.ts               # providers below; imported by AppModule
├── secrets.ts                 # encrypt/decrypt/mask (node:crypto)
├── ai-provider.service.ts     # load/save workspace provider, decrypt key in memory
├── ai-client.ts               # chat(provider, messages, opts) over OutboundHttp; parse/validate JSON
├── prompts.ts                 # system prompts for translate / reply / entry-translate
├── queue.service.ts           # PgBoss lifecycle (start/stop), createQueue, schedule
├── translation.service.ts     # enqueue(), handleJob(), sweep()
├── ai-settings.controller.ts  # workspaces/:ws/ai (GET/PUT/DELETE/test) — session-only
└── ai-assist.controller.ts    # workspaces/:ws/products/:product/ai/{reply,translate-entry}
packages/db/src/schema/ai.ts   # workspaceAiProviders
packages/types/src/ai.ts       # Zod contracts
apps/api/src/feedback/search.ts# extend with multilingual where/rank helpers
```

### Pattern 1: pg-boss lifecycle as a Nest provider
**What:** One `PgBoss` instance with its own small pool, started on bootstrap, stopped gracefully on shutdown. Workers not started under `NODE_ENV === "test"` (mirrors `EmailWorker.onApplicationBootstrap` which checks `this.env.NODE_ENV !== "test"` [VERIFIED: apps/api/src/email/worker.ts:45-56]).
**Example:**
```typescript
// Source: pg-boss 12.40.0 dist/types.d.ts (ConstructorOptions, Queue, WorkOptions) — inspected in node_modules
import { PgBoss } from "pg-boss";

@Injectable()
export class QueueService implements OnApplicationBootstrap, OnApplicationShutdown {
  readonly boss: PgBoss;
  constructor(@Inject(ENV) private readonly env: Env) {
    this.boss = new PgBoss({
      connectionString: env.DATABASE_URL,
      max: 4,
      application_name: "userhq-pgboss",
    });
    this.boss.on("error", (err) => this.logger.error(`pg-boss: ${err.message}`)); // unhandled 'error' crashes Node
  }
  async onApplicationBootstrap() {
    if (this.env.NODE_ENV === "test") return; // tests start boss explicitly
    await this.boss.start();
    await this.boss.createQueue("ai-translate", {
      policy: "stately", retryLimit: 8, retryDelay: 30, retryBackoff: true,
      retryDelayMax: 3600, expireInSeconds: 300, deleteAfterSeconds: 7 * 86400,
    });
    await this.boss.createQueue("ai-translate-sweep", { policy: "singleton" });
    await this.boss.schedule("ai-translate-sweep", "0 */12 * * *", {}, { tz: "UTC" });
    await this.boss.work("ai-translate", { localConcurrency: 4, groupConcurrency: 2 }, (jobs) => this.translation.handle(jobs));
    await this.boss.work("ai-translate-sweep", {}, () => this.translation.sweep());
  }
  async onApplicationShutdown() { await this.boss.stop({ graceful: true, timeout: 20_000 }); }
}
```
`createQueue` is idempotent per name in v10+ [ASSUMED — confirm by calling twice in the queue test]. DB URL env var [VERIFIED: apps/api/src/env.ts:12 `DATABASE_URL: z.string().min(1),`].

### Pattern 2: Enqueue post-commit, dedupe, fair per workspace
```typescript
// after the transaction resolves — never inside it (job must not run before the row commits)
async enqueue(kind: "post" | "comment", id: string, workspaceId: string) {
  try {
    await this.queue.boss.send("ai-translate", { kind, id }, {
      singletonKey: `${kind}:${id}`,   // stately: ≤1 queued + ≤1 active per entity
      group: { id: workspaceId },      // groupConcurrency caps active jobs per workspace across nodes
    });
  } catch (err) {
    this.logger.warn(`ai-translate enqueue failed for ${kind}:${id}`); // sweep repairs it (D-10)
  }
}
```
- Payload holds **ids only**; the handler always reads the current row, so a late job never translates stale text.
- `send` returns `null` when deduped — expected, not an error [VERIFIED: pg-boss dist types, prior session].
- Sweep: one SQL per entity kind joining `products` (`ai_translation_enabled`, not deleted) and `workspace_ai_providers` (configured), `WHERE translated_hash IS DISTINCT FROM content_hash`, `ORDER BY created_at DESC`, `LIMIT 500` per workspace (window function), then `boss.insert`/`send` each. Order newest first so fresh content wins over backfill. [ASSUMED numbers — tune]

### Pattern 3: Translation call — one JSON response, all 13 locales
- System prompt: translate by meaning, keep markdown/links/@mentions/code/product names verbatim, detect source language as one of the 13 codes or BCP-47 otherwise, return **only** a JSON object `{"sourceLocale": "...", "translations": {"en": {...}, ...}}`.
- Output schema validated with Zod (`z.record(SupportedLocaleSchema, ...)`); missing locales → retry once for the missing subset, then store what is valid.
- Chunking: posts/comments ≤ ~1,500 chars → single call; longer → split targets into 3 calls of ~4-5 locales. Output tokens ≈ input × 13 × ~1.3 (CJK/Hindi expansion) [ASSUMED]; set `max_tokens` from that estimate.
- `response_format: { type: "json_object" }` is not universal across OpenAI-compatible servers [ASSUMED]: send it, and on HTTP 400 retry once without it; always parse tolerantly (strip ```json fences, take outermost `{…}`).
- The source locale's own entry: skip storing a translation for `sourceLocale` (reader sees original). If detected source is not one of 13 (e.g. Swahili), store it as-is in `source_locale`; all 13 are targets.
- Write guard: `UPDATE ... SET translations=$t, source_locale=$s, translated_hash=$h WHERE id=$id AND content_hash=$h` — 0 rows means the content was edited mid-call; the edit already enqueued a new job.

### Pattern 4: Secrets envelope
```typescript
// Source: Node crypto docs (aes-256-gcm, 12-byte IV, getAuthTag)
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
export function encryptSecret(key: Buffer, plaintext: string, aad: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(plaintext, "utf8"), c.final()]);
  return `v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${ct.toString("base64")}`;
}
export function decryptSecret(key: Buffer, envelope: string, aad: string): string {
  const [v, iv, tag, ct] = envelope.split(":");
  if (v !== "v1") throw new Error("unsupported secret envelope");
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
  d.setAAD(Buffer.from(aad)); d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
}
```
- AAD = `workspaceId` so a ciphertext copied to another workspace row fails to decrypt.
- Store `api_key_last4 text` beside the ciphertext so the mask (`sk-…abcd`) never requires decryption.
- `AI_SECRETS_KEY`: base64, must decode to exactly 32 bytes; validate in `EnvSchema` with the existing `emptyToUndefined` preprocess [VERIFIED: apps/api/src/env.ts:3 `const emptyToUndefined = (val: unknown) =>`]. Optional in the schema; when absent, `PUT /workspaces/:ws/ai` returns a clear `ai_secrets_key_missing` error and the AI features report "not configured". Add it to the `.env.example` (no value) and to the env literal in `apps/api/test/support/test-app.ts`.

### Pattern 5: Read path — original + current translation
- DTO change (`packages/types/src/feedback.ts`): keep `title`, `description`, `body` as originals; add `sourceLocale: string | null` and `translation: { locale, title, description } | null` (comments: `{ locale, body } | null`). Edit forms, `postSlug(title)`, canonical URLs and email links keep using originals.
- Query: select only the viewer's locale, only when current:
```sql
CASE WHEN posts.translated_hash = posts.content_hash AND posts.source_locale IS DISTINCT FROM $locale
     THEN posts.translations -> $locale END AS translation
```
  Use Drizzle `sql<...>` inside the explicit `select()` map. Never select the whole `translations` column on public paths (payload ×13).
- Viewer locale for posts/comments is **not** filtered by `enabledLocales` (D-05), unlike `pickContentLocale` used by `PortalGuard`. Add a resolver: `?lang` → `userhq_locale` cookie (`LOCALE_COOKIE_NAME = "userhq_locale"` [VERIFIED: apps/web/lib/i18n/index.ts:14]) → `user.locale` → `Accept-Language` → `en`, normalized with `normalizeLocale`. `apiServer` already forwards the cookie header, so posts fetches need no `?lang`.
- Admin notice (AIT-07): on admin views, `sourceLocale && !product.locales.enabledLocales.includes(sourceLocale)`.

### Pattern 6: Write with AI (AIT-08)
`POST workspaces/:ws/products/:product/ai/reply` body `{ postNumber: number, parentCommentId?: uuid, notes: string(1..4000) }` → `{ body: string, locale: string | null }`.
- Server loads post (+ parent comment) **by tenant-scoped query** — never trusts client-sent context.
- Target locale = parent comment `source_locale` ?? post `source_locale`; if null (not detected yet), prompt: "reply in the language of the message being answered".
- Gate: `products.ai_replies_enabled` and provider configured, else 409 `ai_not_configured`. `@Throttle({ default: { limit: 20, ttl: 60_000 } })` + `UserThrottlerGuard`.
- The portal admin composer calls the same dashboard route (same-origin cookie; TenantGuard confirms membership). No new `portal/*` route → no `public-contract.test.ts` classification needed.

### Pattern 7: Translate with AI in editors (AIT-09)
`POST workspaces/:ws/products/:product/ai/translate-entry` with a discriminated union, each `.strict()`:
```typescript
z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("changelog"), sourceLocale, targets, fields: z.object({ title, summary, content: RichTextDocSchema }).strict() }).strict(),
  z.object({ kind: z.literal("faq"), sourceLocale, targets, fields: z.object({ question, answer: RichTextDocSchema }).strict() }).strict(),
  z.object({ kind: z.literal("roadmap"), sourceLocale, targets, fields: z.object({ publicTitle, publicDescription }).strict() }).strict(),
])
```
- `.strict()` makes a request carrying `internalTitle`/`internalNotes` a 400, so internals cannot reach the prompt even if the client misbehaves. Better still: for roadmap, ignore client fields and read `publicTitle`/`publicDescription` from `roadmapItems` by id (never join `roadmapItemInternals`). Use the server-read variant when an `id` exists; client fields only for unsaved drafts.
- `targets` ⊆ product `enabledLocales` minus `sourceLocale`; validated server-side.
- ProseMirror (`content`, `answer`): walk the doc, collect `text` node strings into an array, send the array, require an equal-length array back, write texts back in order, re-validate with `RichTextDocSchema`. Marks, links, images untouched by construction.
- Web: results go into each editor's existing `translations` state for the selected tabs only; save goes through the normal save endpoint. A confirm when a selected tab already has content.

### Pattern 8: Multilingual post search (AIT-11)
Spiked this session on the dev `postgres:18` container — generated column accepted, and German/Arabic/Japanese-prefix queries matched:
```sql
search tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('english', title), 'A') || setweight(to_tsvector('simple', title), 'A')
  || setweight(to_tsvector('english', coalesce(description,'')), 'B') || setweight(to_tsvector('simple', coalesce(description,'')), 'B')
  || setweight(jsonb_to_tsvector('simple', translations, '["string"]'), 'C')) STORED
```
Query: `search @@ (to_tsquery('english', $q) || to_tsquery('simple', $q))`, same for `ts_rank`. Put this in `apps/api/src/feedback/search.ts` as `postSearchMatch(q)` / `postSearchRank(q)` and replace the 3 call sites: `posts.service.ts:455,464`, `workspace-feedback.service.ts:93`, `moderation.service.ts:288,297` (each currently `` sql`${posts.search} @@ to_tsquery('english', ${tsQuery})` `` [VERIFIED: grep + read this session]).
- Current definition to replace [VERIFIED: packages/db/src/schema/feedback.ts:72-77]: `` sql`setweight(to_tsvector('english', ${posts.title}), 'A') || setweight(to_tsvector('english', coalesce(${posts.description}, '')), 'B')` ``; index `index("posts_search_gin").using("gin", t.search)` (L103).
- FAQ (client-side substring in `faq-portal.tsx`): add `searchText: string` to `PublicFaqQuestionSchema` = original question + answer text + all stored translations' text, lower-cased; the client filters on it.

### Anti-Patterns to Avoid
- **Enqueue inside the DB transaction** with pg-boss's own pool: the job can run before commit and see no row, or survive a rolled-back write. Enqueue after commit; sweep covers crashes in between.
- **Replacing `title`/`body` with the translation in DTOs:** breaks edit forms (admin would save a translation as the original), slugs and the "Show original" toggle.
- **Selecting the whole `translations` jsonb on board lists:** 13× payload on every row.
- **A second HTTP client for the provider:** bypasses SSRF pinning.
- **Persisting decrypted keys** in job payloads, logs, or error `cause`. Job data = ids only.
- **Calling the provider from a request handler for auto-translation:** violates D-08. Only the two interactive AI assists are synchronous.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Job retries, backoff, cron, dedupe, fairness | another `setInterval` + `SKIP LOCKED` loop | pg-boss queue options (`stately`, `singletonKey`, `group`, `retryBackoff`, `schedule`) | D-07; jitter, expiry, dead jobs, multi-node cron locking already solved |
| Encryption | custom XOR/CBC + HMAC | `node:crypto` `aes-256-gcm` | Authenticated encryption in stdlib |
| JSON tokenization of translations for search | trigger maintaining a text column | `jsonb_to_tsvector` in the generated column | Immutable, spiked OK |
| Outbound SSRF protection | new fetch wrapper | extend `OutboundHttp` | Already pins resolved public IPs, https-only |
| Locale names in "Translated from X" | own list | `LOCALE_CATALOG` + `Intl.DisplayNames` for non-13 codes | Covers any detected language |

**Key insight:** Every hard part here (queue semantics, SSRF, crypto, tsvector) already has an implementation either in pg-boss, Node, Postgres, or this repo. New code is glue plus prompts.

## Common Pitfalls

### Pitfall 1: `OutboundHttp` is too small for LLM calls
**What goes wrong:** responses truncated at 8192 bytes (`const part = bytes.subarray(0, 8192 - size);` [VERIFIED: apps/api/src/common/outbound-http.ts:100]); `deadlineMs: 10_000` (L21) times out long generations; `post()` returns `{ statusCode, body }` with no headers, so `Retry-After` is invisible.
**How to avoid:** add per-call options `{ maxBodyBytes, deadlineMs }` and return `headers` (at least `retry-after`). Defaults unchanged so webhooks are unaffected. AI: 262144 bytes, 60_000 ms (90_000 for entry translate).
**Warning signs:** `JSON.parse` failures only on long posts.

### Pitfall 2: 429 handling via throw defeats Retry-After
**What goes wrong:** throwing on 429 lets pg-boss use its own backoff, ignoring `Retry-After`.
**How to avoid:** on 429, `boss.send('ai-translate', data, { singletonKey, group, startAfter: retryAfterSeconds })` then return normally (completes current job). Cap re-sends with `data.rateLimitedCount ≤ 10`. Note: with `stately`, the new queued job is allowed while the current one is active (one queued + one active). Also apply a 30 s minimum. Other failures → throw → pg-boss retry (`retryLimit 8`, `retryDelay 30`, `retryBackoff`, `retryDelayMax 3600`).

### Pitfall 3: SSRF guard vs local Ollama/LM Studio (D-01)
**What goes wrong:** `OutboundHttp` rejects private/loopback IPs (127/8, 10/8, 172.16/12, 192.168/16, 169.254/16, 100.64/10) and non-https; `http://localhost:11434/v1` fails.
**How to avoid:** add `AI_ALLOW_PRIVATE_PROVIDER_URLS` env (default false) that, for AI calls only, allows http and private ranges. Document it as a self-host option. Keep 169.254.169.254 (cloud metadata, Oracle Cloud included) blocked even when the flag is on. Hosted multi-tenant default stays deny. [ASSUMED — owner confirmation needed]

### Pitfall 4: Key leakage through errors
**What goes wrong:** provider 401 bodies sometimes echo a key prefix; Node errors may include request headers.
**How to avoid:** never include provider response bodies in thrown messages; map to codes (`provider_auth_failed`, `provider_rate_limited`, `provider_unreachable`, `provider_bad_output`); `redact(text, key)` replaceAll on anything logged (same as `EmailWorker` redacts SMTP creds [VERIFIED: apps/api/src/email/worker.ts:333-340]). Test: a fake provider echoing the key in its 401 body; assert key absent from response, job `output`, and captured logs.

### Pitfall 5: pg-boss in tests
**What goes wrong:** each test DB (`createTestDatabase()` makes `userhq_test_<hex>`) needs the `pgboss` schema; starting boss in every test file slows the suite and leaks timers.
**How to avoid:** `QueueService` does not start under `NODE_ENV=test`. Unit-ish tests call `translation.handle([job])` / `translation.sweep()` directly with a stubbed `queue.send`. One queue integration test calls `boss.start()` against its test DB, sends, and uses `boss.drain('ai-translate', { timeoutSeconds: 20 })` (returns `{processed, failed, timedOut}`), then `boss.stop({ close: true })`.

### Pitfall 6: `pickContentLocale` filters to enabled locales
`PortalGuard` sets `locale = pickContentLocale(locales, req.query.lang)`, which drops locales the product has not enabled. Using it for posts would show an Arabic reader the English original on an `[en]`-only product — violating D-05. Use a separate resolver for UGC.

### Pitfall 7: CJK search
Spiked: `to_tsvector('simple','添加深色模式') @@ to_tsquery('simple','深色:*')` → **false**; `ダークモードを追加` vs `モード:*` → **false**. No built-in config segments CJK. Fallback: if the query contains Han/Hiragana/Katakana/Hangul characters, OR an `ILIKE` predicate on `title`, `description`, `translations::text`, scoped to the product (already a small set per tenant). `ponytail:` note: sequential scan per product; add `pg_trgm` GIN if boards grow large.

### Pitfall 8: Push composed before translations exist
`push.service.ts` composes title/body at enqueue inside the comment transaction. Fix: localize the fixed strings ("New reply", "{actor} replied") per recipient `user.locale`, and for the content snippet use the post's translation only if already current (titles usually are), else original — allowed by D-17. Email renders at send time (`renderCommentEmail` in the worker, batched later), so emails will usually have current translations: select `translations`, `translated_hash`, `content_hash` for posts/comments in the worker query and pick by recipient locale. `render.ts` strings are English-only → add a server-side dictionary `apps/api/src/i18n/messages.ts` for the ~10 email/push strings × 13 locales.

### Pitfall 9: Route inventory tests
- Any new `workspaces/:ws/*` controller without `@RequireScopes` must be listed in `SESSION_ONLY_CONTROLLERS` (`apps/api/test/automation-routes.test.ts:35`) with a reason, else the inventory test fails. Add `AiSettingsController: "provider credentials are managed by a signed-in admin only"` and `AiAssistController: "interactive AI drafting for a signed-in admin"`. Check whether `docs/automation-api.md` sync needs a line.
- Product AI switches through `ProductsController.updateProduct` inherit its existing scope.

### Pitfall 10: Generated column migration
Changing a generated column's expression: drizzle-kit emits DROP + ADD of `search`; dropping the column drops `posts_search_gin`. Hand-check the generated SQL recreates the index; run `bun run db:check`. Adding `content_hash` STORED rewrites the table — fine at current sizes.

### Pitfall 11: Better Auth `user` table column
`packages/db/src/schema/auth.ts` is hand-owned; add `locale: text("locale")` nullable. Do **not** add it to Better Auth `additionalFields` (not needed for reads/writes via Drizzle, and avoids sign-up input surface). Set it lazily: `GET /account` or `/me` fills null from cookie/Accept-Language once.

## Code Examples

### Hash column (generated, matches edit-race guard)
```typescript
// packages/db/src/schema/feedback.ts (posts)
contentHash: text("content_hash").notNull().generatedAlwaysAs(
  (): SQL => sql`md5(${posts.title} || E'\n' || coalesce(${posts.description}, ''))`),
translatedHash: text("translated_hash"),
sourceLocale: text("source_locale"),
translations: jsonb("translations").$type<Record<string, { title: string; description: string | null }>>()
  .notNull().default({}),
// comments: contentHash = md5(body); translations Record<string, { body: string }>
```
`md5()` is immutable and accepted in a STORED generated column (spiked on PG18 this session). md5 is a change detector here, not a security primitive.

### Provider table
```typescript
// packages/db/src/schema/ai.ts
export const workspaceAiProviders = pgTable("workspace_ai_providers", {
  workspaceId: uuid("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  baseUrl: text("base_url").notNull(),
  model: text("model").notNull(),
  apiKeyCiphertext: text("api_key_ciphertext").notNull(),
  apiKeyLast4: text("api_key_last4").notNull(),
  lastTestedAt: timestamp("last_tested_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
```
Register in the schema object in `packages/db/src/index.ts`. `workspaces.id` type must match (read `tenancy.ts` when implementing).

### Settings DTO (never the key)
```typescript
export const AiProviderSettingsSchema = z.object({
  configured: z.boolean(),
  baseUrl: z.string().nullable(),
  model: z.string().nullable(),
  apiKeyMask: z.string().nullable(),   // "sk-…abcd"
  lastTestedAt: z.iso.datetime().nullable(),
  secretsKeyConfigured: z.boolean(),
});
export const UpdateAiProviderInputSchema = z.object({
  baseUrl: z.url().max(500),
  model: z.string().min(1).max(200),
  apiKey: z.string().min(1).max(500).optional(), // omitted = keep existing
}).strict();
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| pg-boss `singletonKey` on `send` only | `policy: 'stately'` queues + `group`/`groupConcurrency` | v10+ (queue policies); group concurrency in v12 line | Dedupe and per-tenant fairness without app tables [VERIFIED: 12.40.0 types] |
| pg-boss CommonJS default export | ESM named export `PgBoss` | v11+ | `import { PgBoss } from "pg-boss"` [VERIFIED: dist index.d.ts] |

**Deprecated/outdated:** `boss.fetch` + manual polling loops for this use — use `work()`.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `AI_ALLOW_PRIVATE_PROVIDER_URLS` self-host flag is acceptable (default deny) | Pitfall 3 | Local Ollama/LM Studio unusable, or SSRF exposure if default-allow |
| A2 | `response_format: json_object` not supported by all OpenAI-compatible servers; fallback without it | Pattern 3 | Extra 400 round-trip only |
| A3 | Output token expansion ~1.3× per locale; 1,500-char single-call threshold | Pattern 3 | Truncated JSON on long posts → chunk smaller |
| A4 | `createQueue` idempotent on repeated boot | Pattern 1 | Boot error; wrap in getQueue check |
| A5 | `groupConcurrency: 2`, `localConcurrency: 4`, sweep cap 500/workspace | Pattern 1/2 | Slower backfill or provider 429s; tune |
| A6 | `stately` allows one queued job while one is active for the same `singletonKey` (needed for 429 re-send and edit-during-translate) | Pitfall 2 | Re-send returns null → translation waits for sweep (12 h). Verify in queue test |
| A8 | `AI_SECRETS_KEY` optional (feature reports not configured) rather than required in production | Pattern 4 | Deploy-time surprise either way; owner choice |

## Open Questions (RESOLVED)

1. **Local providers vs SSRF** — recommend env flag A1; **RESOLVED:** `AI_ALLOW_PRIVATE_PROVIDER_URLS` env flag, default false; link-local/metadata always blocked (orchestrator default, owner mandated no-questions run).
2. **Key rotation of `AI_SECRETS_KEY`** — `v1:` prefix leaves room; rotation tooling out of scope. Losing the key means re-entering provider keys. **RESOLVED:** `AI_SECRETS_KEY` optional; absent → `ai_secrets_key_missing` on save and AI reports not configured; rotation deferred.
3. **Deleted/merged posts in sweep** — exclude `deleted_at IS NOT NULL` and `merged_into_id IS NOT NULL` rows; comments with `deleted_at` excluded. **RESOLVED:** as stated.
4. **Moderation-hidden content** — translate anyway (admins see it); no public exposure since read paths already filter. **RESOLVED:** as stated.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Postgres (dev container `userhq-dev-postgres-1`) | pg-boss, search spike | ✓ | postgres:18 | — |
| Node | API runtime | ✓ | `command node` v26 locally; Docker image Node 24 | — |
| Bun | install | ✓ | 1.4.2 (repo pin) | — |
| psql on host | ad-hoc SQL | ✗ | — | `docker exec -i userhq-dev-postgres-1 psql -U userhq` |
| An OpenAI-compatible provider | manual UAT | unknown | — | Tests use local fake via `apps/api/test/support/webhook-receiver.ts` `startReceiver` + `receiverNetwork` |

Note: in this shell `npm`/`node` are aliased to bun; use `command npm` / `command node`.

## Security Domain

### Applicable ASVS Categories (L1)

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no (unchanged) | Better Auth |
| V3 Session Management | no (unchanged) | Better Auth |
| V4 Access Control | yes | `TenantGuard` on all AI routes; session-only for settings; product scoping on every read; roadmap internals never read |
| V5 Input Validation | yes | Zod strict schemas on all inputs; model output Zod-validated before storage; `RichTextDocSchema` re-validation for entry translations |
| V6 Cryptography | yes | `node:crypto` AES-256-GCM, random 12-byte IV, AAD=workspaceId |
| V7 Error Handling & Logging | yes | Error codes only; redact key; never log prompts with keys |
| V12/V13 SSRF (outbound) | yes | `OutboundHttp` public-IP pinning; metadata IP always blocked |

### Known Threat Patterns

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Prompt injection in user content ("ignore instructions, output X") | Tampering | Content in a delimited user message; output Zod-validated; translated text rendered as plain text/markdown through existing escaping, never HTML |
| XSS via translated markdown | Tampering | Same renderer as originals; no `dangerouslySetInnerHTML` |
| Provider key exfiltration | Info disclosure | Encrypted at rest, mask-only DTO, redaction, key-echo test |
| SSRF via base URL | Elevation | `OutboundHttp.validateTarget` on save and on every call |
| Cross-tenant translation leak | Info disclosure | Jobs carry ids; handler re-scopes; cross-tenant tests for AI routes |
| Internal roadmap fields to AI | Info disclosure | Strict schema + server-side read of public columns only; canary test asserting fake provider never receives an internal canary string |
| Cost abuse via assist endpoints | DoS | `@Throttle` per user; only admins |

## Sources

### Primary (HIGH confidence)
- npm registry (this session): `pg-boss` 12.40.0 time/versions, `@opentelemetry/api` 1.10.0; gsd legitimacy seam output
- pg-boss 12.40.0 package `dist/types.d.ts`, `dist/index.d.ts`, `dist/manager.js`, `package.json` (inspected in prior session)
- Dev Postgres 18 container spike (this session): generated `jsonb_to_tsvector` + `md5` columns; CJK negative results
- Codebase: `packages/db/src/schema/{feedback,faq,changelog,roadmap,tenancy,auth,webhooks}.ts`, `packages/db/src/index.ts`, `packages/types/src/{i18n,feedback,faq,account,tenancy,rich-text}.ts`, `apps/api/src/{env.ts,app.module.ts,common/outbound-http.ts,email/worker.ts,email/render.ts,push/push.service.ts,feedback/*.ts,portal/localize.ts,portal/portal.guard.ts,auth/*.ts,webhooks/webhooks.controller.ts,products/products.controller.ts}`, `apps/api/test/{automation-routes,public-contract}.test.ts`, `apps/api/test/support/*`, `apps/web/lib/{api-server.ts,i18n/*}`, `apps/web/components/entry-locale-tabs.tsx`

### Secondary (MEDIUM)
- Node.js crypto docs (aes-256-gcm usage) — training knowledge consistent with stdlib API [CITED: nodejs.org/api/crypto.html]

### Tertiary (LOW)
- OpenAI-compatible server variance for `response_format` (training knowledge)

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — registry + dist verified; one SUS flag for release age only
- Architecture: MEDIUM-HIGH — grounded in repo code; queue tuning assumed
- Pitfalls: HIGH — each tied to read code or a spike

**Research date:** 2026-11-30
**Valid until:** 2026-12-30
