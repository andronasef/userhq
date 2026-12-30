<div align="center">

# UserHQ

**Modern, open-source customer feedback, public roadmap, and changelog platform.**

Turn user requests into actionable roadmaps and shipped updates — without the noise of traditional support tickets.

[![Bun](https://img.shields.io/badge/Bun-1.4+-black?logo=bun)](https://bun.sh)
[![Next.js](https://img.shields.io/badge/Next.js-16.x_(vinext)-black?logo=next.js)](https://github.com/cloudflare/vinext)
[![NestJS](https://img.shields.io/badge/NestJS-12.x-E0234E?logo=nestjs)](https://nestjs.com)
[![Drizzle ORM](https://img.shields.io/badge/Drizzle_ORM-0.45+-C5F74F?logo=drizzle)](https://orm.drizzle.team)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-4169E1?logo=postgresql)](https://www.postgresql.org)
[![Better Auth](https://img.shields.io/badge/Better_Auth-1.7+-green)](https://better-auth.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0+-blue?logo=typescript)](https://www.typescriptlang.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[Features](#key-features) • [Architecture](#architecture--tech-stack) • [Monorepo Structure](#monorepo-structure) • [Getting Started](#getting-started) • [Self-Hosting](#self-hosting--deployment) • [Roadmap](#roadmap)

</div>

---

## 💡 What is UserHQ?

**UserHQ** gives B2B SaaS teams, indie hackers, agencies, and creators a clean, branded portal where customers can submit suggestions, upvote requested features, track a public roadmap, read product release notes, and browse an FAQ.

Behind the scenes, your product and engineering team manages ideas privately with a dual-layer Kanban board linked directly to the same underlying customer data.

> **Core Value**: Admins see what users actually need ranked by real demand, and close the loop publicly: **Feedback in → Roadmap planned → Changelog shipped**.

---

## Documentation

- [Documentation index](docs/README.md): choose a guide by role or task.
- [User guide](docs/user-guide.md): customer and workspace-admin workflows.
- [API quickstart](docs/api-quickstart.md) and [automation API reference](docs/automation-api.md): credentials, examples, scopes and endpoints.
- [LLM guide](docs/llm-guide.md) and [llms.txt](llms.txt): integration context and a repository documentation index for assistants.
- [Analytics and diagnostics](docs/analytics.md): provider setup, event definitions, privacy boundaries and operational metrics.
- [Deployment runbook](docs/deploy.md) and [changelog](CHANGELOG.md): configuration, upgrade requirements and release history.

## ✨ Key Features

### 🗳️ Customer Feedback Board
- **Idea Submission & Upvoting**: Allow users to propose ideas, vote on features, and prevent duplicate requests.
- **Categorization & Filtering**: Filter by categories and sort by *Top Voted* or *Newest*.
- **Admin Moderation & Badges**: Engage directly with users in comment threads with official team badges. Product user badges also support attribution rules, signed links and a product users directory; see the [user guide](docs/user-guide.md#recognize-product-users-with-badges).
- **Multi-Language**: 13 languages with right-to-left support, a language switcher, per-product enabled languages and translated roadmap, changelog and FAQ entries with an "Original" fallback; see the [user guide](docs/user-guide.md).
- **AI Translation & Replies**: Connect any OpenAI-compatible provider to translate posts and comments into all 13 languages, draft admin replies with *Write with AI* and draft changelog, FAQ and roadmap translations with *Translate with AI*. Provider keys are encrypted at rest, internal roadmap fields are never sent, and only signed-in owners and admins can use it; see the [user guide](docs/user-guide.md#translate-feedback-and-draft-replies-with-ai).
- **Status Badges**: Real-time status tags (*Under Review*, *Planned*, *In Progress*, *Shipped*).

### 🗺️ Dual-Layer Roadmap
- **Internal Kanban Board**: Move items between custom stages while keeping internal discussions, assignees, and deadlines private.
- **Feedback Linking**: Link one or more customer feedback posts to roadmap items. When the roadmap item updates, linked posts update automatically.
- **Public vs. Private View**: Switch any roadmap item to public with a single click.
- **Strict Privacy Guarantee**: Public views are strictly allowlisted at the database and API query layer — private notes, assignees, and internal deadlines never leak to public endpoints.

### 📣 Visual Rich-Text Changelog
- **Rich Editor**: Powered by [Tiptap](https://tiptap.dev) with support for formatted text, links, and inline media.
- **Automated WebP Optimization**: Images uploaded to changelog posts are automatically converted to optimized WebP formats on the server.
- **Categorized Releases**: Tag entries (*New Feature*, *Improvement*, *Fix*) and publish directly to a public feed.

### ❓ Self-Serve FAQ
- Group common questions and answers into categories so users can resolve inquiries without filing duplicate feedback.
- Fast instant search across FAQ entries.

### 🏢 Multi-Product Tenancy
UserHQ provides a clean 3-tier tenancy hierarchy:
```text
User (Global platform account via OAuth)
  └─ Workspace (Company identity, team members, settings)
       └─ Product (Dedicated public portal: Board, Roadmap, Changelog, FAQ)
```
- **Global User Accounts**: End users sign in once with Google or GitHub (plus Discord and Apple when the operator enables them) and can interact with any product portal across workspaces.
- **Multiple Products per Company**: One workspace can manage multiple distinct app portals with independent branding, boards, and roadmaps.

### Workspace Operations and Automation
- **Workspace Inbox**: Review requests and comments across products; shared attention state and personal read state serve different workflows.
- **Per-Product Modules**: Enable Board, Roadmap, Changelog and FAQ independently without deleting their stored content.
- **Appearance and Notifications**: System, Light, navy Dark and neutral Charcoal themes, a public-header theme icon, browser push preferences and product following. Check [Unreleased](CHANGELOG.md#unreleased) for post-release additions awaiting deployment.
- **API and Webhooks**: Scoped integration keys, product restrictions, feedback exports, signed event delivery and delivery logs.

---

## 🏗️ Architecture & Tech Stack

UserHQ is architected as a high-performance monorepo with clean separation between the frontend presentation layer and the hardened API server.

```
                           ┌───────────────────────────────┐
                           │          Traefik /            │
                           │       Reverse Proxy           │
                           └───────┬───────────────┬───────┘
                                   │               │
                    /api/*, /uploads/*          /* (All web routes)
                                   │               │
                                   ▼               ▼
                        ┌──────────────────┐ ┌───────────────────┐
                        │    apps/api      │ │     apps/web      │
                        │    (NestJS 12)   │ │  (Next.js 16 via  │
                        │                  │ │     vinext)       │
                        └────────┬─────────┘ └─────────┬─────────┘
                                 │                     │
                  Better Auth, Drizzle, Sharp          │ RSC fetch /
                                 │                     │ Cookie proxy
                                 ▼                     ▼
                        ┌──────────────────┐ ┌───────────────────┐
                        │   PostgreSQL 18  │ │  packages/types   │
                        │  & Local Storage │ │  (Shared Zod DTOs)│
                        └──────────────────┘ └───────────────────┘
```

| Layer | Technology | Rationale |
|---|---|---|
| **Package Manager** | [Bun](https://bun.sh) | Ultra-fast dependency resolution, native monorepo workspace support, and text-based `bun.lock`. |
| **Frontend Web** | [Next.js 16](https://nextjs.org) + [vinext](https://github.com/cloudflare/vinext) | React Server Components (RSC) and App Router built on Vite for lightning-fast HMR and standalone Node container builds. |
| **Styling & UI** | [Tailwind CSS v4](https://tailwindcss.com) + [Radix UI](https://www.radix-ui.com) | Modern CSS utility engine with accessible headless UI primitives and Lucide icons. |
| **Backend API** | [NestJS 12](https://nestjs.com) | Decoupled, modular enterprise architecture with native Standard Schema (Zod) validation and serialization. |
| **Database & ORM** | [PostgreSQL 18](https://www.postgresql.org) + [Drizzle ORM](https://orm.drizzle.team) | Schema-as-code with type-safe SQL queries, explicit column allowlists, and migrations. |
| **Authentication** | [Better Auth](https://better-auth.com) | Unified OAuth (Google, GitHub, optional Discord and Apple) with database-backed sessions managed securely in the API. |
| **Media Processing** | [Sharp](https://sharp.pixelplumbing.com) | High-performance server-side WebP image conversion and EXIF stripping. |

---

## 📁 Monorepo Structure

```text
userhq/
├── apps/
│   ├── api/             # NestJS 12 API server (auth, business logic, uploads)
│   └── web/             # Next.js 16 app built with vinext (RSC, App Router, UI)
├── packages/
│   ├── db/              # Drizzle ORM schema, migrations, and database connection pool
│   └── types/           # Shared Zod contracts, DTOs, and public response models
├── .planning/           # Product specifications, architecture research, and roadmap
├── docker-compose.yml   # Local development services (Postgres, Mailpit)
├── package.json         # Workspace manifest with catalog versions
└── README.md
```

---

## 🚀 Getting Started

### Prerequisites
- [Bun](https://bun.sh) (`v1.4+`) installed
- [Docker](https://www.docker.com/) & Docker Compose (for local PostgreSQL)
- Node.js `24.x LTS` (runtime for containers)

### 1. Clone the Repository
```bash
git clone https://github.com/andronasef/userhq.git
cd userhq
```

### 2. Install Dependencies
Always use **Bun** to install monorepo dependencies:
```bash
bun install
```

### 3. Start Local Infrastructure
Launch PostgreSQL and Mailpit using Docker Compose:
```bash
bun run dev:services
```

### 4. Configure Environment Variables
Copy example environment files and update your credentials:
```bash
cp .env.example env.local.dev
```

Both dev servers load the root `env.local.dev` file. Set `PUBLIC_URL=http://localhost:3000`, keep `API_INTERNAL_URL=http://localhost:4000`, and add your OAuth credentials. Register callbacks at `http://localhost:3000/api/auth/callback/google` and `http://localhost:3000/api/auth/callback/github` with the respective providers. This local file is ignored by Git.

### 5. Generate and Apply Database Migrations
```bash
bun run build:packages
bun run dev:migrate
```

### 6. Run the Development Environment
```bash
bun run dev
```

The web application will be accessible at `http://localhost:3000` and the API at `http://localhost:4000`.

`bun run dev` builds shared packages and applies committed migrations to the configured development database before starting the servers and watchers.

---

## 🛡️ Security & Privacy Guarantees

- **Allowlisted Public Models**: Endpoints serving public feedback and roadmaps explicitly specify allowed database columns. Internal notes, sprint assignments, and target deadlines can never be leaked.
- **Tenant Isolation**: Every database query is strictly scoped by workspace and product IDs, enforced by NestJS guards and tested via automated cross-tenant security suites.
- **Credential Separation**: The frontend web application never receives database credentials. All database interactions remain strictly contained inside the API container.

---

## 🚢 Self-Hosting & Deployment

UserHQ is designed to run affordably on any VPS or self-hosted Docker platform (such as [Dokploy](https://dokploy.com) or Coolify):

- **Zero Vendor Lock-in**: Uses local filesystem volume storage for uploaded media — no mandatory S3 or cloud vendor fees.
- **Two Docker Containers**: One for `apps/web` (standalone Node output) and one for `apps/api`.
- **Persistent Volumes**: Named Docker volumes preserve both PostgreSQL data and uploaded WebP images across updates.

---

## 🗺️ Roadmap

Implemented capabilities include workspace/product management, feedback and votes, the private/public roadmap, changelog and FAQ, workspace inbox, per-product module controls, themes, browser push and scoped automation. See the [changelog](CHANGELOG.md) for shipped versions and the [user guide](docs/user-guide.md) for using them. Planning artifacts under `.planning/` are implementation history, not a promise that an unimplemented capability is available.

---

## 🤝 Contributing

Contributions, feature suggestions, and bug reports are welcome!
1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'feat: add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).
