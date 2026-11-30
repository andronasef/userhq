---
phase: "10"
slug: "ai-translation-replies"
status: approved
shadcn_initialized: false
preset: none
created: "2026-11-30"
reviewed_at: "2026-11-30"
---

# Phase 10 — UI Design Contract

> Visual and interaction contract for the remaining UI work of Phase 10: plan 10-08 (Settings → AI, product AI switches), plan 10-10 (translated display, "Translated from X · Show original", admin source-language notice) and plan 10-11 (Write with AI in the reply composer, Translate with AI in the locale-tab editors). Plans 10-01..10-06 already shipped the backend, the `ai` i18n namespace and the stored language preference in account settings.
>
> Mode: fully autonomous at the owner's direction, so no questions were asked. Every value below comes from CONTEXT.md (locked), the plans, or the existing `apps/web` design system ("derived from codebase"). **This phase adds no new tokens, fonts, colors, CSS utilities, keyframes or UI primitives.**

---

## Design System

| Property | Value | Source |
|----------|-------|--------|
| Tool | Hand-authored shadcn-style primitives in `apps/web/components/ui/`. There is no `components.json` and no shadcn CLI. Do not initialize shadcn in this phase. | derived from codebase |
| Preset | not applicable | derived from codebase |
| Component library | Radix, as individual `@radix-ui/react-*` packages (`react-dialog` 1.1.23, `react-alert-dialog` 1.1.23, `react-dropdown-menu` 2.1.24, `react-slot` 1.3.3, `react-avatar` 1.2.6). Never the `radix-ui` barrel. | CLAUDE.md, `apps/web/package.json` |
| Icon library | `lucide-react` 1.49.0. This phase uses `Sparkles`, `Languages`, `Info`, `ShieldCheck`, `PlugZap`, `Trash2` and `LoaderCircle`; all were verified present in the installed package. | derived from codebase |
| Font | Body: Manrope variable (`--font-sans`). Headings h1–h4: Space Grotesk (`--font-display`, applied by `@layer base`). Both are self-hosted in `app/globals.css`. | derived from codebase |
| Toasts | `sonner` 2.0.8: `toast.success` / `toast.error` | derived from codebase |
| Emoji | None. The ✨ in CONTEXT D-13/D-15 is rendered as the lucide `Sparkles` icon, never as an emoji character. | owner directive |

---

## Component Inventory

Enumerated by `ls apps/web/components/ui/*.tsx | wc -l` — 14 components — @userhq/web@0.5.1 (in-repo primitives; no shadcn CLI, so `npx shadcn info` does not apply) — 2026-11-30.

This is a **non-exhaustive** list of known-good components, not a closed allowlist. The executor may use anything these files or other `apps/web/components/*` modules export.

| Component | Import path | Use in this phase |
|-----------|-------------|-------------------|
| Button (`default`, `outline`, `ghost`, `destructive`; sizes `default` h-9, `sm` h-8, `lg`, `icon`) | `components/ui/button` | Every action. Variant mapping is in the Interaction Contract. |
| Input | `components/ui/input` | Base URL, Model, API key |
| Textarea | `components/ui/textarea` | Write with AI notes |
| Field (label + helper + error, wires `aria-describedby`) | `components/ui/field` | Every Settings → AI input |
| Alert (`destructive` / `neutral` / `success`) | `components/ui/alert` | `ai.secretsKeyMissing`; inline AI errors in the composer and the Translate dialog |
| ConfirmDialog (Radix AlertDialog) | `components/ui/confirm-dialog` | Remove provider; overwrite confirmation |
| Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter | `components/ui/dialog` | Translate with AI target picker |
| Badge | `components/ui/badge` | Not needed; listed so nobody invents a pill |
| NativeSelect | `components/ui/native-select` | Already used by `account/language-preference.tsx` (10-04). No change. |
| PageHeader (title widened to `React.ReactNode` by 10-10) | `components/page-header` | Settings → AI page; dashboard post detail title |
| TabNav | `components/tab-nav` | Settings tabs gain an "AI" entry (`settings.tabAi`) |
| EntryLocaleTabs (gains an optional `action` slot in 10-11) | `components/entry-locale-tabs` | Hosts the Translate with AI button |
| PlainText | `components/plain-text` | Linkified rendering of translated comment bodies and descriptions |

---

## Spacing Scale

Declared values (all multiples of 4, mapped to the Tailwind utilities the codebase already uses):

| Token | Value | Tailwind | Usage in this phase |
|-------|-------|----------|---------------------|
| xs | 4px | `gap-1`, `mt-1` | Icon-to-text gap in TranslationToggle and SourceLocaleNotice; toggle line offset under content |
| sm | 8px | `gap-2`, `p-2` | Button groups, the composer action row, checkbox rows in the target picker |
| md | 16px | `gap-4`, `p-4` | AI switch cards (same as the features form), gaps between form fields |
| lg | 24px | `p-6`, `space-y-6` | Settings → AI provider card padding and vertical rhythm |
| xl | 32px | `pt-8 mt-8`, `mb-8` | Product settings section separator (`border-t pt-8 mt-8`); TabNav bottom margin |
| 2xl | 48px | — | Not used |
| 3xl | 64px | — | Not used |

Exceptions:
- Use the existing control heights as they are: Button `sm` 32px and `default` 36px, plus 28px (`h-7`) for the Translate with AI trigger so it fits the `text-xs` header row of EntryLocaleTabs.
- The inline TranslationToggle button has a 24px minimum target (`min-h-6`), which meets WCAG 2.2 AA target size. It is inline text inside a meta line, not a primary control.
- The product AI switch cards copy the existing features-form card, `min-h-11` (44px) included. 44px is a multiple of 4, and copying the card keeps the two forms identical.
- Existing components keep their internal half-steps (for example `gap-1.5` in EntryLocaleTabs). New code in this phase uses only the values in the table.

---

## Typography

Derived from codebase: `PageHeader`, product settings sections, `post-row.tsx` and the meta lines in `entry-locale-tabs.tsx`.

| Role | Size | Weight | Line Height | Where |
|------|------|--------|-------------|-------|
| Meta / caption | 12px (`text-xs`) | 400 | 1.5 | TranslationToggle line, SourceLocaleNotice, `ai.lastTested`, `ai.replyReady`, `ai.replyLanguage`, the notes label |
| Body | 14px (`text-sm`) | 400 | 1.6 (body default in `globals.css`) | Field helpers, descriptions, `ai.privacyNotice`, comment bodies, dialog rows |
| Section heading | 16px (`text-base`) | 600 | 1.25 (`leading-tight`) | `ai.providerTitle`, `ai.productTitle`, AI switch names |
| Page heading | 24px (`text-2xl`) | 600 | 1.25 (`leading-tight`) | PageHeader `settings.title` on Settings → AI |

Weights: **400 and 600 only** (`font-normal`, `font-semibold`). New markup does not use `font-medium`. Buttons already render 600 through `buttonVariants`, and Field labels render 600.

Translated content keeps the typography of the original it replaces (a post title in `post-row` stays `text-base font-semibold`, and so on). Swapping between translation and original must never change size or weight.

---

## Color

All values are existing CSS variables in `apps/web/app/globals.css`. The light theme is shown; `.dark` and `.charcoal` remap the same variables automatically. Never hard-code hex values in components.

| Role | Value (light) | Token | Usage |
|------|---------------|-------|-------|
| Dominant (60%) | #f6f8f7 | `bg-background` | Page background behind settings, boards and post pages |
| Secondary (30%) | #ffffff / #eaf0ed | `bg-card` / `bg-muted` | Provider card, AI switch cards, the Write with AI notes panel (`bg-muted/40`), dialog surfaces |
| Accent (10%) | #087f75 (dark #14b8a6); text #066a62 | `bg-primary`; `text-[var(--primary-text)]` | See the reserved list below |
| Muted text | #53645f | `text-muted-foreground` | TranslationToggle, SourceLocaleNotice, helpers, lastTested |
| Destructive | oklch(0.505 0.213 27.518) | `destructive` | Remove provider (confirm button and the ghost trigger's text), destructive Alerts for errors |
| Filled-locale dot | `bg-emerald-500` | existing utility in `entry-locale-tabs.tsx` | Reused only for the "already has text" dot in the Translate with AI target list |

Accent reserved for:
1. The **Save provider** button (`ai.save`, Button `default`).
2. The **Write reply** button inside the Write with AI notes panel (`ai.generate`, Button `default` size `sm`).
3. The **Translate** button in the target-picker dialog footer (`ai.translate`, Button `default`).
4. The existing **Post reply / Post comment** submit button, unchanged. On the portal, the product accent from `usePortalAccent` keeps applying through the existing Button styling; do not override it.
5. The inline `ai.errNotConfigured` link to Settings → AI (`text-[var(--primary-text)] underline-offset-2 hover:underline`).
6. Focus rings (`ring-ring`), unchanged.

The accent is **not** used for: the Write with AI trigger (ghost), the Translate with AI trigger (outline), Test connection (outline), the Show original / Show translation toggle (muted text), the SourceLocaleNotice (muted), or the checkboxes, which keep `accent-foreground` as in `product-features-form.tsx`.

`ai.secretsKeyMissing` uses Alert `destructive` because it is a blocking error. The `neutral` Alert shows a CircleCheck icon, which would signal success.

---

## Surfaces and Layout

### S1. Settings → AI (`/dashboard/[ws]/settings/ai`, plan 10-08)
- **Page shell:** mirror `settings/webhooks/page.tsx`.
  - `div.max-w-4xl` → PageHeader (`settings.title`, `ai.pageDesc`) → TabNav with four tabs, General · API Keys · Webhooks · AI, active on AI, `className="mb-8"` → `AiProviderForm`.
  - `generateMetadata` title = `ai.pageTitle`.
  - Add the AI tab to the General, API Keys and Webhooks pages in the same position (last).
- **Provider card:** `section.rounded-lg.border.border-border.bg-card.p-6.space-y-6`, form content capped at `max-w-xl`.
  1. Header: `h2` `ai.providerTitle` (16/600), then `p` `ai.providerDesc` (14/400, muted).
  2. When `secretsKeyConfigured === false`: `<Alert variant="destructive">{ai.secretsKeyMissing}</Alert>` directly under the header.
  3. Fields, stacked with `space-y-4`, each wrapped in `Field`:
     - **Base URL**: `ai.baseUrl`; `Input type="url"`; placeholder `https://api.openai.com/v1`; `dir="ltr"`.
     - **Model**: `ai.model`; `Input`; no placeholder; `dir="ltr"`.
     - **API key**: `ai.apiKey`; `Input type="password" autoComplete="off"`; `dir="ltr"`. It always starts empty and **never** carries a `value` from the server. When configured, the helper is `ai.apiKeyKeep` with `{mask}` = `apiKeyMask`. When not configured, there is no helper.
  4. Privacy line, always rendered: `p.flex.items-center.gap-2.text-sm.text-muted-foreground` with `ShieldCheck` (`size-4 shrink-0`, `aria-hidden`) followed by `ai.privacyNotice`.
  5. Action row `div.flex.flex-wrap.items-center.gap-2`:
     - **Save provider**: Button `default`. Disabled when `!secretsKeyConfigured`, while saving, when Base URL or Model is empty, or when the provider is not configured and the API key is empty.
     - **Test connection**: Button `outline` with `PlugZap size-4`. Only when configured.
     - **Remove provider**: Button `ghost` with `Trash2 size-4` and class `text-destructive ms-auto`. Only when configured. It opens ConfirmDialog.
  6. `ai.lastTested` (12/400, muted) under the action row, only when `lastTestedAt` is set. `{date}` = `Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" })`.
- **Not-configured (empty) state:** the same card with blank Base URL, Model and API key, and only Save provider in the action row. This is the empty state; no separate illustration.

### S2. Product AI switches (`[product]/settings`, plan 10-08)
- A new `section.border-t.border-border.pt-8.mt-8.space-y-4`, placed directly **after** `ProductFeaturesForm`.
  - `h2` `ai.productTitle` (16/600), then `p` `ai.productDesc` (14/400 muted).
- Two rows that copy the features-form card exactly:
  - card: `label.flex.min-h-11.items-start.gap-4.rounded-lg.border.border-border.bg-card.p-4.cursor-pointer` with the same focus-visible outline;
  - control: native `input type="checkbox" role="switch"` (`mt-1 size-4 rounded border-border accent-foreground`);
  - name 14/600, description 14/400 muted.
  - Row 1 is `ai.translationToggle` / `ai.translationToggleDesc`. Row 2 is `ai.repliesToggle` / `ai.repliesToggleDesc`.
  - Both are checked when `product.ai` is undefined.
- **Immediate save, no Save button** (plan 10-08):
  - Each change PATCHes `{ ai: { field } }` optimistically.
  - The checkbox is disabled while its own request is in flight.
  - On success: `toast.success(settings.featuresUpdatedToast)`.
  - On error: revert the checkbox and `toast.error(errorCopy(err))`.
- **Provider missing:** under the rows, `p.flex.items-start.gap-2.text-sm.text-muted-foreground` with `Info size-4` and the whole `ai.errNotConfigured` sentence as a `Link` to `/dashboard/:ws/settings/ai` (accent text). The checkboxes stay editable.

### S3. Translated display (portal and dashboard, plan 10-10)
- **TranslationToggle:** `div.mt-1.flex.flex-wrap.items-center.gap-1.text-xs.text-muted-foreground`, containing:
  - `Languages size-3.5` (`aria-hidden`);
  - `ai.translatedFrom` with `{language}` = `languageName(sourceLocale, viewerLocale)`;
  - an `aria-hidden` middle dot `·`;
  - `button type="button"`, styled `inline-flex min-h-6 items-center font-semibold hover:text-foreground hover:underline underline-offset-2`. Its label is `ai.showOriginal` when the translation is showing and `ai.showTranslation` when the original is showing.
- **Placement:**

  | Site | Position |
  |------|----------|
  | `post-row.tsx` (portal board) | After the badge/meta row, inside the content column |
  | `board-table.tsx` (dashboard) | Under the title link in the title cell |
  | `post-detail-view.tsx` (dashboard) | In the status badge row under PageHeader |
  | `p/[ref]/page.tsx` (portal) | Next to the status badges under the h1 |
  | `comment-item.tsx` | Directly under the comment body, with the body's `pl-12` indent |

- **Scope:** one `TranslationScope` per post or comment. Its toggle swaps that item's title **and** description (or its body) together, and nothing else. State is per item, starts on the translation, and is not persisted.
- **Swap behavior:** an instant text swap with no animation and no layout shift beyond the new text's natural height. Focus stays on the toggle button.
- **Text direction:** every element that renders user content (title text, description paragraph, comment body container) gets `dir="auto"`, so an Arabic translation renders RTL inside an LTR page and the reverse.
- **SourceLocaleNotice (admin only, AIT-07):** `p.flex.items-center.gap-1.text-xs.text-muted-foreground`, `role="note"`, with `Info size-3.5 shrink-0` and `ai.sourceOutsideLocales` (`{language}` from `languageName`). It is placed immediately after the TranslationToggle when present, otherwise in the same slot. It is never shown to non-admins, because `viewer.enabledLocales` is null for them.
- **Never translated:** edit textareas (they always start from the original), `generateMetadata`, canonical URLs, slugs, `VoteButton` titles, `title`/`aria-label` attributes, and merge payloads.

### S4. Write with AI in the reply composer (plan 10-11)
- Rendered only when `aiReplies === true` (admin, switch on, provider configured). Applies to every `CommentComposer` on the dashboard and on the portal.
- The action row becomes `div.flex.items-center.justify-between.gap-2`:
  - left: **Write with AI** trigger, Button `ghost` size `sm`, `Sparkles size-4`, class `text-muted-foreground hover:text-foreground`, `aria-expanded` and `aria-controls` pointing at the panel id;
  - right: the existing Discard and Post buttons, unchanged.
  - When `aiReplies` is false, the row stays `justify-end` exactly as today.
- **Notes panel:** rendered between the main Textarea and the action row when open. Styled `div.flex.flex-col.gap-2.rounded-lg.border.border-border.bg-muted/40.p-4`. It contains:
  1. `label` `ai.notesLabel` (12/600) bound to a Textarea, `rows={3}`, `maxLength={4000}`, placeholder `ai.notesPlaceholder`, `dir="auto"`.
  2. For a reply to a comment whose `sourceLocale` is known: the helper `ai.replyLanguage` (12/400 muted), with `{language}` = `languageName(parent.sourceLocale, viewerLocale)`. PostTimeline passes the parent comment's `sourceLocale` as an optional `replyLocale` prop. When it is unknown, the helper is omitted.
  3. A right-aligned row: Button `ghost` `sm` `common.cancel` (closes the panel), then Button `default` `sm` with `Sparkles size-4` and label `ai.generate`.
- **Opening:** focus moves to the notes textarea. If the main composer already has text, that text is copied into the notes field, so generating never silently discards the admin's draft. `Cmd/Ctrl+Enter` in notes triggers Write reply. Write reply is disabled while notes are empty.
- **Pending:** Write reply shows `LoaderCircle size-4 animate-spin` with `ai.generating`. Both textareas and the trigger are disabled. `aria-busy` is set on the panel.
- **Success:**
  - The returned body replaces the composer text (also through `onDraftChange`).
  - The panel closes and the notes are cleared.
  - Focus returns to the main Textarea with the caret at the end.
  - `ai.replyReady` appears as `p.text-xs.text-muted-foreground[role=status]` directly under the main Textarea. The hint clears on the next edit or on submit.
  - **Nothing is posted.**
- **Error:** shown in the composer's existing `<Alert variant="destructive">` slot as `t(aiErrorMessageKey(code))`, never as raw server text. The panel stays open with the notes intact so the admin can retry.

### S5. Translate with AI in the locale-tab editors (plan 10-11)
- **Trigger:** placed in the new `action` slot at the end of EntryLocaleTabs' header row, before the default-locale label. Button `outline`, class `h-7 gap-1 px-2 text-xs`, `Sparkles size-3.5`, label `ai.translateWithAi`. It renders nothing when the target list is empty. EntryLocaleTabs already hides itself when the product has only one enabled locale, so `ai.noTargets` is never rendered.
- **Dialog:** DialogContent `max-w-md`.
  - DialogHeader: DialogTitle `ai.translateWithAi`, DialogDescription `ai.targetsLabel`.
  - Body: a `fieldset` (sr-only legend `ai.targetsLabel`) listing every target locale, one `label.flex.items-center.gap-2.rounded-md.p-2.hover:bg-muted/50.cursor-pointer` per locale. Each row has:
    - a native checkbox (`size-4 accent-foreground`);
    - the `LOCALE_CATALOG` `nativeName` (14/400, `dir="auto"`);
    - the existing filled dot (`size-1.5 rounded-full bg-emerald-500 ring-2 ring-emerald-500/20`, `title={ui.translationProvided}`) when that tab already has text.
  - Initial selection: empty tabs checked, filled tabs unchecked (`defaultTargetSelection`).
  - DialogFooter: Button `ghost` `common.cancel`, then Button `default` with `Sparkles size-4` and label `ai.translate`. Translate is disabled when nothing is selected.
- **Overwrite guard:** when any selected locale is already filled, Translate first opens ConfirmDialog:
  - title `ai.translateWithAi`;
  - description `ai.overwriteConfirm` with `{languages}` = `Intl.ListFormat(locale, { type: "conjunction" })` over the native names;
  - `confirmVariant="default"`, confirm `ai.translate`, dismiss `common.cancel`, pending `ai.translating`.
- **Pending:**
  - The Translate button shows `LoaderCircle` with `ai.translating`; Cancel and the checkboxes are disabled.
  - The dialog ignores outside-click and Escape until requests finish.
  - Requests run one locale at a time. Each finished locale gets its filled dot as soon as its draft lands, which is the progress indicator.
- **Success:** the dialog closes, `toast.success(ai.translateDone)` fires, and the drafts sit in the editor tabs unsaved. They persist only through the editor's normal Save.
- **Error:** the run stops at the first failure. `<Alert variant="destructive">{t(aiErrorMessageKey(code))}</Alert>` renders above the footer, the dialog stays open, and drafts already received stay in the tabs.
- **Privacy (roadmap):** the button sends only `publicTitle` and `publicDescription`. Internal fields are not read by the callback, and nothing in this UI shows or hints at them.

---

## Copywriting Contract

All copy already exists in 13 locales in the `ai` namespace (plan 10-02) or in existing namespaces. **No new dictionary keys are added.** The English values are shown for review.

| Element | Key | Copy (en) |
|---------|-----|-----------|
| Primary CTA, Settings → AI | `ai.save` | Save provider |
| Primary CTA, composer | `ai.writeWithAi` → `ai.generate` | Write with AI → Write reply |
| Primary CTA, editors | `ai.translateWithAi` → `ai.translate` | Translate with AI → Translate |
| Secondary CTA | `ai.testConnection` | Test connection |
| Settings tab / page title | `settings.tabAi` / `ai.pageTitle` | AI / AI |
| Page description | `ai.pageDesc` | Connect an AI provider to translate feedback and draft replies. |
| Empty state heading (no provider) | `ai.providerTitle` | AI provider |
| Empty state body (no provider) | `ai.providerDesc` | Works with any OpenAI-compatible endpoint, such as OpenAI, OpenRouter, Groq, Ollama or LM Studio. |
| Key helper (configured) | `ai.apiKeyKeep` | Leave empty to keep the current key ({mask}). |
| Privacy line | `ai.privacyNotice` | Post, comment, changelog, FAQ and public roadmap text is sent to this provider. Internal roadmap fields are never sent. |
| Blocking state | `ai.secretsKeyMissing` | The server has no AI_SECRETS_KEY, so provider keys cannot be stored. Ask your administrator to set it. |
| Last tested | `ai.lastTested` | Last tested {date} |
| Success toasts | `ai.saved`, `ai.testOk`, `ai.removed`, `ai.translateDone`, `settings.featuresUpdatedToast` | AI provider saved / Connection works / AI provider removed / Drafts added. Review them and save. / Features updated |
| Product section | `ai.productTitle`, `ai.productDesc` | AI features / These work only when the workspace has an AI provider configured. |
| Product switches | `ai.translationToggle`(`Desc`), `ai.repliesToggle`(`Desc`) | AI translation: Translate posts and comments into every supported language. AI replies: Show Write with AI in the admin reply composer. |
| Provider missing (product, composer) | `ai.errNotConfigured` | Configure an AI provider in Settings → AI first. |
| Translation toggle | `ai.translatedFrom`, `ai.showOriginal`, `ai.showTranslation` | Translated from {language} · Show original / Show translation |
| Admin notice | `ai.sourceOutsideLocales` | Written in {language}, which is not one of this product's enabled languages. |
| Composer notes | `ai.notesLabel`, `ai.notesPlaceholder`, `ai.replyLanguage` | Your notes / Notes or a rough draft, in any language / The reply will be written in {language}. |
| Composer pending / done | `ai.generating`, `ai.replyReady` | Writing… / Draft added. Review it before posting. |
| Editor picker | `ai.targetsLabel`, `ai.translating` | Translate into / Translating… |
| Error: auth | `ai.errAuth` | The provider rejected the API key. |
| Error: rate limit | `ai.errRateLimited` | The provider is rate limiting requests. Try again shortly. |
| Error: unreachable (default) | `ai.errUnreachable` | The provider could not be reached. |
| Error: bad output | `ai.errBadOutput` | The provider returned an unexpected response. |
| Error: URL | `ai.errInvalidUrl` | This URL is not allowed. |
| Destructive confirmation | Remove provider: `ai.removeConfirm` | Title "Remove provider" (`ai.remove`), description "Remove the AI provider? Existing translations stay visible.", confirm `ai.remove` (destructive variant), dismiss `common.cancel`, pending `common.deleting` |
| Overwrite confirmation (not destructive; nothing is saved) | `ai.overwriteConfirm` | "{languages} already have text. Overwrite?" with confirm `ai.translate` (default variant), dismiss `common.cancel` |

Rules:
- Every AI error shown to a user goes through `aiErrorMessageKey(code)`. Unknown codes map to `ai.errUnreachable`. Raw server or provider messages are never shown.
- Language names in `{language}` / `{languages}` use `Intl.DisplayNames(viewerLocale, { type: "language" })`, falling back to the code. The target-picker rows use `LOCALE_CATALOG[code].nativeName`.
- `ai.noTargets` is intentionally unused (the trigger never renders without targets).

---

## Interaction and Accessibility Contract

| Element | Keyboard / ARIA | Motion |
|---------|-----------------|--------|
| TranslationToggle button | Native `button type="button"`; its visible label changes with state, so no `aria-pressed`; 24px min target | None (instant swap) |
| AI switches | `input type="checkbox" role="switch"`, labelled via `aria-labelledby` / `aria-describedby` like the features form | None |
| Write with AI trigger | `aria-expanded`, `aria-controls` | Panel appears without animation; `motion-press` on buttons via `buttonVariants` |
| Notes panel | `aria-busy` while pending; Cmd/Ctrl+Enter submits; focus management as in S4 | — |
| Translate dialog | Radix Dialog focus trap; Escape and outside-click blocked while pending | Existing `motion-dialog` / `motion-overlay` from `dialog.tsx` |
| Confirm dialogs | Existing ConfirmDialog (Radix AlertDialog) | Existing |
| Status hints | `ai.replyReady` uses `role="status"`; SourceLocaleNotice uses `role="note"` | — |
| Inputs with LTR-only content | Base URL, Model and API key get `dir="ltr"` so the Arabic UI does not mirror URLs or keys | — |

The phase adds no new keyframes. All motion comes from existing classes and respects the existing `prefers-reduced-motion` block.

---

## UI Considerations

Applicable state considerations resolved: 15 covered, 3 backstop, 0 unresolved.

| Category | Element(s) | Status | Resolution / Reason |
|----------|------------|--------|---------------------|
| empty | Settings → AI, no provider | ✅ covered | When the provider is not configured, the card shows `ai.providerTitle`/`ai.providerDesc` with blank fields and only Save provider. Test connection and Remove are not rendered. |
| empty | Translate with AI targets | ✅ covered | When the product has a single enabled locale, neither EntryLocaleTabs nor the Translate with AI trigger renders. |
| loading | Save / Test / Remove / Write reply / Translate | ✅ covered | Each pending action shows `LoaderCircle` with its pending label and disables its controls until the request settles. |
| loading | Translation not ready yet | ✅ covered | While no current translation exists, the original text renders with no toggle and no spinner (D-08). |
| error | Provider form, composer, Translate dialog | ✅ covered | Errors render the mapped `ai.err*` copy (Copywriting Contract) in a destructive Alert or toast, never raw server text. |
| error | Product AI switch PATCH failure | ✅ covered | A failed switch PATCH reverts the checkbox and shows `errorCopy(err)` in an error toast. |
| blocked | Server lacks AI_SECRETS_KEY | ✅ covered | Without AI_SECRETS_KEY, a destructive Alert shows `ai.secretsKeyMissing` and Save provider is disabled. |
| blocked | Product switches without provider | ✅ covered | Without a workspace provider, the product AI section shows the `ai.errNotConfigured` link to Settings → AI and the switches stay editable. |
| populated | Configured provider | ✅ covered | A configured provider shows Base URL and Model values, the key helper with only the mask, an empty password input, and lastTested when set. |
| populated | Translated post or comment | ✅ covered | A translated item shows the viewer-locale text with "Translated from {language} · Show original"; toggling swaps that item's title and description or its body together. |
| partial | Stale or same-language translation | ✅ covered | A stale translation (hash mismatch) or a source locale equal to the viewer locale renders the original with no toggle. |
| partial | Translate run fails midway | ✅ covered | When a Translate run fails midway, it stops, drafts already received stay in their tabs, and the error shows in the open dialog. |
| privacy | Notice audience | ✅ covered | SourceLocaleNotice renders only when `viewer.enabledLocales` is an array, which happens only for admins. |
| privacy | API key field | ✅ covered | The API key input never has a `value` attribute from the server and is cleared after a successful save. |
| destructive | Write with AI over an existing draft | ✅ covered | Opening the notes panel copies any existing composer text into the notes, so the generated reply never discards the admin's draft unseen. |
| long-text | Translated titles and descriptions in board rows | 🧪 backstop | Translations can be longer than originals (de, ru). Rows keep `line-clamp-2 break-words`, and the toggle line wraps with `flex-wrap` without overlapping badges. |
| rtl | Arabic translation in an LTR page, or Latin text in the Arabic UI | 🧪 backstop | User-content containers use `dir="auto"`, and URL/model/key inputs use `dir="ltr"`. Needs a visual check on a post with an Arabic translation viewed in `ar` and in `en`. |
| overflow | Target picker with 12 targets | 🧪 backstop | The fieldset scrolls inside DialogContent (`max-h-[60vh] overflow-y-auto`) on small screens, and the footer stays visible. |

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| shadcn official | none (no CLI, no `components.json`; primitives are hand-authored in-repo) | not applicable |
| third-party | none | not applicable |

No packages are installed for the UI in this phase.

---

## Checker Sign-Off

- [ ] Dimension 1 Copywriting: PASS
- [ ] Dimension 2 Visuals: PASS
- [ ] Dimension 3 Color: PASS
- [ ] Dimension 4 Typography: PASS
- [ ] Dimension 5 Spacing: PASS
- [ ] Dimension 6 Registry Safety: PASS
- [ ] Dimension 7 Inventory Provenance: PASS

**Approval:** pending
