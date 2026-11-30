# Phase 10: AI Translation & Replies - Pattern Map

**Mapped:** 2026-11-30
**Files analyzed:** 30
**Analogs found:** 27 / 30

All paths are git-tracked source. API imports use `.js` suffixes (ESM). Web uses relative paths in `app/dashboard/**` and `@/` aliases in `components/**`.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `packages/db/src/schema/ai.ts` (new, `workspaceAiProviders`) | model | CRUD | `packages/db/src/schema/webhooks.ts` (`webhookSubscriptions`) | exact |
| `packages/db/src/schema/feedback.ts` (posts/comments: `source_locale`, `translations`, `content_hash`, `translated_hash`, new `search`) | model | transform | `packages/db/src/schema/changelog.ts:30-34` + `feedback.ts:72-77` | exact |
| `packages/db/src/schema/tenancy.ts` (products `ai_translation_enabled`, `ai_replies_enabled`) | model | CRUD | `tenancy.ts:63-66` (`boardEnabled` etc.) | exact |
| `packages/db/src/schema/auth.ts` (`user.locale`) | model | CRUD | `auth.ts:14` (`commentEmails`) | exact |
| `packages/db/migrations/0028_*.sql` | migration | batch | `0027_badge_rule_key_match_type.sql` (via `bun run --filter @userhq/db db:generate`) | exact |
| `packages/types/src/ai.ts` | config (Zod contracts) | request-response | `packages/types/src/webhooks.ts` | role-match |
| `packages/types/src/feedback.ts` (add `sourceLocale`, `translation`) | config | transform | existing `PublicComment`/post schemas | exact |
| `packages/types/src/account.ts` (`locale` in Account + UpdatePreferences) | config | CRUD | `account.ts:32-48` | exact |
| `apps/api/src/env.ts` (`AI_SECRETS_KEY`, `AI_ALLOW_PRIVATE_PROVIDER_URLS`) | config | — | `env.ts` SMTP_*/EMAIL_ENABLED entries | exact |
| `apps/api/src/ai/ai.module.ts` | module | — | `apps/api/src/webhooks/webhooks.module.ts` | exact |
| `apps/api/src/ai/secrets.ts` | utility | transform | none (RESEARCH Pattern 4) | none |
| `apps/api/src/ai/ai-settings.controller.ts` | controller | request-response | `apps/api/src/webhooks/webhooks.controller.ts` | exact |
| `apps/api/src/ai/ai-provider.service.ts` | service | CRUD | `apps/api/src/webhooks/webhook.service.ts` | exact |
| `apps/api/src/ai/provider-client.ts` (`chatJson`) | service | request-response (outbound) | `apps/api/src/common/outbound-http.ts` (extend, don't bypass) | role-match |
| `apps/api/src/common/outbound-http.ts` (modify: `maxBodyBytes`, `deadlineMs`, `headers`, private-URL flag) | utility | request-response | itself | — |
| `apps/api/src/ai/prompts.ts` | utility | transform | none (AI-SPEC) | none |
| `apps/api/src/ai/queue.service.ts` (pg-boss lifecycle) | service | event-driven | `apps/api/src/email/worker.ts:30-56` | role-match |
| `apps/api/src/ai/translation.service.ts` (enqueue/handle/sweep) | service | batch / event-driven | `apps/api/src/email/worker.ts` + `webhooks/webhook.worker.ts` | role-match |
| `apps/api/src/ai/ai-assist.controller.ts` (reply, translate-entry) | controller | request-response | `webhooks.controller.ts` + `account.controller.ts:143-162` (throttle) | role-match |
| `apps/api/src/feedback/search.ts` + 3 call sites | utility | transform | `posts.service.ts:455,464`, `workspace-feedback.service.ts:93`, `moderation.service.ts:288,297` | exact |
| `apps/api/src/feedback/posts.service.ts`, `comments.service.ts` (enqueue post-commit, select translation) | service | CRUD | themselves | — |
| `apps/api/src/account/account.controller.ts` (persist `locale`) | controller | CRUD | `account.controller.ts:143-162` | exact |
| `apps/api/src/email/render.ts`, `worker.ts`; `apps/api/src/push/push.service.ts` (recipient locale + translated content) | service | transform | themselves (`renderCommentEmail` L39; push titles L296-667) | — |
| `apps/api/src/app.module.ts` (register `AiModule`) | config | — | `app.module.ts:41,118` (WebhooksModule) | exact |
| `apps/api/test/support/test-app.ts` (env literal + fake provider) | test | — | itself; `support/webhook-receiver.ts`, `support/outbound-network.ts` | exact |
| `apps/api/test/support/fake-ai-provider.ts` | test | request-response | `apps/api/test/support/webhook-receiver.ts` | role-match |
| `apps/api/test/ai-*.test.ts`, `cross-tenant.test.ts` (new routes), canary for roadmap AI | test | — | `cross-tenant.test.ts`, `canary-roadmap-leak.test.ts`, `webhook-secrets.test.ts` | exact |
| `apps/web/app/dashboard/[ws]/settings/ai/page.tsx` + `components/ai/ai-provider-form.tsx` | component | CRUD | `app/dashboard/[ws]/settings/webhooks/page.tsx` + `components/webhooks/webhooks-manager.tsx` | exact |
| `apps/web/app/dashboard/[ws]/[product]/settings/product-ai-form.tsx` | component | CRUD | `product-features-form.tsx` | exact |
| `apps/web/components/entry-locale-tabs.tsx` + `changelog-editor.tsx`, `faq-question-dialog.tsx`, `roadmap-item-modal.tsx` | component | request-response | themselves | — |
| `apps/web/components/post/comment-composer.tsx` (Write with AI) | component | request-response | itself | — |
| `apps/web/components/post/translated-text.tsx` (Show original toggle) | component | transform | none close; use `useI18n` + `LOCALE_CATALOG` | partial |
| `apps/web/app/(app)/account/language-preference.tsx` | component | CRUD | itself + `PATCH /account/preferences` | exact |

## Pattern Assignments

### `packages/db/src/schema/ai.ts` (model)
**Analog:** `packages/db/src/schema/webhooks.ts:1-40`
```ts
import { pgTable, uuid, text, timestamp, index } from "drizzle-orm/pg-core";
import { workspaces } from "./tenancy.js";
import { user } from "./auth.js";

export const webhookSubscriptions = pgTable("webhook_subscriptions", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  secret: text("secret").notNull(),          // AI: api_key_ciphertext + api_key_last4 instead
  createdByUserId: text("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("webhook_subscriptions_workspace_id_idx").on(t.workspaceId)]);
```
For AI: one row per workspace -> `uniqueIndex` on `workspaceId` (or `workspaceId` as PK). Export from the schema barrel like `webhooks.ts`.

### `packages/db/src/schema/feedback.ts` (posts/comments translation columns)
**Analog for translations:** `packages/db/src/schema/changelog.ts:30-34`
```ts
sourceLocale: text("source_locale").notNull().default("en"),
translations: jsonb("translations")
  .$type<Record<string, { title?: string; summary?: string | null; content?: any }>>()
  .notNull().default({}),
```
Posts/comments differ: `source_locale` is **nullable** (null = not detected yet). Add `content_hash` as a generated column (same mechanism as `search`) and nullable `translated_hash text`.
**Analog for generated column:** `feedback.ts:72-77` (replace body with RESEARCH Pattern 8 SQL; keep `index("posts_search_gin").using("gin", t.search)` L103)
```ts
search: tsvector("search").notNull().generatedAlwaysAs(
  (): SQL => sql`setweight(to_tsvector('english', ${posts.title}), 'A') || setweight(to_tsvector('english', coalesce(${posts.description}, '')), 'B')`
),
```

### `packages/db/src/schema/tenancy.ts` (product AI switches)
**Analog:** `tenancy.ts:63-66`
```ts
boardEnabled: boolean("board_enabled").notNull().default(true),
faqEnabled: boolean("faq_enabled").notNull().default(true),
```
Add `aiTranslationEnabled` / `aiRepliesEnabled` the same way (D-03 default true).

### `packages/db/src/schema/auth.ts` (`user.locale`)
**Analog:** `auth.ts:14` `commentEmails: boolean("comment_emails").default(true).notNull(),` -> `locale: text("locale")` (nullable). Better Auth must know the column: `apps/api/src/auth/auth.ts:29-32`
```ts
additionalFields: {
  bannedAt: { type: "date", required: false, input: false },
  deletedAt: { type: "date", required: false, input: false },
},
```
Add `locale: { type: "string", required: false, input: false }`.

### Migration
Generate, don't hand-write: `bun run --filter @userhq/db db:generate` (`packages/db/package.json:31`), commit `packages/db/migrations/0028_*.sql` + `meta/`. Example output style (`0027`): `ALTER TABLE "product_badge_rules" ADD COLUMN "key_match_type" text DEFAULT 'exact' NOT NULL;`. Changing a generated `search` expression = drizzle emits drop+add; verify the SQL recreates `posts_search_gin`. pg-boss creates its own `pgboss` schema at `start()` — not in Drizzle migrations.

### `apps/api/src/env.ts`
**Analog:** `env.ts:3-4, 46-52`
```ts
const emptyToUndefined = (val: unknown) =>
  typeof val === "string" && val.trim() === "" ? undefined : val;
...
EMAIL_ENABLED: z.preprocess(emptyToUndefined,
  z.union([z.boolean(), z.enum(["true", "false"])])
    .transform((v) => v === true || v === "true").default(false)),
```
`AI_SECRETS_KEY: z.preprocess(emptyToUndefined, z.string().refine(s => Buffer.from(s, "base64").length === 32).optional())`; `AI_ALLOW_PRIVATE_PROVIDER_URLS` copies `EMAIL_ENABLED` exactly. Add both (no value) to `.env.example`.

### `apps/api/src/ai/ai.module.ts`
**Analog:** `apps/api/src/webhooks/webhooks.module.ts` (whole file)
```ts
@Module({
  controllers: [WebhooksController],
  providers: [WebhookService, WebhookWorker],
  exports: [WebhookService, WebhookWorker],
})
export class WebhooksModule {}
```
Export `TranslationService` (feedback/comments services call `enqueue`). Watch for circular import with `FeedbackModule`; if it occurs, `AiModule` must not import `FeedbackModule`.
**Register:** `app.module.ts` add `import { AiModule } from "./ai/ai.module.js";` beside L41-43 and append to `imports` after `BadgesModule` (L120). `OutboundHttp`, `ENV`, `DB` are already exported globally from AppModule (L167: `exports: [ENV, DB, AUTH, OutboundHttp]`).

### `apps/api/src/ai/ai-settings.controller.ts`
**Analog:** `apps/api/src/webhooks/webhooks.controller.ts:1-80`
```ts
import { Controller, Get, Post, Put, Delete, Body, HttpCode, UseGuards, UseInterceptors,
  SerializeOptions, StandardSchemaSerializerInterceptor } from "@nestjs/common";
import { TenantGuard, type Tenant } from "../tenancy/tenant.guard.js";
import { CurrentTenant } from "../tenancy/current-tenant.decorator.js";
import { CurrentUser } from "../auth/decorators.js";
import { ApiException } from "../common/api-error.filter.js";
import { Throttle } from "@nestjs/throttler";
import { UserThrottlerGuard } from "../feedback/throttle.js";

@Controller("workspaces/:ws/webhooks")
@UseGuards(TenantGuard)
@UseInterceptors(StandardSchemaSerializerInterceptor)
export class WebhooksController {
  @Get()
  @RequireScopes("webhooks:read")
  @SerializeOptions({ schema: webhookSubscriptionListResponseSchema })
  async listSubscriptions(@CurrentTenant() tenant: Tenant) { ... tenant.workspaceId ... }

  @Post() @HttpCode(201)
  @SerializeOptions({ schema: webhookSubscriptionWithSecretSchema })
  async createSubscription(@CurrentTenant() tenant: Tenant, @CurrentUser() user: any,
    @Body({ schema: createWebhookSubscriptionSchema }) input: CreateWebhookSubscriptionInput) { ... }
```
Routes: `@Controller("workspaces/:ws/ai")` GET / PUT / DELETE / POST `test`. Session-only (D-01): do **not** add `@RequireScopes`; reject `req.apiKey` explicitly (check how `TenantGuard` exposes it, `tenant.guard.ts:123-153`). `TenantGuard` role is already `"owner" | "admin"` (L24). Response schema returns `apiKeyMask` only — never the key. Test-connection: `@Throttle({ default: { limit: 10, ttl: 60_000 } })` + `UserThrottlerGuard` (copy `account.controller.ts:144-145`).

### `apps/api/src/ai/ai-provider.service.ts`
**Analog:** `apps/api/src/webhooks/webhook.service.ts:1-60`
```ts
@Injectable()
export class WebhookService {
  constructor(@Inject(DB) private readonly db: Db, private readonly outbound: OutboundHttp) {}

  async getSubscription(workspaceId: string, id: string) {
    const [row] = await this.db.select().from(webhookSubscriptions)
      .where(and(eq(webhookSubscriptions.id, id), eq(webhookSubscriptions.workspaceId, workspaceId)))
      .limit(1);
    if (!row) throw new ApiException("not_found", 404, "Webhook subscription not found.");
```
Add `@Inject(ENV) env: Env`; on save validate `baseUrl` through `outbound.validateTarget()` (webhooks do the same for URLs), encrypt with `secrets.ts` (AAD = workspaceId), store last4. Missing `AI_SECRETS_KEY` -> `new ApiException("ai_secrets_key_missing", 409, ...)`. Upsert with `onConflictDoUpdate` on workspaceId.

### `apps/api/src/common/outbound-http.ts` (modify) and `apps/api/src/ai/provider-client.ts`
**Current limits to parameterize** (defaults unchanged so webhook tests pass):
- `deadlineMs: 10_000` (L21) -> per-call option (AI 60_000 / 90_000)
- `const part = bytes.subarray(0, 8192 - size);` / `if (size === 8192)` (L100-104) -> `maxBodyBytes` (AI 262_144)
- `const result = () => ({ statusCode: ..., body: ... })` (L96) -> also `headers: response.headers` (need `retry-after`)
- `resolveTarget` (L137-150) enforces `https:` + `isPublicAddress`; private-URL flag allows `http:` + private ranges for AI only, but **169.254.0.0/16 stays blocked**.
Errors are generic on purpose: `new OutboundError("Outbound request failed")`, `invalidTarget()` -> `ApiException("invalid_url", 400, ...)`. `provider-client.ts` must likewise never put the key, request body, or raw provider body into error messages/logs.
Call shape: `outbound.post(url, { "content-type": "application/json", authorization: `Bearer ${key}` }, JSON.stringify(payload))` -> `{ statusCode, body }`.

### `apps/api/src/ai/queue.service.ts` (pg-boss)
**Analog:** `apps/api/src/email/worker.ts:30-56`
```ts
@Injectable()
export class EmailWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(EmailWorker.name);
  constructor(@Inject(DB) private readonly db: Db, @Inject(ENV) private readonly env: Env) { ... }
  onApplicationBootstrap(): void {
    if (this.enabled && this.env.NODE_ENV !== "test") {
      // A rejected tick must not become an unhandled rejection: Node exits on those.
      this.intervalRef = setInterval(() => { this.runOnce(new Date()).catch((err) =>
        this.logger.error(`Email worker tick failed: ${err?.message ?? err}`)) ...
```
Replace interval with RESEARCH Pattern 1 (`new PgBoss({ connectionString: env.DATABASE_URL, max: 4 })`, `boss.on("error", ...)`, `createQueue`, `schedule("0 */12 * * *")`, `work(...)`, graceful `stop`). Keep the `NODE_ENV !== "test"` gate; tests call `handle()`/`sweep()` directly (mirror `webhook-worker.test.ts` calling `runOnce`).

### `apps/api/src/ai/translation.service.ts`
- **Enqueue post-commit:** `comments.service.ts:67` and `:420` wrap writes in `this.db.transaction(...)` and `return` from inside it. Change to `const result = await this.db.transaction(...); void this.translation.enqueue("comment", result.id, workspaceId); return result;`. Same in `posts.service.ts` create/update. Enqueue must swallow errors (RESEARCH Pattern 2 `try/catch` + `logger.warn`).
- **Handler:** read row by id, gate on `products.ai_translation_enabled` + provider present, call `chatJson`, write with hash guard (`WHERE id=$id AND content_hash=$h`).
- **Retry/backoff:** let pg-boss do it; on 429 throw so retry applies (honor `Retry-After` via `boss` retry delay or job `startAfter`). Do not copy `BACKOFF_MINUTES` from `email/worker.ts:28`.

### `apps/api/src/feedback/search.ts`
Replace each of these identical snippets with `postSearchMatch(q)` / `postSearchRank(q)`:
```ts
sql`${posts.search} @@ to_tsquery('english', ${tsQuery})`          // posts.service.ts:455, workspace-feedback.service.ts:93, moderation.service.ts:288
sql`ts_rank(${posts.search}, to_tsquery('english', ${tsQuery})) DESC` // posts.service.ts:464, moderation.service.ts:297
```

### Read path (posts/comments DTO translation)
**Analog logic:** `apps/api/src/portal/localize.ts` (whole, 27 lines) — `localize(portal, translations, isFilled, sourceLocale)` returns `{ translation, resolvedLocale, isFallback }`. Do **not** reuse it directly for posts/comments: it filters by product default and expects full `translations` in memory. Instead select only one locale in SQL (RESEARCH Pattern 5 `CASE WHEN translated_hash = content_hash ... THEN translations -> $locale END`) inside the existing explicit `select()` map. Keep `title`/`description`/`body` as originals.

### `apps/api/src/account/account.controller.ts` (persist locale)
**Analog:** `account.controller.ts:143-162`
```ts
@Patch("preferences")
@UseGuards(UserThrottlerGuard)
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@SerializeOptions({ schema: AccountSchema })
async updatePreferences(@CurrentUser() user: any,
  @Body({ schema: UpdatePreferencesInputSchema }) input: UpdatePreferencesInput): Promise<Account> {
  if (!user) throw new ApiException("unauthorized", 401, "Sign in to continue.");
  await this.db.update(userTable).set({ commentEmails: input.commentEmails }).where(eq(userTable.id, user.id));
  return this.getAccount(user);
}
```
Make `UpdatePreferencesInputSchema` (`packages/types/src/account.ts:44-46`) fields optional: `{ commentEmails?: boolean, locale?: SupportedLocale }`, `.set()` only provided keys. Add `locale: SupportedLocaleSchema.nullable()` to `AccountSchema` (L32-41).

### Email / push (D-17)
`apps/api/src/email/worker.ts` already selects `user` (imports L10-21) — add `user.locale`, and pass locale into `renderCommentEmail(input)` (`render.ts:39`). Push: `push.service.ts` composes `title`/`body` at L296, 410, 492, 576, 655 under `pref.includePreviews`; RESEARCH pitfall (4): payload is composed inside the comment transaction before translations exist — fall back to the original and render chrome in recipient locale.

### `apps/web/app/dashboard/[ws]/settings/ai/page.tsx`
**Analog:** `apps/web/app/dashboard/[ws]/settings/webhooks/page.tsx:1-40`
```tsx
import { getWorkspace, getWorkspaceWebhooks } from "../../../../../lib/api-server";
import { PageHeader } from "../../../../../components/page-header";
import { TabNav } from "../../../../../components/tab-nav";
import { getRequestLocale, getDictionary, formatMessage } from "../../../../../lib/i18n/server";

export async function generateMetadata({ params }): Promise<Metadata> {
  const { ws } = await params;
  const dict = getDictionary(await getRequestLocale());
  const result = await getWorkspace(ws);
  if (!result.ok) return { title: dict.webhooks.metaTitle };
  return { title: formatMessage(dict.webhooks.metaTitleWs, { name: result.data.name }) };
}
export default async function WorkspaceWebhooksPage({ params }) {
  const [wsResult, webhooksResult] = await Promise.all([getWorkspace(ws), getWorkspaceWebhooks(ws)]);
```
Add `getWorkspaceAi(ws)` to `apps/web/lib/api-server.ts` beside `getWorkspaceWebhooks`; add the "AI" tab wherever the settings `TabNav` items for webhooks/api-keys are defined; add `ai.*` dictionary keys to every locale file in `apps/web/lib/i18n/`. Client form: copy mutation/toast structure from `components/webhooks/webhooks-manager.tsx`. Key input is write-only (empty = keep, show `apiKeyMask`).

### `apps/web/app/dashboard/[ws]/[product]/settings/product-ai-form.tsx`
**Analog:** `product-features-form.tsx:1-25, 73-107`
```tsx
"use client";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiFetch } from "../../../../../lib/api-client";
import { errorCopy } from "../../../../../lib/api-errors";
import { QueryProvider } from "../../../../../lib/query-client";
...
const mutation = useMutation({
  mutationFn: (features) => apiFetch(`/api/v1/workspaces/${ws}/products/${product.slug}`,
    { method: "PATCH", body: { features }, schema: ProductDetailSchema }),
  onSuccess: (updated) => { reset(updated.features); toast.success(t("settings.featuresUpdatedToast")); router.refresh(); },
  onError: (error) => setAlertError(errorCopy(error)),
});
```
Lazier option: add `aiTranslation`/`aiReplies` to the same PATCH body (product update schema + `ProductDetailSchema`) rather than a new endpoint. Show "configure a provider in Settings → AI" notice when workspace has none.

### `apps/web/components/entry-locale-tabs.tsx` (Translate with AI)
**Self-analog:** props interface L14-21; `locales` = `enabledLocales` or `[defaultLocale]`; renders null when ≤1 locale (L35-38). Add optional `onTranslateWithAI?: () => void` rendered in the header row (L42-51, next to "Default: X"). Target-picker dialog + `apiFetch` call live in a small new component; consumers own state:
`changelog-editor.tsx:91-98`
```tsx
const [activeLocale, setActiveLocale] = ...
const [translations, setTranslations] = React.useState<...>(initialEntry?.translations ?? {});
```
Merge results with `setTranslations(prev => ({ ...prev, ...selectedOnly }))`; confirm via `components/ui/confirm-dialog` when a selected tab has content. Same in `faq/faq-question-dialog.tsx` and `roadmap/roadmap-item-modal.tsx` (send `id` for roadmap; never send internal fields).

### `apps/web/components/post/comment-composer.tsx` (Write with AI)
**Self-analog:** state L46-50 (`body`, `isPending`, `alertError`), `handleChange` L58-64, submit `apiFetch` L93-102, error mapping via `ApiClientError` `err.code` L105-120. Add a button (admin only — needs an `isAdmin` prop from callers) that calls
`apiFetch<{ body: string; locale: string | null }>(`/api/v1/workspaces/${ws}/products/${product}/ai/reply`, { method: "POST", body: { postNumber, parentCommentId: parentId, notes: body } })` then `setBody(result.body); onDraftChange?.(result.body)`. Never auto-submit. Map `ai_not_configured` code to copy.

### `apps/web/app/(app)/account/language-preference.tsx`
**Self-analog (whole, 53 lines):** `handleChange` does `setLocale(newLocale); router.refresh(); toast.success(...)`. Add a fire-and-forget `apiFetch("/api/v1/account/preferences", { method: "PATCH", body: { locale: newLocale } })` before refresh (keeps cookie sync via `setLocale`). Only when signed in.

## Shared Patterns

### Tenant scoping + guards
**Source:** `webhooks.controller.ts` `@UseGuards(TenantGuard)` + `@CurrentTenant() tenant` -> `tenant.workspaceId`; product routes under `workspaces/:ws/products/:product/...` get `tenant.productId`. Every query adds `eq(table.workspaceId, tenant.workspaceId)` (see `webhook.service.ts` `getSubscription`).

### Errors
`throw new ApiException(code, status, message)` from `../common/api-error.filter.js`. New codes: `ai_not_configured` (409), `ai_secrets_key_missing` (409), `ai_provider_error` (502), `ai_rate_limited` (429). Web maps `err.code` via `ApiClientError` / `errorCopy`.

### Serialization allowlist
`@UseInterceptors(StandardSchemaSerializerInterceptor)` + `@SerializeOptions({ schema })` on every handler; hand-written Zod schemas in `packages/types` (no drizzle-zod for responses).

### Throttling
`@UseGuards(UserThrottlerGuard)` + `@Throttle({ default: { limit, ttl: 60_000 } })` (`account.controller.ts:144-145`, `REDELIVER_THROTTLE` in `webhooks.controller.ts`).

### Tests
**Bootstrap:** `apps/api/test/support/test-app.ts:52-60` `createTestApp(overrides?: Partial<Env> & { extraControllers?; outboundNetwork? })`; add `AI_SECRETS_KEY` to its env literal. Fake provider: inject via `outboundNetwork` like `support/outbound-network.ts` (`fixtureOutboundNetwork`) / `support/webhook-receiver.ts`.
**Cross-tenant:** `cross-tenant.test.ts:12-40` — every new `:ws` route **must** be added to `CROSS_TENANT_ROUTES` (test at L452 fails otherwise):
```ts
"PUT /workspaces/:ws/ai": (s) => ({ url: `/api/v1/workspaces/${s.b.slug}/ai`, body: {...} }),
"POST /workspaces/:ws/products/:product/ai/reply": (s) => ({ url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/ai/reply`, body: {...} }),
```
Also update `automation-routes.test.ts` / `public-contract.test.ts` classifications (RESEARCH risk 5).
**Canary:** `canary-roadmap-leak.test.ts:16-31` — high-entropy `CANARY_INTERNAL_*` strings; new test asserts none appear in the fake provider's captured request bodies after `translate-entry` for roadmap.
**Secrets:** model the "key never returned / never logged" test on `webhook-secrets.test.ts`.

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| `apps/api/src/ai/secrets.ts` | utility | transform | No encryption helper exists; use RESEARCH Pattern 4 verbatim |
| `apps/api/src/ai/prompts.ts` | utility | transform | No LLM code; follow 10-AI-SPEC.md |
| `apps/web/components/post/translated-text.tsx` | component | transform | No "show original" UI; small client toggle using `useI18n` + `LOCALE_CATALOG`/`Intl.DisplayNames` |

## Notes for planner
- `OutboundHttp` blocks http + private IPs; D-01's local Ollama needs the `AI_ALLOW_PRIVATE_PROVIDER_URLS` flag (RESEARCH assumption A1, unconfirmed by owner).
- pg-boss is a new dependency (`apps/api` only); everything else uses existing packages.

## Metadata
**Analog search scope:** `apps/api/src/{webhooks,email,push,account,auth,common,portal,feedback}`, `apps/api/test`, `apps/web/app/dashboard/[ws]/**/settings`, `apps/web/components/{post,changelog,faq,roadmap}`, `packages/db/src/schema`, `packages/types/src`
**Files scanned:** ~30
