# Phase 10: AI Translation & Replies - Context

**Gathered:** 2026-11-30
**Status:** Ready for planning
**Mode:** Grill session with the owner (three rounds, in Arabic), so these decisions are confirmed by the owner. The owner asked for **one phase** and for execution without further questions.

<domain>
## Phase Boundary

Customer feedback arrives in many languages. Each workspace plugs in its own OpenAI-compatible model. With it, every reader (portal visitor or dashboard admin) sees posts and comments in their own language, an admin can reply to anyone in that person's language, and admins can fill changelog, FAQ and roadmap translations with one click. Scope: requirements AIT-01 to AIT-12 (`.planning/REQUIREMENTS.md`).

</domain>

<decisions>
## Implementation Decisions (locked by the owner)

### Provider integration
- **D-01:** One provider per **workspace**: base URL, API key, model, plus a "Test connection" button. It must work with any OpenAI-compatible `/chat/completions` endpoint (OpenAI, OpenRouter, Groq, local Ollama/LM Studio and so on). It is configured on a new workspace settings page (**Settings → AI**) that follows the existing `settings/webhooks/` page pattern. Workspace owners/admins only.
- **D-02:** The API key is stored **encrypted in the DB** with AES-256-GCM. The master key comes from a new ENV variable (for example `AI_SECRETS_KEY`). The provider key is never stored in ENV. It is never returned to the browser; responses show a mask only (`sk-…abcd`), and replacing the key requires typing a new one. The key must not appear in logs or error messages.
- **D-03:** Each product has two independent switches, **AI translation** and **AI replies**. Both default **on**; they take effect only when the workspace has a provider configured. They go in product settings.

### Auto-translation of user content
- **D-04:** Scope: post `title` + `description`, and all comments, including admin replies (which are comments with `isAdmin=true`).
- **D-05:** **Targets = all platform UI locales** (`SUPPORTED_LOCALES`, currently 13), regardless of the product's `enabledLocales`. The owner was explicit that a product's enabled locales exist for the editor (manual changelog/FAQ translations), while every platform language is available to every reader. **Source = any language**, detected by the model.
- **D-06:** Translate **by meaning, not literally**. Preserve markdown, links, @mentions, code and product names.
- **D-07:** Use a **real Postgres-backed job queue**, not a hand-rolled `setInterval`: **pg-boss**, unless research finds a blocking incompatibility with Node 24 / pg 8 / the Bun isolated linker. If it does, pick the nearest Postgres-only queue and record why. Do not add Redis. Enqueue on create and on edit.
- **D-08:** Per-workspace throttling so one tenant's backlog cannot exhaust its own provider limits or starve other tenants. Honor 429 and `Retry-After`. Retry with exponential backoff. A provider failure never blocks or slows a user action, and the original text shows until the translation is ready.
- **D-09:** **Staleness by source hash.** Store a hash of the translated source text. When content is edited and the hash changes, existing translations are stale and must be re-queued. Stale translations should not be shown as current.
- **D-10:** A **reconciliation sweep every 12 hours**, as a pg-boss cron or schedule. It finds content with missing or stale translations (for example, enqueue failed, a job died, the content was edited, the provider was down) and re-queues it, throttled. This same sweep is the **backfill** for content that predates the feature. The owner explicitly wants the backfill.
- **D-11:** Display: the portal and the dashboard show each item in the viewer's current locale, with a subtle "Translated from {language} · Show original" toggle. Admins also see a notice when the source language is **not** among the product's enabled locales.
- **D-12:** A product with AI translation off, or a workspace with no provider, enqueues nothing new. Existing stored translations may still be shown.

### AI replies
- **D-13:** The admin reply composer gets "✨ Write with AI", in both the dashboard and the portal when the user is an admin. The admin types notes or a draft in any language or style. The AI writes a polished reply **in the language of the item being answered**: the comment's detected source locale when replying to a comment, the post's when replying to the post. Context: post title/description and the parent comment.
- **D-14:** The result **fills the composer for review and editing. It never auto-posts.** Once posted, it is a normal comment and is auto-translated like any other.

### Editor translation (changelog, FAQ, roadmap)
- **D-15:** The existing locale-tab editors (`apps/web/components/entry-locale-tabs.tsx`) for changelog, FAQ and roadmap get "✨ Translate with AI". The admin picks target locales from the product's enabled locales, and the source is the entry's `sourceLocale` content. Results fill the tabs as **drafts** and save only through the normal save. Existing manual translations are not overwritten unless the admin selects that locale. On roadmap items, only **public** fields are sent or translated; internal fields never reach the AI (core privacy constraint).

### User language
- **D-16:** Add a **stored per-user language preference** in account settings (`apps/web/app/(app)/account/language-preference.tsx` today only sets the `userhq_locale` cookie). Keep the cookie in sync with it. Default it from the cookie or Accept-Language.
- **D-17:** Emails (`apps/api/src/email/*`) and push notifications (`apps/api/src/push/*`) are rendered in the recipient's stored language, with post/comment content in that language's translation when one is available and the original otherwise.

### Search
- **D-18:** Post search and FAQ search match the original **and** stored translations, so a query in any supported language finds content. The current post search is an English-only tsvector (`to_tsvector('english', …)`), so research picks the approach (for example a `simple`-config tsvector over the original plus translations).

### Process
- **D-19:** Planning, research and verification run on Opus; execution runs on Sonnet (`.planning/config.json` `models`).
- **D-20:** Phases 7, 8 and 9 (appearance, workspace-dashboard, admin-api; partially-built directories that are not in ROADMAP) are **out of scope**. Do not modify or redo them.

### Claude's Discretion
- Schema shape. The suggested direction reuses the existing pattern of `sourceLocale` + `translations jsonb Record<locale,{…}>` plus `localize()` from changelog/FAQ/roadmap, adding a source hash and per-locale metadata. A side table is also acceptable if research shows it is better for staleness, sweep and search.
- The prompt design and output format (JSON response with detected locale + per-locale fields). Whether to translate all 13 locales in one call or in chunks.
- The exact throttle numbers, and the job batching and dedupe keys.

</decisions>

<code_context>
## Existing Code Insights

- **Tenancy:** `packages/db/src/schema/tenancy.ts`. `workspaces` and `products`; the product is the "project". `products.locales jsonb {defaultLocale, enabledLocales}` already exists and has a UI in `apps/web/app/dashboard/[ws]/[product]/settings/product-locales-form.tsx`.
- **Feedback:** `packages/db/src/schema/feedback.ts`. `posts` (title, description, English tsvector `search`) and `comments` (body, isAdmin, parentId, version, editedAt, deletedAt). Services: `apps/api/src/feedback/posts.service.ts` and `comments.service.ts`.
- **Translation pattern already in place:** `changelogEntries`, `faqQuestions` and `roadmapItems` have `sourceLocale` + `translations jsonb`, with the read picker `apps/api/src/portal/localize.ts`.
- **i18n:** `packages/types/src/i18n.ts` (`SUPPORTED_LOCALES`), `apps/web/lib/i18n/` (`resolveLocale`: `?lang` → cookie → Accept-Language → product default, then filtered by allowed locales), `server.ts` and `context.tsx`.
- **Workers:** the current ones are hand-rolled `setInterval` loops using `FOR UPDATE SKIP LOCKED`: `apps/api/src/email/worker.ts`, `push/push.worker.ts`, `webhooks/webhook.worker.ts` + `outbox.ts`, and `changelog/changelog.scheduler.ts`. The new translation queue uses pg-boss (D-07). Migrating the existing workers is out of scope.
- **Secrets today:** `webhookSubscriptions.secret` is plain text. There is no encryption helper yet, so add a small one (D-02).
- **No AI/LLM code exists.** Use plain `fetch` to `{baseURL}/chat/completions` and add no SDK unless research shows a clear need.
- **Render sites:** portal post page `apps/web/app/[ws]/[product]/p/[ref]/page.tsx` and `apps/web/components/post/*` (`comment-item.tsx`, `comment-composer.tsx`, `post-timeline.tsx`); board list `apps/web/components/board/*`; dashboard `apps/web/app/dashboard/[ws]/[product]/board/[number]/post-detail-view.tsx` and `board-view.tsx`.
- **Settings:** workspace settings are in `apps/web/app/dashboard/[ws]/settings/` (with `webhooks/` and `api-keys/` subpages); product settings are in `apps/web/app/dashboard/[ws]/[product]/settings/`.
- **Constraints (CLAUDE.md):** Zod/Standard Schema contracts in `packages/types`; explicit `select()` column maps for public DTOs (never derived schemas); every query is tenant-scoped; Drizzle migrations generated and committed; Vitest on Node; the web app must not import db/pg packages.

</code_context>

<specifics>
## Specific Ideas

- Owner's own example: product default English, enabled [en, ar]. A Hindi or German comment arrives. Every English reader sees it in English, every Arabic reader in Arabic, and the admin is told that the comment is in a non-enabled language.
- Owner's own example: the admin writes reply notes in Arabic, and the AI produces the reply in the commenter's language (for example Hindi).
- Owner's own example: an English changelog entry, then "Translate with AI" fills the other enabled locales the admin selects.

</specifics>

<deferred>
## Deferred Ideas

- Migrating the existing email/push/webhook workers onto pg-boss.
- Per-workspace usage/cost dashboards and token budgets.
- Translating workspace/product names, tags, categories and status labels.

</deferred>
