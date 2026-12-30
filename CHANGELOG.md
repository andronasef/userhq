# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [v0.8.0] - 2026-12-31

### Added

- Optional Discord and Apple sign-in. Set `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`, or `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY`; each button appears only when its group is set. Existing installs need no change.
- Command bar in the dashboard: press Cmd+K or Ctrl+K, or use the search button in the header, to jump to your workspaces, the current workspace's products and pages, and settings.

### Changed

- The privacy policy and terms now list the four sign-in providers.
- On phones, the dashboard header no longer shows the theme button, to make room for the command bar. The theme choice is still in the account menu.

### Removed

- Theme switcher (System, Light, Dark, Charcoal) from the portal footer. The theme dropdown in the portal header is unchanged.

## [v0.7.0] - 2026-12-15

### Added

- API keys can have a public name and an optional picture (Settings -> API Keys, on create or via Edit). Posts, comments and replies made with the key show them as the author on the portal and dashboard instead of the internal key name, and editing them updates content the key already made.

## [v0.6.0] - 2026-12-02

### Added

- Self-hosted Cairo font for Arabic text, in place of the system fallback.
- Backup AI providers on Settings -> AI: add up to 3 providers per workspace (a primary and two backups) and reorder them. When the primary is unreachable, rate limited, rejects its key, lacks the model or returns an unusable answer, Write with AI, Translate with AI and automatic translation move on to the next provider in order. Each provider has its own Test connection, and the usage table has a Provider column with one row per attempt. An existing single provider becomes the primary.
- Translate missing now on Settings -> AI: queues this workspace's posts and comments that have no current translation right away, instead of waiting for the 12-hour sweep. Only your own workspace is affected, and it can run 3 times a minute.
- Posts and comments show in your own language on the portal and in the dashboard, with a "Translated from {language} · Show original" toggle. The original stays until a current translation exists, and an edited post shows the original again until it is re-translated. Admins see a notice when something is written in a language the product has not enabled, including languages the portal itself is not translated into. Your stored account language now also decides which translation you read when you have no language cookie.
- Your language is stored on your account and follows you to new devices. Comment emails and push notifications now arrive in that language, using the translated post title and comment text when a current translation exists.
- AI provider settings per workspace (Settings -> AI): any OpenAI-compatible endpoint, with the API key encrypted at rest (needs `AI_SECRETS_KEY`), a Test connection button, and per-product switches for AI translation and AI replies. Post, comment, changelog, FAQ and public roadmap text is sent to the provider; internal roadmap fields never are.
- AI usage on Settings -> AI: request and failure counts, prompt and completion token totals, a 30-day daily chart of successful and failed calls, a breakdown by feature, and the 50 most recent calls with a Failures only filter. Each AI call (test connection, replies, translations) is logged with its outcome, model, tokens and duration, never the text or the API key, and kept for 30 days.
- Posts and comments are translated into every supported language in the background. A 12-hour sweep backfills older content and re-translates edited content.
- Write with AI in the admin reply composer, on the dashboard and the portal: type rough notes in any language and get a reply in the language of the post or comment you are answering. The draft lands in the composer for review and is never posted automatically.
- Translate with AI in the changelog, FAQ and roadmap editors: pick target languages and get drafts in those tabs, saved only through the normal Save. Tabs that already have text are left alone unless you select them and confirm. Only public roadmap text is sent.
- Board and FAQ search matches any language, including stored translations.

### Changed

- The Requests and Comments tabs on the workspace dashboard show posts and comments in your language, using the stored translation when a current one exists.
- The request page in the dashboard shows the submitter's email and country, the same as the Requests tab. API keys and the public portal never receive them.
- "Translated from {language} · Show original" now lives inside the post page, above the description, instead of under each board row.
- Board search now covers translated titles and descriptions, so a post can be found in any supported language. The migration that adds this applies at boot.

### Fixed

- In Arabic, the dashboard and portal header controls now sit at the far end of the header instead of bunching beside the product name. Sidebar, workspace switcher, submenu arrows and other end-aligned controls mirror correctly, and letter spacing no longer breaks Arabic letter joins.
- AI calls to reasoning models (DeepSeek and similar) no longer come back empty or cut off. Test connection and Translate with AI now succeed reliably on these models.
- A wrong model name in AI settings is now reported as such, instead of as an unreachable provider. An overloaded provider (503/529) is retried later, like a rate limit.
- A translated post's page title and upvote button label now use the reader's language.
- Docker deployments now pass `AI_SECRETS_KEY`, `AI_ALLOW_PRIVATE_PROVIDER_URLS` and `EMAIL_ENABLED` to the API container. Before, AI settings said the server had no `AI_SECRETS_KEY` even when it was set, and comment emails could not be turned on.

## [v0.5.1] - 2026-11-29

### Added

- Installable admin dashboard PWA: web manifest, PNG app icons, and the service worker now registers on dashboard load. The manifest link is rendered in `<head>` (not the streamed body metadata, which browsers ignore), so Chrome and Edge offer Install. On iPhone, add to Home Screen to receive push notifications.
- Dashboard asks for push notifications: a prompt appears shortly after opening the dashboard when this device isn't receiving push ("Not now" snoozes it for 3 days), and again right after following a product. If the browser has blocked notifications, it explains how to allow them.
- App version shown at the bottom of Account settings.
- Portal users are asked to turn on push notifications after they vote, submit a request or comment, so they hear about replies and status changes without email.

### Changed

- Comment emails are off by default (`EMAIL_ENABLED=false`): nothing is queued or sent, and the email settings are hidden. Set `EMAIL_ENABLED=true` with working SMTP to turn them back on.

### Fixed

- Push notifications silently stopped after the server VAPID key changed: stale browser subscriptions are now replaced and the account page re-registers the device with the server. Notifications now show the UserHQ icon.
- Dashboard on phones: dialogs scroll instead of running off-screen and their buttons no longer touch, URL fields with a prefix no longer push the page sideways, and long titles, emails, URLs, slugs and button rows wrap instead of overflowing. The board list shows status and votes under each title, workspace request filters sit in a tidy two-column grid, and the account-page header keeps theme and language in the account menu.
- Hydration errors on the Account page (nested back button) and post pages (nested comment list items).

## [v0.5.0] - 2026-11-15

### Added

- **Product analytics and diagnostics**: Google Tag Manager/GA4 (loaded through Partytown), Microsoft Clarity on every public portal screen (posts, changelog entries and filtered or searched views included; never admin, account, login, invite or unsubscribe pages), and New Relic browser monitoring with optional API APM. A fixed, privacy-allowlisted event catalogue covers browsing, search, sign-in outcomes, votes, comments, feedback, workspace setup, triage, public decisions, changelog publication and notification returns, with success events confirmed by the API. Adds a read-only `analytics:report` backlog and response-time report. Enabled by default in production (`ANALYTICS_ENABLED=false` disables); GTM tags must still be configured and published. See `docs/analytics.md`.
- **Upgrade steps**: set `ANALYTICS_ID_SALT` (random, stable) on the web container; set `NEW_RELIC_LICENSE_KEY` only for API APM. In Google Tag Manager `GTM-TNBWG655`, publish the `userhq_event` trigger and GA4 Event tag described in `docs/analytics.md`. No database migration.
- **Environment**: `ANALYTICS_ENABLED`, `ANALYTICS_ID_SALT`, `NEW_RELIC_LICENSE_KEY`, `NEW_RELIC_APP_NAME`, `NEW_RELIC_ENABLED`, `APP_RELEASE`.

### Changed

- Removed the `ci` GitHub Actions workflow; `release.yml` now only creates the GitHub Release.
- Privacy text in all 13 languages now discloses these providers and purposes.

## [v0.4.1] - 2026-11-10

### Added

- **Multi-locale Markdown User Guide**: Converted the in-app platform & API guide (`/guide`) to a localized Markdown architecture with complete documentation across all 13 supported languages (`en`, `ar`, `de`, `es`, `fr`, `ja`, `ko`, `pt`, `ru`, `zh`, `fil`, `hi`, `id`), featuring full bidirectional RTL layout support for Arabic, an interactive Swagger API explorer component, categorized navigation, and quick links.
- **Language Switcher in User Menu & Account Settings**: Added a language selection submenu to the user profile avatar dropdown across the entire application and a dedicated language preference card in user `/account` settings, allowing team members and admins to switch their preferred interface language without cluttering the main navigation header.

### Changed

- **Portal interface follows the visitor's language**: The portal UI is shown in the visitor's own language even when that language is not enabled for the product, and the language switcher lists every supported language. A product's enabled languages now only decide which translated content is shown; entries without a translation still fall back to the product's default language.

## [v0.4.0] - 2026-11-10

### Added

- **Multi-Language Platform UI & Entry Localization**: Full bidirectional internationalization supporting 13 languages (English, Arabic RTL, German, Spanish, French, Portuguese, Russian, Hindi, Filipino, Indonesian, Japanese, Korean, and Simplified Chinese). Features automatic visitor language detection (query parameter cascade > `userhq_locale` cookie > browser `navigator.languages` > product default locale > `en`), compact language switchers in header and public portal, product-level language controls in settings, multi-locale authoring tabs in Changelog, FAQ, and Roadmap studios, and seamless public portal fallbacks with an "Original" badge.
- **Server-side portal localization**: Public roadmap, changelog and FAQ endpoints accept `?lang=` and return already-localized text with `resolvedLocale` and `isFallback`; the stored `translations` map is no longer exposed publicly. The portal is limited to the product's enabled languages, the "Original" badge compares against the product's default language, and the visitor's language is read on the server to avoid an English flash and layout shift for right-to-left languages.
- **Localized interface strings**: Visitor-facing portal text, the theme toggle, the user menu and the language-settings form are translated into all 13 languages, and translation keys are now type-checked. Sidebar and portal tab labels that previously always showed English now translate.
- **Default-language change preview**: Changing a product's default language promotes existing translations into the main fields and keeps the previous text as a translation; `GET .../locales/swap-preview?target=<locale>` reports how many entries are promoted or fall back before you commit.
- **Safer language settings**: Translation keys are restricted to supported languages with the same length limits as the main fields, and a product's default language must be one of its enabled languages.

- Product user badges with exact or regex name/value attribution rules, signed links, a product users directory and manual grants/revocation.
- Badge chips on post details and comments.

### Security

- Signed httpOnly guest attribution cookies, verified binding after sign-in, and removal of public self-claim.
- Anchored, capped regex matching, throttled public attribution and timestamp checks for signed links.
- Manual grants require membership or product participation; API keys receive no directory email.

### Upgrade notes

- The merged migration sequence is `0025_green_spot` (localization), `0026_jazzy_wildside` (badging tables), then `0027_badge_rule_key_match_type`. Existing databases from the previous `main` apply all three at API startup. A development database that already applied the separate badging branch's old 0025/0026 history needs migration reconciliation or a fresh disposable database before using this merged history; see the deployment guide.
- Signed rules require `{param}_ts` and HMAC-SHA256 over `value + "." + timestamp`; update link generators.
- Regex rules now match the entire input. Migration 0027 adds the parameter-name match mode; normal startup migration application is sufficient. No new environment variables.

## [v0.3.1] - 2026-11-09

### Added

- **Author Contact & Geolocation in Feedback Triage**: Requests and comments in the workspace dashboard now display the author's verified contact email (with 1-click mailto) and IP-based geographic location (country/city badge) for private workspace admin context.
- **Platform User Guide & Interactive Swagger Explorer**: Dedicated `/guide` route restricted to workspace owners and admins, featuring comprehensive guidance for workspace setup, feedback triage, portal management, and an interactive OpenAPI 3.1 Swagger explorer with cURL, TypeScript, and Python code snippets.
- **Workspace overview tabs**: Requests (All Boards) is now the primary landing tab on `/dashboard/[ws]`, followed by Comments, then Products.
- **Charcoal appearance**: A neutral near-black fourth theme alongside System, Light and the existing navy Dark theme, with saved device preference and readable product accents.
- **Public header theme menu**: Visitors and signed-in customers can choose all four themes from the same compact icon menu used in the dashboard. The footer selector remains available and stays synchronized.

### Fixed

- **Post navigation**: Workspace requests and comments link to the correct dashboard post route and offer a separate public-portal action. Admin board rows and post details also provide public links when Feedback is enabled; old dashboard `/posts` URLs redirect to `/board`.

## [v0.3.0] - 2026-11-08

### Added

- **Workspace feedback dashboard**: Review requests and comments across products, filter and paginate the inbox, reply to customers, and manage shared Needs attention state separately from personal read state.
- **Product feature controls**: Workspace owners and admins can enable Board, Roadmap, Changelog and FAQ independently for each product. Disabled modules are hidden from public navigation and blocked by public API gates while admin management retains the data.
- **Themes**: Light, dark and system appearance across the dashboard and public portals, with readable brand text and focus indicators on normal, muted and tinted surfaces.
- **Browser push**: Notification preferences, product following and same-origin notification click targets, with queued delivery and stale-subscription cleanup.
- **Workspace automation API**: Scoped API keys, product restrictions, integration attribution, feedback exports, and automation for requests, comments, roadmap, changelog, FAQ and product settings.
- **Signed webhooks**: Product-filtered subscriptions, one-time signing secrets, secret rotation, delivery logs, retries, manual redelivery and scheduled changelog publication events.

### Fixed

- API keys deny unclassified routes, cannot impersonate their creators, and enforce tenant and product boundaries. Empty restriction inputs are rejected; malformed stored restrictions deny access.
- Webhook and push delivery validate public HTTPS destinations, pin validated DNS results, reject redirects and bound request duration and response size.
- Push registration rejects endpoint takeover attempts. Account switching with matching browser keys replaces the subscription and discards the previous owner's queued deliveries.
- Inbox replies share the comment pipeline; attention handling, reply visibility and historical attention backfill are consistent across entry points.
- API-key rate limits use shared PostgreSQL storage across API instances. Concurrent integration-actor initialization handles both identity uniqueness constraints.
- Integration tests use owned loopback listeners and wait for PostgreSQL clients to close before deleting temporary databases.

### Upgrade requirements

- **Configure persistent `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` before deploying to production.** The API refuses to start without both; API-backed sign-in will fail while it is unavailable. Reuse the same pair across redeployments. See [deployment configuration](docs/deploy.md#browser-push-vapid-startup-requirement).
- Apply the committed database migrations through the API container's normal startup migration step. Back up the database and uploads before upgrading. Legacy empty product-restriction lists are normalized to unrestricted (`null`) to preserve their previous behavior.

These release notes were added after the published tag; `v0.3.0` continues to identify its original commit.

## [v0.2.2] - 2026-10-26

### Fixed

- **Changelog saving**: Release notes containing uploaded images (or images/links with empty attributes) no longer fail to save with "Check the highlighted fields" (`64bb4cd`).

## [v0.2.1] - 2026-10-23

### Added

- **Legal pages**: Public `/privacy` and `/terms` pages linked from the homepage footer (for the Google OAuth consent screen); `privacy` and `terms` are now reserved workspace slugs (`d156b68`).
- **Device info on feedback**: Capture and display user device info on board posts and comments (`bf1db7b`).
- **Custom button text color**: Product branding now supports a custom button text color (`6aa67d0`).

### Fixed

- **Portal dialog theming**: Product accent colors and ring tokens now propagate to portal dialogs (`81e4651`).

## [v0.2.0] - 2026-10-20

### Added

- **Homepage Hero & Interactive Product Showcase**: Redesigned landing page hero section with atmospheric canvas, radial bloom, and refined typography. Added an interactive tabbed `ProductShowcase` component previewing Feedback, Roadmap, Changelog, and FAQ tabs with simulated real-time interaction and a canonical `/{company}` browser preview pill. Integrated Increasing Labs partnership attribution and access request CTA (`7ec8ca7`).
- **Purposeful Interface Motion**: Added smooth, accessible animations across dialogs, drawers, dropdown menus, button press states, and public portal sections with immediate keyboard focus handling and `prefers-reduced-motion` compliance (`f27bd85`).
- **Changelog Studio & Public Feed (Phase 5)**: Admin changelog management with TipTap rich-text editing, WebP inline images, tag management, auto-saving drafts, and a public timeline feed with dedicated permalink articles.
- **FAQ Knowledge Base (Phase 5)**: Drag-and-drop FAQ manager with LexoRank ordering for categories and questions, and a public accordion portal featuring instant search and highlighted query terms.
- **Dual-Layer Roadmap & Notification Hub (Phase 4)**: Private drag-and-drop Kanban board for internal planning, leakage-proof public roadmap view, post linking with automated status updates, stakeholder notification fan-out, and "My Activity" stream.
- **Feedback Board & Community Discussions (Phase 3)**: Customer post submissions, debounced upvoting with concurrency rate-limiting, nested comments, post merging, admin moderation, and transactional email notifications via Brevo SMTP with RFC 8058 one-click unsubscribe.
- **Multi-Tenant Workspaces & Platform Management (Phase 2)**: Invite-only workspace onboarding, custom product portals, team invites with role protection, custom status pipelines, and global platform owner console.

### Changed

- **Brand Identity**: Applied the unified UserHQ brand identity across the web app with custom SVG mark, bundled local variable fonts (Manrope and Space Grotesk), Calm Teal accents, green-tinted paper surfaces, and a fixed navy face (`#0F182A`).
- **Navigation & Layout**: Added originating project breadcrumbs, back navigation from account settings to originating portals, full-width responsive Kanban columns, and eliminated unwanted tab scrollbars.

### Fixed

- **Native Development Startup**: Streamlined native dev startup and config loading from root `env.local.dev` for both Vite and NestJS servers (`21ff978`).
- **Database Migrations at Boot**: Applied committed migrations prior to native dev startup to prevent OAuth callback failures against outdated schemas.
- **Reverse Proxying**: Fixed development API and upload proxying to NestJS so social sign-in and media uploads function seamlessly.
- **Package Watchers**: Preserved shared package builds when starting watchers to prevent API startup import errors.
- **Data Integrity & Security**: Escaped SQL wildcards in roadmap searches, hardened LexoRank code unit sorting, enforced upload rate limiting (10/min), and soft-deleted products when workspaces are removed.

---

## [v0.1.0] - 2026-10-02

### Added

- **Walking Skeleton Stack**: End-to-end foundation running vinext (RSC) web frontend, NestJS API server, PostgreSQL, and Caddy reverse proxy in Docker.
- **Authentication**: Google and GitHub OAuth authentication powered by Better Auth, session validation, protected routes, and user profile menu.
- **Media Upload Pipeline**: Secure image upload validation, automatic conversion to WebP using Sharp, and persistent Docker volume storage.
- **Database Engine**: PostgreSQL with Drizzle ORM, boot-time migration runner safeguarded by PostgreSQL advisory locks, and health check endpoints.
- **CI/CD & DevOps**: GitHub Actions CI workflow, test matrix, production deployment runbooks for Oracle Cloud VPS, and tag-driven GitHub Releases.
