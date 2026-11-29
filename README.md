<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="frontend/public/void%20logo%20white.png">
    <source media="(prefers-color-scheme: light)" srcset="frontend/public/void%20logo.png">
    <img src="frontend/public/void%20logo.png" alt="VOID logo" width="120" height="120">
  </picture>
</p>

<h1 align="center">VOID</h1>

<p align="center"><strong>Your models. Your workflow. One workspace.</strong></p>

<p align="center">
  <a href="https://void-omega-puce.vercel.app"><strong>Live App (void-omega-puce.vercel.app)</strong></a> ·
  <a href="#features">Features</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#commands">Commands</a> ·
  <a href="docs/void-capabilities.md">29-Tool Inventory</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16-black?logo=next.js" alt="Next.js 16">
  <img src="https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white" alt="React 19">
  <img src="https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Express-5-222222?logo=express" alt="Express 5">
  <img src="https://img.shields.io/badge/Supabase-Auth%20%26%20RLS-3ecf8e?logo=supabase&logoColor=white" alt="Supabase">
</p>

**VOID** is a multi-model AI assistant and Bring-Your-Own-Key (BYOK) workspace that combines streaming chat, web & academic research, multi-agent orchestration, visual creation (diagrams, charts, slides, posters, and 3D/web artifacts), voice conversations, and an isolated browser workspace into a single application.

> **Deployed URL:** [https://void-omega-puce.vercel.app](https://void-omega-puce.vercel.app)

---

## Why VOID?

- **Bring your own providers, pay zero markups:** Connect OpenAI, Google Gemini, Anthropic, Groq, Mistral, OpenRouter, ElevenLabs, or any custom OpenAI-compatible endpoint. Credentials are encrypted with **AES-256-GCM** on the server and scoped strictly to your authenticated Supabase account.
- **Orchestrate & route every turn:** Run in **Auto**, **Fast**, **Deep**, or **Manual** mode, assign specialist roles (`researcher`, `analyst`, `fact-checker`, `answer-writer`, or custom roles), and define ordered fallback chains.
- **Create real deliverables, not just text:** Generate live Mermaid diagrams, radial mind maps, interactive Recharts visualizations, editable presentation decks, posters, standalone HTML/Three.js artifacts, and downloadable `.docx`, `.xlsx`, `.pptx`, and `.pdf` files.
- **Local-first device workspace:** Execute Python (Pyodide) and JavaScript (QuickJS) in an isolated browser sandbox, inspect generated downloads, audit account-scoped IndexedDB memory, and track per-model token usage and estimated costs.

---

## Features

### Connect & Control

#### Authentication & Remembered Profiles

A dark space-themed sign-in experience supporting email and password authentication, password recovery, Google and GitHub OAuth, phone/SMS verification, and remembered returning-user profile avatars (OAuth and SMS require the corresponding Supabase provider configuration).

![VOID sign-in screen on the live deployment](docs/screenshots/login.png)

#### BYOK AI Providers, Orchestration & Routing

Manage provider connections, discover available models, toggle per-connection capabilities, and configure **Auto / Fast / Deep / Manual** routing in one unified **Settings** panel. Collapsible sections keep **Voice Agent**, **Image generation**, and **Web search** cleanly organized alongside dedicated **Orchestration**, **Routing**, **Personalization**, **Display**, and **Account** tabs.

![VOID Settings panel showing connected AI providers, routing modes, and voice/image/search settings](docs/screenshots/ai-providers.png)

---

### Chat, Research & Visualization

#### Streaming Answers, Research & Native Charts

VOID streams structured Markdown responses with headings, tables, syntax-highlighted code, and KaTeX math. Integrated `web_search`, `web_fetch`, `news_search`, `academic_search`, and `image_search` tools ground answers with source citations and verified imagery, while numeric datasets render directly into native interactive charts (bar, horizontal bar, stacked bar, line, area, scatter, pie, donut, radar, funnel, gauge, timeline, treemap, and waterfall).

![VOID structured presentation brief and native bar chart visualization](docs/screenshots/answers-and-charts.png)

#### Colorful Flowcharts & Branch-Colored Mind Maps

Flowcharts, decision trees, sequence diagrams, and radial mind maps render inline as crisp, transparent SVGs with zoom controls, reset, inspectable Mermaid source, and one-click SVG export.

![VOID Mermaid decision flowchart and branch-colored radial mind map](docs/screenshots/diagrams.png)

---

### Visual Studio & Artifacts

#### Presentation Studio & PowerPoint Export

Requests for presentations or slide decks open an interactive multi-page **Visual Design Studio** featuring chapter navigation, editorial design themes, layout & image regeneration, undo/redo, element editing, full-screen presentation mode, and export to **PDF** or **PowerPoint (`.pptx`)** with speaker notes. Explicitly asking for a `.pptx` download generates the PowerPoint file directly in chat.

![VOID Presentation Studio displaying a 6-slide editorial timeline deck](docs/screenshots/presentation-preview.png)

#### Posters & Infographics

Generate structured posters and infographics with cohesive typography, bulleted highlights, timelines, and topic-aware visual layouts.

![VOID Visual Studio poster layout for The Global Conflict](docs/screenshots/visual-studio.png)

#### Interactive Web & 3D Code Artifacts

Build standalone responsive HTML/CSS/JavaScript and Three.js 3D previews inside an isolated **Artifact Canvas** with **Preview / Code** switching, Desktop/Tablet/Mobile viewport toggles, copy, and direct HTML download.

![VOID Artifact Canvas rendering an interactive 3D Three.js preview](docs/screenshots/web-artifacts.png)

---

### Device Workspace & Organization

#### Document Generation & Local Files

Create genuine **Word (`.docx`)**, **Excel (`.xlsx` with formulas and native charts)**, **PowerPoint (`.pptx`)**, and **PDF** files directly on your device. All generated files are collected in the **Workspace → Files** tab with search, type filtering, local file reading, and one-click downloads.

![VOID Workspace Files tab showing generated XLSX, PPTX, PDF, and DOCX files](docs/screenshots/workspace-files.png)

#### Isolated Python & JavaScript Sandbox

Run Python (**Pyodide**) or JavaScript (**QuickJS**) directly in an isolated, disposable browser worker with standard library support, a 30-second execution limit, no host filesystem access, and instant script saving to Workspace Files.

![VOID Workspace Code tab executing Python in an isolated browser runtime](docs/screenshots/code-workspace.png)

#### Recent Chats, Voice & Device Memory

Browse and search conversations in the **Recent Chats** overlay with folders and device-saved pins, manage local account-scoped memories in **Workspace → Memory**, and inspect per-model token counts and custom rate estimates in **Workspace → Usage**. VOID also supports automatic multilingual voice conversations (including Hindi and Hinglish via Whisper/Deepgram STT and ElevenLabs TTS).

![VOID Recent Chats overlay with search and conversation folders](docs/screenshots/chat-history.png)

---

## Built-in Tool Ecosystem

VOID registers **29 function tools** across research, media, computation, visualization, memory, and document generation:

| Category | Registered Tools |
| --- | --- |
| **Research & Web** | `web_search`, `web_fetch`, `news_search`, `academic_search`, `image_search` |
| **Visuals & Charts** | `render_diagram`, `render_chart`, `generate_image`, `edit_image` |
| **Documents & Files** | `generate_document`, `generate_spreadsheet`, `generate_presentation`, `generate_pdf`, `file_read`, `file_write` |
| **Workspace & Recall** | `code_execution`, `memory_set`, `memory_get`, `memory_list`, `memory_delete`, `conversation_search` |
| **Data & Utilities** | `calculator`, `weather_fetch`, `currency_convert`, `stock_quote`, `maps_search` |
| **System & Telemetry** | `tool_search`, `usage_tracker`, `provider_router` |

See the full specification in [docs/void-capabilities.md](docs/void-capabilities.md).

---

## Architecture

VOID is organized as an npm workspace monorepo with three active packages:

1. **Frontend (`frontend/`)**: Next.js 16 + React 19 UI, Supabase Auth integration, API routes (`/api/chat`, `/api/ai/*`, `/api/voice/*`, `/api/generate-image`, `/api/attachments`), Artifact Canvas, Visual Design Studio, and the browser Workspace (IndexedDB + Pyodide/QuickJS sandbox workers).
2. **Agent Backend (`backend/server/`, `@void/agent-server`)**: Express 5 SSE streaming agent engine, provider adapters (OpenAI-compatible, native Gemini, native Anthropic), tool execution loop, orchestration/fallback router, and WebSocket voice relay.
3. **Shared Contracts (`shared/`, `@void/shared`)**: Shared TypeScript/ESM schemas and helpers for tool protocols, routing, execution config, diagram contracts, chat intent detection, and personalization.

All user-supplied API keys are encrypted at rest in Supabase using `ENCRYPTION_KEY` (AES-256-GCM) with service-role-only RLS policies, and internal Next.js ↔ Express calls are authenticated with `VOID_INTERNAL_KEY`. See [docs/byok-architecture.md](docs/byok-architecture.md) for details.

---

## Quick Start

### Prerequisites

- **Node.js 24.13+ (`24.x`)**
- **npm `11.x`**
- A **Supabase** project (Auth + Postgres)

### 1. Clone and install dependencies

```sh
git clone https://github.com/ASHIT2007/VOID.git
cd VOID
npm ci
```

### 2. Configure environment variables

```sh
cp .env.example .env
cp frontend/.env.example frontend/.env.local
```

> On Windows PowerShell, use `Copy-Item` instead of `cp`.

Generate separate 64-character hex secrets for `ENCRYPTION_KEY` and `VOID_INTERNAL_KEY`:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Then configure:

1. **Supabase URL & Keys:** Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and server-only `SUPABASE_SERVICE_ROLE_KEY`. Configure your local/deployed auth redirect URLs and any OAuth/SMS providers in Supabase.
2. **Database Migrations:** Apply the SQL files in `backend/supabase/migrations/` in filename order (see [docs/deployment-release.md](docs/deployment-release.md)).
3. **Shared Server Secrets:** Use the same `ENCRYPTION_KEY` and `VOID_INTERNAL_KEY` on both Next.js and Express.
4. **Optional Services:** Add `TAVILY_API_KEY` for web search and image retrieval; connect AI, voice, and image keys inside **Settings → AI Providers** after signing in.

### 3. Run the development server

```sh
npm run dev
```

- **Frontend:** `http://localhost:3000`
- **Supervised Agent Backend:** `http://127.0.0.1:3001`

---

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Next.js frontend and supervised Express agent backend |
| `npm run build` | Build Next.js and compile the TypeScript agent server |
| `npm test` | Run backend unit and integration tests |
| `npm run test:frontend` | Run frontend Vitest suite (auth, routing, chat, media, diagrams, workspace) |
| `npm run test:database` | Verify Supabase migrations and RLS boundaries with PGlite |
| `npm run test:production` | Smoke-test the built production app and security boundaries |
| `npm run check:repository` | Scan tracked/staged files for accidental secrets or generated artifacts |
| `npm start` | Start the built frontend and backend together |
| `npm run start:frontend` | Start only the built Next.js frontend |
| `npm run start:backend` | Start only the built Express backend |

---

## Repository Layout

| Directory | Description |
| --- | --- |
| `frontend/` | Next.js 16 web app, API routes, Visual Design Studio, and browser Workspace |
| `backend/server/` | Express 5 agent engine, 29 tools, provider adapters, and backend test suite |
| `backend/supabase/` | SQL schema, private storage policies, and BYOK/orchestration migrations |
| `shared/` | Shared contracts for routing, tool protocols, diagrams, and personalization |
| `scripts/` | Process supervisor (`app-supervisor.mjs`), sandbox preparation, and verification |
| `docs/` | Architecture, deployment, capabilities, verification notes, and screenshots |
| `desktop-agent/` | Optional standalone Windows Python voice assistant |
| `workers/` | Optional image-worker source |

---

## Deployment

- **Live Deployment:** [https://void-omega-puce.vercel.app](https://void-omega-puce.vercel.app)
- **Self-Hosting & Production:** Full instructions for Docker Compose + Caddy HTTPS, Railway/Render/PaaS hosting, split frontend/backend deployments, persistent storage volumes, and optional deployment Basic auth (`VOID_ACCESS_USER` / `VOID_ACCESS_PASSWORD`) are documented in [docs/deployment.md](docs/deployment.md) and [docs/deployment-release.md](docs/deployment-release.md).

---

## Documentation

- [Capabilities & 29-Tool Inventory](docs/void-capabilities.md)
- [BYOK, Orchestration & Storage Architecture](docs/byok-architecture.md)
- [Deployment Overview](docs/deployment.md)
- [Release Setup & Production Guide](docs/deployment-release.md)
- [Verification Notes](docs/verification.md)
- [Screenshots Index](docs/screenshots/README.md)

---

## Attribution

The agent server and shared components include code derived from FreeLLMAPI (MIT License preserved in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)). Bundled browser runtime license notices for Pyodide and QuickJS live in [docs/licenses](docs/licenses). No additional license is granted here for VOID-specific code.
