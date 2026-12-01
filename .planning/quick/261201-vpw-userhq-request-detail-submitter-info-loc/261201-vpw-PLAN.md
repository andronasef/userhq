---
phase: quick-261201-vpw
plan: "01"
type: execute
wave: 1
depends_on: []
autonomous: true
requirements: [VPW-01, VPW-02, VPW-03, VPW-04]
files_modified:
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

estimate:
  tokens: 47000
  raw_tokens: 90000
  tasks: 3
  confidence: high

must_haves:
  truths:
    - "VPW-02: On the workspace dashboard Requests (All Boards) tab, each request's title and description show in the admin's UI language (Arabic UI -> Arabic, English UI -> English) when a current translation exists, and the original otherwise; the same holds after Load more and when the list is filtered to one product"
    - "VPW-02: On the workspace dashboard Comments tab, each comment body and its post title show in the admin's UI language when a current translation exists"
    - "VPW-03: The product board list (dashboard) shows each row's title in the admin's language without opening the request, and no row carries a 'Show original' line"
    - "VPW-04: 'Translated from {language} · Show original' appears only inside a request: on the dashboard request page it sits in the post content block directly above the description (not in the status/category badge row), and it still swaps title and description together; list rows (dashboard board table, portal board) no longer show it"
    - "VPW-01: The dashboard request page shows the submitter's email (mailto link) and country (city in the tooltip) for a signed-in admin, the same data the Requests (All Boards) tab already shows"
    - "Privacy: submitter email/location never reach API-key callers or any portal endpoint; list responses carry only the viewer's single locale entry, never the whole translations column"
  artifacts:
    - path: packages/types/src/feedback.ts
      provides: "WorkspaceRequestItem gains sourceLocale + translation; WorkspaceCommentItem gains translation and post.translation; AdminPostDetail post.author is WorkspaceAuthor"
    - path: apps/api/src/feedback/workspace-feedback.service.ts
      provides: "listRequests/listComments take viewerLocale and select only the current viewer-locale translation"
    - path: apps/api/src/feedback/moderation.service.ts
      provides: "getAdminPost returns author email + location when includePii"
    - path: apps/web/app/dashboard/[ws]/[product]/board/[number]/post-detail-view.tsx
      provides: "Submitter email/country in the metadata row; translation toggle inside the content block"
  key_links:
    - from: apps/api/src/feedback/workspace-feedback.controller.ts
      to: apps/api/src/feedback/workspace-feedback.service.ts
      via: "resolveViewerLocale(req) passed into listRequests and listComments"
    - from: apps/api/src/feedback/workspace-feedback.service.ts
      to: apps/api/src/feedback/posts.service.ts
      via: "currentPostTranslation(viewerLocale) in select + toPostTranslation() in the row mapper"
    - from: apps/api/src/feedback/admin-posts.controller.ts
      to: apps/api/src/feedback/moderation.service.ts
      via: "getAdminPost(..., resolveViewerLocale(req), !req.apiKey)"
    - from: apps/web/app/dashboard/[ws]/[product]/board/[number]/post-detail-view.tsx
      to: packages/types/src/feedback.ts
      via: "AdminPostDetailSchema post.author: WorkspaceAuthorSchema (web apiRead parses with it, so the schema must carry email/location or they are stripped)"
---

<objective>
Fix four admin-facing gaps left after Phase 10 (AI translation):

1. (VPW-01) The request detail page in the dashboard does not show the submitter's email and country; only the Requests (All Boards) tab does.
2. (VPW-02) The workspace dashboard lists (Requests and Comments tabs) show user content in its original language instead of the admin's UI language.
3. (VPW-03) Inside a product, the admin must see requests in their language without opening them.
4. (VPW-04) "Show original" must live inside the request, not under each list row.

Purpose: the admin reads every list in their own language and gets the submitter's contact info on the request page, where they actually work.
Output: API list/detail responses carry the viewer-locale translation and (admin-only) submitter contact; web lists render translations, the detail page renders contact info and hosts the only post-level toggle.

Interpretation notes (Claude's discretion, documented):
- Viewer language = the same resolution the product board already uses (`resolveViewerLocale`: ?lang, `userhq_locale` cookie, stored account language, Accept-Language), which matches the web's `getRequestLocale` (cookie, stored, Accept-Language), so the content language follows the admin's UI language (Phase 10 D-05, D-16).
- The product board table (`board-table.tsx`) already renders the translated title; VPW-03 is satisfied there once the per-row toggle is removed, and the Requests tab filtered to one product is fixed by VPW-02.
- The portal board row (`post-row.tsx`) uses the identical per-row toggle; it is removed there too so the rule "toggle only inside the request" holds everywhere. Per-comment toggles stay (a comment is its own item, Phase 10 D-11).
</objective>

<execution_context>
@~/.claude/gsd-core/workflows/execute-plan.md
@~/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.claude/CLAUDE.md
@.planning/phases/10-ai-translation-replies/10-CONTEXT.md

Existing helpers to reuse (do not re-implement):
- `apps/api/src/feedback/posts.service.ts`: `currentPostTranslation(locale)` (SQL: current, non-source-locale entry only) and `toPostTranslation(raw, locale)`; `loadTimeline` holds the comment equivalent inline as `translatedBody` (CASE on comments.translatedHash = comments.contentHash).
- `apps/api/src/ai/viewer-locale.ts`: `resolveViewerLocale(req)`.
- `apps/api/src/feedback/geo.util.ts`: `resolveLocationFromIp(ip)`; `workspace-feedback.service.ts` listRequests shows the `authorLatestIp` session subquery and the `includePii` pattern.
- `apps/web/components/post/translation.tsx`: `TranslationScope`, `TranslatedValue`, the toggle, `SourceLocaleNotice`.
- Email/location JSX to copy: `apps/web/components/workspace-dashboard/workspace-requests-view.tsx` (Mail mailto link + MapPin country badge); the comments view already copies the same markup, so copying it again matches project style.

Runtime note: apps/api resolves `@userhq/types` from `dist` at runtime (no vitest alias), so `bun run build:packages` must run before API tests or the serializer strips the new fields.
</context>

<tasks>

<task type="tracer">
  <name>Task 1: Requests and Comments tabs in the admin's language, end-to-end (types -> API -> web)</name>
  <files>packages/types/src/feedback.ts, apps/api/src/feedback/workspace-feedback.service.ts, apps/api/src/feedback/workspace-feedback.controller.ts, apps/web/components/workspace-dashboard/workspace-requests-view.tsx, apps/web/components/workspace-dashboard/workspace-comments-view.tsx, apps/api/test/ai-read-path.test.ts</files>
  <read_first>apps/api/src/feedback/workspace-feedback.service.ts (listRequests lines ~56-260, listComments ~262-420), apps/api/src/feedback/posts.service.ts (lines ~790-805 and ~845-880), apps/api/test/ai-read-path.test.ts (setup + "admin list and detail" case)</read_first>
  <action>
Types (packages/types/src/feedback.ts):
- WorkspaceRequestItemSchema: add `sourceLocale: z.string().nullable().optional()` and `translation: PostTranslationViewSchema.nullable().optional()` (optional keeps existing typed fixtures and API-key clients valid; additive contract).
- WorkspaceCommentItemSchema: add top-level `translation: z.object({ locale: SupportedLocaleSchema, body: z.string() }).nullable().optional()` (same shape as PublicComment.translation) and inside the `post` object add `translation: PostTranslationViewSchema.nullable().optional()`.

API service (workspace-feedback.service.ts), following Phase 10 D-05/D-09 exactly as the admin board does:
- listRequests and listComments each get a trailing parameter `viewerLocale: SupportedLocale = DEFAULT_LOCALE` (import both from @userhq/types). Keep `includePii` where it is; put viewerLocale after it.
- listRequests select: add `sourceLocale: posts.sourceLocale` and `translation: currentPostTranslation(viewerLocale)`; mapper: `sourceLocale: r.sourceLocale`, `translation: toPostTranslation(r.translation, viewerLocale)`. Import both helpers from "./posts.service.js" (moderation.service.ts already imports them from there).
- listComments select: add `translatedBody` using the identical CASE expression that loadTimeline uses (current hash and source locale distinct from viewerLocale, then `translations -> locale ->> 'body'`), plus `postTranslation: currentPostTranslation(viewerLocale)` (posts is already joined). Mapper: `translation: r.translatedBody === null ? null : { locale: viewerLocale, body: r.translatedBody }` and `post.translation: toPostTranslation(r.postTranslation, viewerLocale)`. Never select the whole translations column (payload x13 and other-locale leak).
- Do not touch any where-clause: tenant scoping (`products.workspaceId`) stays exactly as is.

Controller (workspace-feedback.controller.ts): import `resolveViewerLocale` from "../ai/viewer-locale.js" and pass `resolveViewerLocale(req)` as the new last argument of both listRequests and listComments (both handlers already receive `@Req() req`).

Web:
- workspace-requests-view.tsx: render `req.translation?.title ?? req.title` as the link text and `req.translation?.description ?? req.description` in the description paragraph (keep the existing `req.description &&` guard on the original so empty stays empty); add `dir="auto"` to both elements. Plain React text nodes only, no HTML rendering (T-10-32). No toggle in the list (VPW-04).
- workspace-comments-view.tsx: post title link text and the "mark as read" aria-label use `comment.post.translation?.title ?? comment.post.title`; the comment body paragraph renders `comment.translation?.body ?? comment.body` and gets `dir="auto"`.

Test (apps/api/test/ai-read-path.test.ts): add one `it` reusing the existing seed (posts 1-3, commentId, admin cookie):
- GET `/api/v1/workspaces/${WS}/requests` with admin Cookie and `Accept-Language: ja`: item number 1 has `translation` equal to `{ locale: "ja", ...T.ja }`, `title` still "Dunkelmodus", `sourceLocale` "de"; item 2 (stale) and item 3 (source ja) have `translation` null; response text does not contain `"translations"` nor T.en.title / T.fr.title / T.ko.title.
- GET `/api/v1/workspaces/${WS}/comments` with admin Cookie and `Accept-Language: ja`: the item with id commentId has `translation` `{ locale: "ja", body: "ありがとう！" }`, `body` "Danke!", `post.translation.title` equal to T.ja.title; response text does not contain "Thanks!".
  </action>
  <verify>
    <automated>bun run --filter '@userhq/types' typecheck && bun run --filter '@userhq/api' typecheck && bun run --filter '@userhq/web' typecheck && bun run build:packages && bun run --filter '@userhq/api' test test/ai-read-path.test.ts test/workspace-feedback.test.ts test/api-keys.test.ts</automated>
    <automated>grep -v '^\s*//' apps/api/src/feedback/workspace-feedback.controller.ts | grep -c 'resolveViewerLocale' # [HEAD=0 EXPECT>=3]</automated>
    <automated>grep -v '^\s*//' apps/api/src/feedback/workspace-feedback.service.ts | grep -c 'currentPostTranslation' # [HEAD=0 EXPECT>=3]</automated>
    <automated>grep -c 'translation' apps/web/components/workspace-dashboard/workspace-requests-view.tsx # [HEAD=0 EXPECT>=2]</automated>
    <automated>grep -c 'translation' apps/web/components/workspace-dashboard/workspace-comments-view.tsx # [HEAD=0 EXPECT>=2]</automated>
  </verify>
  <done>Requests and Comments tabs return and render the viewer-locale translation (original when none/stale); the new read-path test passes alongside the existing workspace-feedback and api-keys suites; no where-clause changed.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Submitter email and country on the dashboard request page (admin-only)</name>
  <files>packages/types/src/feedback.ts, apps/api/src/feedback/moderation.service.ts, apps/api/src/feedback/admin-posts.controller.ts, apps/web/app/dashboard/[ws]/[product]/board/[number]/post-detail-view.tsx, apps/api/test/ai-read-path.test.ts</files>
  <read_first>apps/api/src/feedback/moderation.service.ts (getAdminPost lines ~383-480), apps/api/src/feedback/admin-posts.controller.ts (getPost ~205-230), apps/web/components/workspace-dashboard/workspace-requests-view.tsx (author email/location markup), apps/api/test/api-keys.test.ts (~240-260, creating a requests:read key)</read_first>
  <behavior>
    - Admin (cookie) GET of an admin post: post.author.email is the submitter's email and post.author has a location key.
    - API-key (Bearer, requests:read) GET of the same admin post: 200 and the response text does not contain the submitter's email.
    - Portal post GET (anonymous and signed-in member): response text does not contain the submitter's email (PublicPostDetailSchema unchanged).
    - Deleted author: email and location null.
  </behavior>
  <action>
Types: in AdminPostDetailSchema's `kind: "post"` variant replace `post: PublicPostDetailSchema` with `post: PublicPostDetailSchema.extend({ author: WorkspaceAuthorSchema })`. Do NOT change PublicPostDetailSchema or PublicAuthorSchema (portal contract, privacy).

API (moderation.service.ts getAdminPost): add trailing parameter `includePii = false` after viewerLocale. Add to the select `authorEmail: user.email` and `authorLatestIp` using the same latest-session subquery as workspace-feedback.service.ts listRequests (import `session` from @userhq/db). Build the author as a `WorkspaceAuthor` (import type from @userhq/types): deleted author keeps name/image null, deleted true, plus `email: null, location: null`; otherwise add `email: includePii ? (row.authorEmail ?? null) : null` and `location: includePii ? resolveLocationFromIp(row.authorLatestIp) : null` (import from "./geo.util.js").

Controller (admin-posts.controller.ts getPost): pass `!req.apiKey` as the new last argument, mirroring workspace-feedback.controller.ts listRequests ("Author email/location are for signed-in admins only, never API keys").

Web (post-detail-view.tsx): type the `post` prop as `Extract<AdminPostDetail, { kind: "post" }>["post"]` (import type AdminPostDetail; page.tsx already passes the parsed AdminPostDetail post, no change there). In the metadata row (status / category / edited / device badges) append, when present and the author is not deleted, the same email mailto link (Mail icon, `title={t("workspace.emailAuthorHint", { email })}`) and the same country badge (MapPin icon, country falling back to city, tooltip "city, country") as workspace-requests-view.tsx renders. Reuse existing i18n keys only; no new dictionary entries.

Test: extend apps/api/test/ai-read-path.test.ts per <behavior> using adminPost(1) / portalPost(1) and the seeded member ("member@read-path.test"). For the API-key case create a key exactly like api-keys.test.ts (POST `/api/v1/workspaces/${WS}/api-keys` with admin Cookie, `Origin: testApp.env.PUBLIC_URL`, scopes ["requests:read"]) and call adminPost(1) with `Authorization: Bearer <token>`. Write the assertions first, see them fail, then implement.
  </action>
  <verify>
    <automated>bun run --filter '@userhq/types' typecheck && bun run --filter '@userhq/api' typecheck && bun run --filter '@userhq/web' typecheck && bun run build:packages && bun run --filter '@userhq/api' test test/ai-read-path.test.ts test/portal.test.ts test/moderation.test.ts test/cross-tenant.test.ts</automated>
    <automated>awk '/^export const AdminPostDetailSchema/,/^]\);/' packages/types/src/feedback.ts | grep -c 'WorkspaceAuthorSchema' # [HEAD=0 EXPECT==1]</automated>
    <automated>grep -v '^\s*//' apps/api/src/feedback/admin-posts.controller.ts | grep -c 'req.apiKey' # [HEAD=2 EXPECT==3]</automated>
    <automated>grep -c 'mailto' 'apps/web/app/dashboard/[ws]/[product]/board/[number]/post-detail-view.tsx' # [HEAD=0 EXPECT>=1]</automated>
    <human-check>Open a request in the dashboard as an owner: the badge row shows the submitter's email (clickable mailto) and country, matching the Requests (All Boards) tab for the same request.</human-check>
  </verify>
  <done>Signed-in admins see submitter email + country on the request page; API keys and portal responses never carry them; existing portal, moderation and cross-tenant suites stay green.</done>
</task>

<task type="auto">
  <name>Task 3: "Show original" only inside the request; list rows show the translation clean</name>
  <files>apps/web/components/dashboard/board-table.tsx, apps/web/components/board/post-row.tsx, apps/web/app/dashboard/[ws]/[product]/board/[number]/post-detail-view.tsx, apps/web/test/translation-display.test.tsx, CHANGELOG.md</files>
  <read_first>apps/web/components/post/translation.tsx, apps/web/test/translation-display.test.tsx (PostRow describe block)</read_first>
  <action>
List rows (VPW-03/VPW-04): in board-table.tsx and post-row.tsx delete the per-row translation toggle element (the line that renders "Translated from … · Show original" under the row) and drop that name from the `@/components/post/translation` import. Keep `TranslationScope` and `TranslatedValue` so rows still render the viewer-locale title (and description on the portal row).

Detail (VPW-04, Phase 10 D-11): in post-detail-view.tsx move the toggle element and `SourceLocaleNotice` out of the status/category/device badge row into the post content block: a wrapper placed where the description is today, whose first line is a flex row holding the toggle (className "mt-0") and the source-locale notice, followed by the existing description `TranslatedValue`. The wrapper renders even when there is no description (the toggle renders nothing without a translation). Everything stays inside the existing `TranslationScope`, so the one toggle still swaps title and description together.

Test: in translation-display.test.tsx change the PostRow case "renders the translated title and description with the toggle" to assert the translated title/description are shown, the German original is not, and "Show original" is NOT in the markup; rename it accordingly. Leave the CommentItem and TranslationScope cases unchanged (comment toggles stay).

CHANGELOG.md: under `## [Unreleased]` add a `### Changed` section with concise entries: Requests and Comments tabs on the workspace dashboard show posts and comments in your language; the request page in the dashboard shows the submitter's email and country; "Show original" now lives inside the post page instead of under each board row.
  </action>
  <verify>
    <automated>bun run --filter '@userhq/web' typecheck && bun run lint && bun run --filter '@userhq/web' test test/translation-display.test.tsx test/workspace-requests-view.test.tsx test/workspace-comments-view.test.tsx</automated>
    <automated>grep -v '^\s*//' apps/web/components/dashboard/board-table.tsx | grep -c 'TranslationToggle' # [HEAD=2 EXPECT==0]</automated>
    <automated>grep -v '^\s*//' apps/web/components/board/post-row.tsx | grep -c 'TranslationToggle' # [HEAD=2 EXPECT==0]</automated>
    <automated>awk '/^## \[Unreleased\]/{f=1;next} /^## \[v/{f=0} f' CHANGELOG.md | grep -c 'Show original' # [HEAD=0 EXPECT>=1]</automated>
    <human-check>Arabic UI: product board rows and the Requests tab show Arabic titles with no "Show original" line; opening a request shows "Translated from … · Show original" directly above the description, and clicking it swaps title and description back to the original.</human-check>
  </verify>
  <done>No list row renders the post-level toggle; the dashboard request page hosts it inside the content block; translation-display and both workspace view suites pass; CHANGELOG Unreleased lists the three changes.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| API -> API-key client | Admin endpoints are also reachable with workspace API keys (`@RequireScopes`); PII must stay with signed-in admins |
| API -> portal visitor | Portal post endpoints share post data; must never gain author email/location |
| stored translation -> admin browser | Provider-generated text rendered in dashboard lists |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-q261201vpw-01 | Information Disclosure | getAdminPost author email/location | high | mitigate | `includePii = !req.apiKey` in admin-posts.controller; only AdminPostDetailSchema widens author, PublicPostDetailSchema untouched; Task 2 tests assert API-key and portal responses lack the email |
| T-q261201vpw-02 | Information Disclosure | listRequests/listComments translations | medium | mitigate | Select only the viewer-locale entry via `currentPostTranslation` / the CASE expression (current hash only); Task 1 test asserts `"translations"` and other-locale titles are absent |
| T-q261201vpw-03 | Tampering (XSS) | Translated text in lists | medium | mitigate | Rendered as React text nodes only (no dangerouslySetInnerHTML), same as Phase 10 T-10-32 |
| T-q261201vpw-04 | Information Disclosure | Cross-tenant reads | low | mitigate | No where-clause changes; `products.workspaceId` / `posts.productId` scoping untouched; cross-tenant suite runs in Task 2 verify |
| T-q261201vpw-SC | Tampering | npm/pip/cargo installs | high | mitigate | No installs and no new dependency, so the package-legitimacy gate does not apply |
</threat_model>

<verification>
- `bun run --filter '@userhq/types' typecheck && bun run --filter '@userhq/api' typecheck && bun run --filter '@userhq/web' typecheck && bun run lint`
- `bun run build:packages && bun run --filter '@userhq/api' test test/ai-read-path.test.ts test/workspace-feedback.test.ts test/api-keys.test.ts test/portal.test.ts test/moderation.test.ts test/cross-tenant.test.ts`
- `bun run --filter '@userhq/web' test`
</verification>

<success_criteria>
- Requests (All Boards) and Comments tabs show content in the admin's UI language (VPW-02), including a single product's requests (VPW-03).
- Product board rows show translated titles without a per-row toggle (VPW-03, VPW-04).
- The dashboard request page shows submitter email + country to signed-in admins only (VPW-01).
- "Show original" appears only inside the request, in the content block (VPW-04).
- No PII to API keys or the portal; no whole translations column in any response.
</success_criteria>

<output>
Create `.planning/quick/261201-vpw-userhq-request-detail-submitter-info-loc/261201-vpw-SUMMARY.md` when done
</output>
