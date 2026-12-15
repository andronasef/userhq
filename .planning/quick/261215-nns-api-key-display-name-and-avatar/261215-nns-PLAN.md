---
phase: quick-261215-nns
plan: "01"
type: execute
wave: 1
depends_on: []
autonomous: true
requirements: [API-KEY-PUBLIC-IDENTITY]
files_modified:
  - packages/db/src/schema/api-keys.ts
  - packages/db/migrations/0031_api_key_display_identity.sql
  - packages/db/migrations/meta/0031_snapshot.json
  - packages/db/migrations/meta/_journal.json
  - packages/types/src/api-keys.ts
  - apps/api/src/api-keys/api-key.service.ts
  - apps/api/src/api-keys/api-keys.controller.ts
  - apps/api/test/api-key-attribution.test.ts
  - apps/api/test/api-keys.test.ts
  - apps/api/test/cross-tenant.test.ts
  - apps/web/components/api-keys/edit-api-key-dialog.tsx
  - apps/web/components/api-keys/create-api-key-dialog.tsx
  - apps/web/components/api-keys/api-keys-manager.tsx
  - apps/web/lib/i18n/locales/*.json  # all 13
  - apps/web/test/api-keys.test.tsx
  - docs/api-quickstart.md
  - docs/automation-api.md
  - CHANGELOG.md

estimate:
  tokens: 63000
  raw_tokens: 120000
  tasks: 3
  confidence: high

must_haves:
  truths:
    - "An owner or admin can give a workspace API key an optional public name (1-100 chars after trim) and an optional picture when creating it, and change or clear both later from Edit on any key row in Settings -> API Keys, revoked keys included"
    - "Posts, comments, replies and activity made with a key show the key's public name and picture as the author on the portal and the dashboard; with no public name the author stays `<key name> (integration)`, and with no picture the image is null"
    - "Saving a new public name or picture changes the author of content the key already made right away, without waiting for the key's next request"
    - "avatarUrl accepts only a UserHQ upload path matching /uploads/<a-z0-9/-path>.webp; an external URL, javascript:, data:, a .png path or a path with dots is 400 validation_failed on both create and PATCH, and nothing is stored"
    - "PATCH /workspaces/:ws/api-keys/:id changes only displayName and avatarUrl (scopes, name and productRestrictions in the body are ignored), an API key calling it gets 403 api_key_route_forbidden, and another workspace's, an unknown or a non-uuid key id gets 404 not_found"
  artifacts:
    - path: packages/db/migrations/0031_api_key_display_identity.sql
      provides: "Nullable display_name and avatar_url text columns on workspace_api_keys"
    - path: packages/types/src/api-keys.ts
      provides: "updateApiKeySchema / UpdateApiKeyInput; displayName + avatarUrl on createApiKeySchema and apiKeyMetadataSchema"
    - path: apps/api/src/api-keys/api-key.service.ts
      provides: "integrationIdentity(key) used by integrationActor and updateKey(workspaceId, keyId, dto)"
    - path: apps/web/components/api-keys/edit-api-key-dialog.tsx
      provides: "ApiKeyIdentityFields (public name input + LogoField picture) and EditApiKeyDialog"
  key_links:
    - from: apps/api/src/api-keys/api-keys.controller.ts
      to: apps/api/src/api-keys/api-key.service.ts
      via: "PATCH /workspaces/:ws/api-keys/:id -> updateKey(req.tenant.workspaceId, id, input)"
    - from: apps/api/src/api-keys/api-key.service.ts
      to: packages/db/src/schema/auth.ts
      via: "updateKey and integrationActor write name/image to the user row with id integration:<keyId> AND email <keyId>@api.userhq.invalid"
    - from: apps/web/components/api-keys/edit-api-key-dialog.tsx
      to: apps/api/src/api-keys/api-keys.controller.ts
      via: "apiFetch PATCH /api/v1/workspaces/${ws}/api-keys/${id} with { displayName, avatarUrl }"
    - from: apps/web/components/api-keys/edit-api-key-dialog.tsx
      to: apps/web/components/logo-field.tsx
      via: "LogoField uploads through POST /api/v1/uploads and returns { id, url }; only url is sent as avatarUrl"
---

<objective>
Let a workspace owner or admin give each API key a public name and an optional picture. The portal and dashboard show these as the author of everything the key creates, in place of the internal key name.

Purpose: today the author of API-made posts and comments is always `<key name> (integration)` with no picture. The internal key name leaks onto the website and the admin can't change how it looks.
Output: two nullable columns and a migration, a PATCH route, an integration actor that uses the public identity, a settings UI (create-dialog fields and an Edit dialog), tests, docs and a CHANGELOG entry.
</objective>

<execution_context>
@~/.claude/gsd-core/workflows/execute-plan.md
@~/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.claude/CLAUDE.md
@packages/db/src/schema/api-keys.ts
@packages/types/src/api-keys.ts
@apps/api/src/api-keys/api-key.service.ts
@apps/api/src/api-keys/api-keys.controller.ts
@apps/web/components/api-keys/api-keys-manager.tsx
@apps/web/components/logo-field.tsx

Facts gathered while planning (verified against HEAD):
- `integrationActor(key)` in api-key.service.ts runs on every API-key request (from apps/api/src/auth/guards.ts). It upserts the user row `integration:<keyId>` / `<keyId>@api.userhq.invalid`, re-sets its name each time and returns `{ id, name, image: null }`. That row is the author of key-made content, and comments.service.ts uses the returned `image` in the createComment response.
- Public `source: { kind: "integration", name: <key name> }` (keySource/actorSource in apps/api/src/auth/principal.ts) stays as is: the web app never renders it. Out of scope.
- `UPLOAD_URL_PATTERN = /^\/uploads\/[a-z0-9/-]+\.webp$/` lives in packages/types/src/index.ts. index.ts does `export * from "./api-keys.js"`, so importing it back into api-keys.ts is a circular import (TDZ at module init). packages/types/src/rich-text.ts already inlines the same regex with a "see UPLOAD_URL_PATTERN" comment. Do the same.
- ApiKeysController has no @RequireScopes, so every API key gets 403 api_key_route_forbidden (apps/api/src/auth/guards.ts), and it is already in SESSION_ONLY_CONTROLLERS in apps/api/test/automation-routes.test.ts. TenantGuard allows workspace owner/admin members only.
- apps/api/test/cross-tenant.test.ts fails if a discovered :ws route is missing from CROSS_TENANT_ROUTES, and expects 404 not_found for a foreign tenant.
- apps/web/components/logo-field.tsx is the existing upload field: `value: {id,url}|null`, `onChange`, `onPendingChange`, `name`. It calls useMutation, so it needs a QueryClient. Wrap it in `QueryProvider` from apps/web/lib/query-client.tsx, as workspace-settings-forms.tsx does.
- apps/web/test/i18n-dictionaries.test.ts requires identical, non-empty key sets across all 13 locales, and DICTIONARIES is typed as `typeof en`.
- API tests need Postgres at TEST_DATABASE_ADMIN_URL (default postgres://userhq:userhq@127.0.0.1:5432/postgres). `bun run dev:services` starts it. apps/api/test/postgres-throttler-storage.test.ts has known unrelated failures, so do not run it.
</context>

<tasks>

<task type="tracer" tdd="true">
  <name>Task 1: End-to-end public name + picture through DB, types, API and the integration actor</name>
  <files>packages/db/src/schema/api-keys.ts, packages/db/migrations/0031_api_key_display_identity.sql, packages/db/migrations/meta/0031_snapshot.json, packages/db/migrations/meta/_journal.json, packages/types/src/api-keys.ts, apps/api/src/api-keys/api-key.service.ts, apps/api/src/api-keys/api-keys.controller.ts, apps/api/test/api-key-attribution.test.ts, apps/api/test/api-keys.test.ts, apps/api/test/cross-tenant.test.ts</files>
  <read_first>apps/api/test/api-key-attribution.test.ts (lines 1-122: the first describe's setup creates the workspace, owner, product and statuses, then mints a key; copy it), apps/api/test/api-keys.test.ts (lines 498-572: the lockout test), apps/api/test/cross-tenant.test.ts (lines 343-353: API Keys entries), apps/api/src/ai/ai-settings.controller.ts (lines 39-44: non-uuid id is a 404)</read_first>
  <precondition>node_modules is installed (run `bun install` at the repo root if `node_modules` is missing), and Postgres from `bun run dev:services` answers at TEST_DATABASE_ADMIN_URL or the default postgres://userhq:userhq@127.0.0.1:5432/postgres.</precondition>
  <behavior>
    Write these first as a new describe block "API key public name and picture (quick-261215-nns)" at the end of apps/api/test/api-key-attribution.test.ts, with its own beforeAll copied from the first describe (owner, workspace, product, default + second status). Use AVATAR = "/uploads/2026/12/acme-bot.webp" and AVATAR2 = "/uploads/2026/12/acme-bot-2.webp":
    - Create a key as the admin with name "Internal Sync", scopes requests:read, requests:write, comments:read and comments:write, displayName "Acme Bot" and avatarUrl AVATAR. Expect 201 with key.displayName "Acme Bot" and key.avatarUrl AVATAR. The key creates a post (201) and comments on it (201), and the comment response has author.name "Acme Bot" and author.image AVATAR. The admin GET of the post shows post.author.name "Acme Bot" and post.author.image AVATAR. The anonymous GET /api/v1/portal/{ws}/{product}/posts/{n} is 200, its JSON contains "Acme Bot", and it does not contain "Internal Sync (integration)".
    - As the admin, PATCH /api/v1/workspaces/{ws}/api-keys/{id} with displayName "Acme Helper" and avatarUrl AVATAR2. Expect 200 with key.displayName "Acme Helper". With no key request in between, the admin GET of the earlier post shows author "Acme Helper" with image AVATAR2. PATCH { displayName: null, avatarUrl: null }: the author becomes "Internal Sync (integration)" with image null. PATCH { avatarUrl: AVATAR } alone: the response has displayName null and avatarUrl AVATAR, because an omitted field is left unchanged.
    - A key that never made a request can be PATCHed to displayName "Late Bot" (200, with no user row yet). Its first post is then authored by "Late Bot".
    - it.each over bad bodies: avatarUrl "https://evil.example/a.webp", "javascript:alert(1)", "data:image/webp;base64,AAAA", "/uploads/a.png", "/uploads/../secret.webp"; displayName "   " and "x".repeat(101). Each one is 400 validation_failed on create, with the workspace_api_keys row count unchanged, and on PATCH, with the stored displayName and avatarUrl unchanged.
    - PATCH { displayName: "Scoped", scopes: ["admin"], name: "Renamed", productRestrictions: [prodId] } is 200, and the DB row keeps its original scopes, name and null productRestrictions.
    - PATCH with a random uuid (crypto.randomUUID()) or "not-a-uuid" as the id is 404 not_found.
    In apps/api/test/api-keys.test.ts, extend "a key holding every scope, and an admin-only key, cannot list, create or revoke keys". Add a `.patch(`${base}/${victim.id}`).send({ displayName: "Hijacked" })` call to `calls`, so it is also expected to be 403 api_key_route_forbidden. After the loop, assert the victim row's displayName is null.
    In apps/api/test/cross-tenant.test.ts, add the entry "PATCH /workspaces/:ws/api-keys/:id", shaped like the DELETE entry, with body { displayName: "Cross Test" }.
  </behavior>
  <action>
    DB: in packages/db/src/schema/api-keys.ts, add `displayName: text("display_name")` and `avatarUrl: text("avatar_url")` (both nullable) right after `name`. Generate the migration with `(cd packages/db && bun run db:generate --name api_key_display_identity)` and commit the SQL, snapshot and journal it writes. Do not hand-write any of them. If drizzle-kit asks an interactive question, stop and report it.

    Types: in packages/types/src/api-keys.ts, add a module-level regex identical to UPLOAD_URL_PATTERN, with a one-line comment that it mirrors index.ts and is inlined because index.ts re-exports this file, same as rich-text.ts. Define `apiKeyDisplayNameSchema` as a string that is trimmed, min 1 ("Public name cannot be empty") and max 100 ("Public name must be 100 characters or fewer"). Define `apiKeyAvatarUrlSchema` as a string matching that regex ("Picture must be an image uploaded to UserHQ"). Add `displayName` and `avatarUrl` (each `.nullable().optional()`) to createApiKeySchema. Export a new `updateApiKeySchema`, a z.object with only those two fields, both `.nullable().optional()`: undefined leaves a field unchanged, null clears it. The default z.object strips unknown keys, which is what stops scope or name changes through PATCH. Export `UpdateApiKeyInput`. Add `displayName: z.string().nullable()` and `avatarUrl: z.string().nullable()` to apiKeyMetadataSchema.

    Service (apps/api/src/api-keys/api-key.service.ts):
    - Add `displayName: string | null` and `avatarUrl: string | null` to ValidatedApiKey and fill them in validateToken.
    - Add a module-level function `integrationIdentity(key)` that takes `{ id, name, displayName, avatarUrl }` and returns `{ id: INTEGRATION_ACTOR_PREFIX + key.id, email: key.id + "@api.userhq.invalid", name: key.displayName ?? key.name + " (integration)", image: key.avatarUrl ?? null }`. It is the single source of the default name.
    - integrationActor uses it, inserts `image` along with name, updates `.set({ name, image })` under the same exact id AND email where clause, and returns `{ id, name, image }`.
    - createKey stores `dto.displayName ?? null` and `dto.avatarUrl ?? null`.
    - Add `updateKey(workspaceId, keyId, dto: UpdateApiKeyInput)`. A keyId that fails z.uuid() throws ApiException("not_found", 404, "API key not found."), as in ai-settings.controller.ts. Select the row by id AND workspaceId; if none is found, throw the same 404. In one `this.db.transaction`: update workspace_api_keys, setting only the fields that are not undefined plus updatedAt, where id AND workspaceId, returning the row. Then update `user` with the new row's integrationIdentity name and image, where user.id = identity.id AND user.email = identity.email. This is a no-op when the key never acted, and it never matches a human account. Return formatMetadata(updated). Revoked keys can be edited, because their past content still shows the name.
    - formatMetadata adds `displayName: row.displayName ?? null` and `avatarUrl: row.avatarUrl ?? null`.
    Controller: add `@Patch(":id")` updateKey(@Req, @Param("id"), @Body({ schema: updateApiKeySchema })), returning `{ key }`. Add no @RequireScopes, so the route stays session-only and keys keep getting 403.
  </action>
  <verify>
    <automated>test "$(grep -c 'display_name' packages/db/src/schema/api-keys.ts)" -ge 1 && : '[HEAD=0 EXPECT>=1]' && test "$(ls packages/db/migrations | grep -c '_api_key_display_identity\.sql$')" -eq 1 && : '[HEAD=0 EXPECT==1]' && test "$(grep -c 'updateApiKeySchema' packages/types/src/api-keys.ts)" -ge 1 && : '[HEAD=0 EXPECT>=1]' && test "$(grep -c 'PATCH /workspaces/:ws/api-keys/:id' apps/api/test/cross-tenant.test.ts)" -ge 1 && : '[HEAD=0 EXPECT>=1]' && test "$(grep -c '@Patch' apps/api/src/api-keys/api-keys.controller.ts)" -ge 1 && : '[HEAD=0 EXPECT>=1]' && bun run build:packages && bun run --filter '@userhq/db' db:check && bun run --filter '@userhq/types' test && bun run --filter '@userhq/api' typecheck && (cd apps/api && bunx vitest run test/api-key-attribution.test.ts test/api-keys.test.ts test/cross-tenant.test.ts test/automation-routes.test.ts test/comments.test.ts)</automated>
  </verify>
  <done>Migration 0031 adds the two nullable columns. A key's public name and picture become the author of its posts and comments on the portal and dashboard. PATCH updates past content immediately and null restores the default. Bad avatar URLs and names are 400, keys get 403, and foreign, unknown or non-uuid ids get 404. The listed API suites, the db check and the API typecheck pass.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Settings UI: public name + picture on create, Edit dialog per key, 13 locales</name>
  <files>apps/web/components/api-keys/edit-api-key-dialog.tsx, apps/web/components/api-keys/create-api-key-dialog.tsx, apps/web/components/api-keys/api-keys-manager.tsx, apps/web/lib/i18n/locales/*.json, apps/web/test/api-keys.test.tsx</files>
  <read_first>apps/web/components/api-keys/create-api-key-dialog.tsx (state reset effect, handleSubmit and payload, the name Field around line 341, and the "Generate key" submit button), apps/web/app/dashboard/[ws]/settings/workspace-settings-forms.tsx (lines 170-185 and 410-418: LogoField + QueryProvider usage), apps/web/test/api-keys.test.tsx</read_first>
  <behavior>
    In apps/web/test/api-keys.test.tsx:
    - Add `displayName` and `avatarUrl` to both mockKeys: key-1 gets displayName "Acme Bot" and avatarUrl null, and key-2 gets null for both.
    - CreateApiKeyDialog markup contains "Public name (optional)" and "Picture (optional)".
    - WorkspaceApiKeysManager markup contains edit-api-key-btn-key-1 and edit-api-key-btn-key-2. Revoked keys can be edited too.
    - EditApiKeyDialog rendered with apiKey = mockKeys[0] contains "Edit public name and picture" and value="Acme Bot".
  </behavior>
  <action>
    Create apps/web/components/api-keys/edit-api-key-dialog.tsx ("use client") with two exports:
    - `ApiKeyIdentityFields`. Props: displayName, onDisplayNameChange, avatar (LogoValue | null), onAvatarChange, onPendingChange and fallbackName. It renders a Field (id "api-key-display-name", label t("apiKeys.displayNameLabel"), helper t("apiKeys.displayNameHelper")) around an Input (data-testid "api-key-display-name-input", maxLength 100, placeholder `${fallbackName} (integration)` when fallbackName is non-empty). Below that, a labelled block (t("apiKeys.avatarLabel")) with LogoField: value avatar, name displayName || fallbackName || "API", onChange onAvatarChange, onPendingChange. Wrap the LogoField in `QueryProvider` from lib/query-client, so every consumer and the static-markup tests have a QueryClient. Reuse LogoField unchanged: no new upload code and no new dependency.
    - `EditApiKeyDialog`. Props: ws, apiKey (ApiKeyMetadata | null), onOpenChange and onSaved(key). The Dialog is open when apiKey is not null. Initialize state with useState initializers: displayName from apiKey?.displayName ?? "", and avatar from apiKey?.avatarUrl as { id: avatarUrl, url: avatarUrl } or null. Also track avatarPending, isSubmitting and error. The manager remounts the dialog per key with a React `key`, so no reset effect is needed. The title is t("apiKeys.editIdentityTitle") and the description t("apiKeys.editIdentityDesc"). The form renders an error Alert and ApiKeyIdentityFields with fallbackName apiKey.name. Its footer has Cancel (t("common.cancel"), closes the dialog) and Save (data-testid "save-api-key-identity-btn", type submit, disabled while isSubmitting or avatarPending, label t("common.saving") while submitting, otherwise t("common.save")). On submit, call apiFetch<{ key: ApiKeyMetadata }> with PATCH `/api/v1/workspaces/${ws}/api-keys/${apiKey.id}` and body { displayName: displayName.trim() || null, avatarUrl: avatar?.url ?? null }. Then call onSaved(res.key), toast.success(t("apiKeys.identityUpdated")) and close. On error, setError(errorCopy(err)), the same pattern as create-api-key-dialog.tsx.
    In create-api-key-dialog.tsx, add displayName, avatar and avatarPending state and reset them in the existing close effect. Render ApiKeyIdentityFields right after the key-name Field, with fallbackName set to name.trim(). Add `displayName: displayName.trim() || null` and `avatarUrl: avatar?.url ?? null` to the payload, and also disable the "Generate key" submit while avatarPending.
    In api-keys-manager.tsx, add `editTarget` state and a handler that replaces the updated key by id in `keys`. In the Actions cell, render a ghost size-sm Edit button for every row (label t("common.edit"), data-testid `edit-api-key-btn-${k.id}`) before the existing Revoke button, and put both in a `flex justify-end gap-1` wrapper. Render `<EditApiKeyDialog key={editTarget?.id ?? "none"} ...>` next to CreateApiKeyDialog.
    i18n: add these 6 keys under "apiKeys" in all 13 apps/web/lib/i18n/locales/*.json files, translated naturally for each locale (ar, de, es, fr, pt, ru, hi, fil, id, ja, ko, zh). Use the English for en.json:
    - displayNameLabel "Public name (optional)"
    - displayNameHelper "Shown as the author of posts and comments made with this key. Leave empty to use the key name."
    - avatarLabel "Picture (optional)"
    - editIdentityTitle "Edit public name and picture"
    - editIdentityDesc "Change how this key appears on your portal and dashboard. Posts and comments it already made update too."
    - identityUpdated "API key updated"
  </action>
  <verify>
    <automated>test "$(grep -l '"displayNameLabel"' apps/web/lib/i18n/locales/*.json | wc -l)" -eq 13 && : '[HEAD=0 EXPECT==13]' && test "$(grep -l '"identityUpdated"' apps/web/lib/i18n/locales/*.json | wc -l)" -eq 13 && : '[HEAD=0 EXPECT==13]' && test "$(grep -c 'method: "PATCH"' apps/web/components/api-keys/edit-api-key-dialog.tsx)" -ge 1 && : '[HEAD=0 EXPECT>=1] (file absent at HEAD)' && test "$(grep -c 'EditApiKeyDialog' apps/web/components/api-keys/api-keys-manager.tsx)" -ge 1 && : '[HEAD=0 EXPECT>=1]' && test "$(grep -c 'ApiKeyIdentityFields' apps/web/components/api-keys/create-api-key-dialog.tsx)" -ge 1 && : '[HEAD=0 EXPECT>=1]' && bun run build:packages && bun run --filter '@userhq/web' typecheck && (cd apps/web && bunx vitest run test/api-keys.test.tsx test/i18n-dictionaries.test.ts)</automated>
  </verify>
  <done>Settings -> API Keys has public-name and picture fields in the create dialog, and an Edit button on every key row that opens a dialog prefilled with the current values and saves through PATCH. The table updates in place after saving. All 13 locales carry the 6 keys. The web typecheck, api-keys.test.tsx and i18n-dictionaries.test.ts pass.</done>
</task>

<task type="auto">
  <name>Task 3: Docs, CHANGELOG and full checks</name>
  <files>docs/api-quickstart.md, docs/automation-api.md, CHANGELOG.md</files>
  <read_first>docs/api-quickstart.md (line 80), docs/automation-api.md (line 231), CHANGELOG.md (top 12 lines)</read_first>
  <action>
    In docs/api-quickstart.md line 80 and docs/automation-api.md line 231, change "named `<key name> (integration)`" to say the following, keeping the rest of each sentence:
    - The integration actor is named after the key's public name when one is set in Settings -> API Keys, and is `<key name> (integration)` otherwise.
    - It shows the key's picture if one is set.
    - Editing the public name or picture also updates content the key already made.
    Use the exact phrase "public name" in both files.
    In CHANGELOG.md, add a `### Added` heading under `## [Unreleased]`, which is currently empty, and one bullet under it: "API keys can have a public name and an optional picture (Settings -> API Keys, on create or via Edit). Posts, comments and replies made with the key show them as the author on the portal and dashboard instead of the internal key name, and editing them updates content the key already made."
    Then run the full checks below and fix any failure this plan caused.
  </action>
  <verify>
    <automated>test "$(grep -ci 'public name' docs/api-quickstart.md)" -ge 1 && : '[HEAD=0 EXPECT>=1]' && test "$(grep -ci 'public name' docs/automation-api.md)" -ge 1 && : '[HEAD=0 EXPECT>=1]' && test "$(awk '/^## \[Unreleased\]/{s=1;next} /^## \[v0.6.0\]/{exit} s' CHANGELOG.md | grep -ci 'public name')" -ge 1 && : '[HEAD=0 EXPECT>=1]' && bun run lint && bun run typecheck && bun run build:packages && bun run --filter '@userhq/db' db:check && bun run --filter '@userhq/types' test && bun run --filter '@userhq/web' test && (cd apps/api && bunx vitest run test/api-key-attribution.test.ts test/api-keys.test.ts test/cross-tenant.test.ts test/automation-routes.test.ts test/comments.test.ts test/posts.test.ts test/portal.test.ts)</automated>
  </verify>
  <done>Both API docs describe the public name and picture. CHANGELOG has an Unreleased -> Added bullet. Lint, the repo typecheck, the db check, the types and web suites, and the listed API suites pass.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| admin browser -> API | displayName / avatarUrl in POST and PATCH /workspaces/:ws/api-keys bodies are untrusted input |
| API key bearer -> API | a key must never manage keys, including its own public identity |
| stored identity -> anonymous portal | displayName and avatarUrl land in user.name / user.image and render as the author to anonymous visitors |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-q261215nns-01 | Tampering | avatarUrl -> author image on the portal | high | mitigate | apiKeyAvatarUrlSchema accepts only /^\/uploads\/[a-z0-9/-]+\.webp$/ on create and PATCH, which rules out javascript:, data:, external tracking URLs and dot traversal. Task 1's it.each asserts 400 and no stored change. |
| T-q261215nns-02 | Elevation of Privilege | PATCH body | high | mitigate | updateApiKeySchema has only displayName and avatarUrl, and z.object strips scopes, name and productRestrictions. The Task 1 test asserts the row keeps its scopes, name and restrictions. |
| T-q261215nns-03 | Elevation of Privilege | API key calling PATCH | high | mitigate | ApiKeysController has no @RequireScopes, so keys get 403 api_key_route_forbidden. The lockout test is extended with a PATCH by an all-scopes key and an admin-scope key. |
| T-q261215nns-04 | Information Disclosure / Tampering | cross-tenant PATCH | high | mitigate | TenantGuard requires owner/admin membership. updateKey filters by id AND workspaceId and treats a non-uuid id as 404. The CROSS_TENANT_ROUTES entry is enforced by route discovery. |
| T-q261215nns-05 | Tampering | user row update in updateKey | high | mitigate | Only the row with user.id = integration:<keyId> AND email = <keyId>@api.userhq.invalid is updated, never by name, so a human account can't be renamed. |
| T-q261215nns-06 | Spoofing | displayName impersonating a person | low | accept | Only workspace owners/admins set it, and they already control all portal content. API responses still mark the content with source.kind "integration". |
| T-q261215nns-07 | Information Disclosure | public source.name still carries the internal key name | low | accept | Pre-existing behavior that the web app never renders. Kept by planning decision, so it is not a regression. |
| T-q261215nns-08 | Tampering | displayName as stored text | low | mitigate | Trimmed, 1-100 chars at the Zod boundary, and rendered as React text, which is escaped. |
| T-q261215nns-SC | Tampering | npm/pip/cargo installs | high | accept | This plan installs no packages. LogoField, QueryProvider and the existing upload endpoint are reused. |
</threat_model>

<verification>
- Task 3's automated command is the whole-plan gate: lint, repo typecheck, db:check, the types and web suites, and the api-key/attribution/cross-tenant/automation-routes/comments/posts/portal API suites.
- Human check (end-of-phase): in Settings -> API Keys, edit a key that has already commented and set a public name and picture. The portal post then shows the new name and picture on the existing comment.
</verification>

<success_criteria>
- An owner or admin can set, change and clear a key's public name and picture from the settings UI.
- Key-made content shows that identity as the author on the portal and dashboard, including content made before the change. With nothing set, the author is `<key name> (integration)` as before.
- Invalid avatar URLs or names are rejected at the API boundary. Keys can't call PATCH, and other workspaces get 404.
- Docs and CHANGELOG are updated, and every check in Task 3 passes.
</success_criteria>

<output>
Create `.planning/quick/261215-nns-api-key-display-name-and-avatar/261215-nns-SUMMARY.md` when done
</output>
