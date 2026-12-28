<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="frontend/public/void%20logo%20white.png">
    <source media="(prefers-color-scheme: light)" srcset="frontend/public/void%20logo.png">
    <img src="frontend/public/void%20logo.png" alt="VOID logo" width="108" height="108">
  </picture>
</p>

<h1 align="center">VOID</h1>

<p align="center">
  <strong>One workspace. Multiple AI providers. Swarm orchestration, MCP, voice, and sandboxed execution.</strong>
</p>

<p align="center">
  <a href="https://void-omega-puce.vercel.app"><strong>Launch Live App ↗</strong></a>
  &nbsp;·&nbsp;
  <a href="#highlights">Highlights</a>
  &nbsp;·&nbsp;
  <a href="#product-tour">Product Tour</a>
  &nbsp;·&nbsp;
  <a href="#architecture">Architecture</a>
  &nbsp;·&nbsp;
  <a href="#quick-start">Quick Start</a>
  &nbsp;·&nbsp;
  <a href="#deployment">Deployment</a>
</p>

<p align="center">
  <a href="https://void-omega-puce.vercel.app"><img src="https://img.shields.io/badge/Live-void--omega--puce.vercel.app-white?style=flat-square&logo=vercel&logoColor=black" alt="Live App"></a>
  <img src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=next.js" alt="Next.js 16">
  <img src="https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white" alt="React 19">
  <img src="https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5">
  <img src="https://img.shields.io/badge/Express-5-222222?style=flat-square&logo=express" alt="Express 5">
  <img src="https://img.shields.io/badge/MCP-Streamable%20HTTP%20%26%20SSE-6366f1?style=flat-square" alt="Model Context Protocol">
  <img src="https://img.shields.io/badge/Supabase-Auth%20%26%20RLS-3ecf8e?style=flat-square&logo=supabase&logoColor=white" alt="Supabase">
</p>

<p align="center">
  <a href="https://void-omega-puce.vercel.app">
    <img src="docs/screenshots/hero-banner.png" alt="VOID — One Workspace. Multiple AI Providers." width="100%">
  </a>
</p>

**VOID** is a full-stack, Bring-Your-Own-Key (BYOK) multi-model AI platform built for real engineering and research workflows. Connect your own LLM, voice, image, and search providers behind **AES-256-GCM** encryption, orchestrate parallel **Swarm** agent teams with live **Quota Guard** protection, plug in **Remote MCP servers** and workspace connectors (**GitHub, Notion, Slack, Google Workspace**), stream grounded web research with native charts and diagrams, hold multilingual voice conversations, and run **Python / JavaScript** in an isolated browser sandbox.

> **Live Deployment:** [https://void-omega-puce.vercel.app](https://void-omega-puce.vercel.app)

---

## Highlights

| Capability | What VOID Does |
| --- | --- |
| **Multi-Provider BYOK** | Connect OpenAI, Google Gemini, Anthropic, Groq, Mistral, OpenRouter, NVIDIA, ElevenLabs, or any custom HTTPS OpenAI-compatible API. Keys are encrypted at rest with **AES-256-GCM** and scoped strictly to your Supabase user via RLS. |
| **Swarm Orchestration** | Switch between **Single**, **Sequential**, and parallel blackboard **Swarm** modes with 1–4 parallel workers. Wave-based specialists (`researcher`, `custom`, `analyst`, `fact_checker`) feed verified findings into your assigned `answer_writer`. |
| **Routing & Quota Guard** | Define explicit **Primary → Fallback** chains across connected models. Live RPM/TPM header tracking and **Quota Guard** (`Smart Save` / `Full Team`) pace requests, compact prompts, and prevent mid-turn free-tier stampedes. |
| **MCP & Connectors** | Attach remote **Model Context Protocol (MCP)** servers over **Streamable HTTP** or **SSE** with public-HTTPS DNS/IP pinning. Built-in connectors for **GitHub**, **Notion**, **Slack**, and **Google Workspace** (Drive, Gmail, Calendar) enforce confirmation on write actions. |
| **Grounded Research & Visuals** | Stream Markdown + KaTeX answers backed by `web_search`, `web_fetch`, `news_search`, and `academic_search`, with inline citations, interactive **Recharts** visualizations, and zoomable **Mermaid** diagrams with SVG export. |
| **Multilingual Voice Agent** | Real-time voice mode with Whisper / Deepgram STT and ElevenLabs Flash v2.5 / v3 TTS, automatic language detection (including Hindi & Hinglish), and low-latency streamed playback. |
| **Personalization & Skills** | Customize response tone, detail, and format, switch between built-in or custom **Personas**, and import reusable Markdown (`.md`) **Skills** to guide agent behavior across turns. |
| **Local-First Sandbox & Workspace** | Run **Python (Pyodide)** and **JavaScript (QuickJS)** in disposable WebAssembly workers (30s limit, no host access). Manage account-scoped **IndexedDB** files, memories, notes, and per-model token usage estimates on your device. |

---

## Product Tour

### Minimal Auth & Quick Model Switching

A redesigned minimal dark-grid sign-in screen supports email/password, password recovery, **Google & GitHub OAuth**, phone/SMS verification, and an integrated **Terms & Conditions** page. Inside chat, switch models and reasoning effort (**Low / Medium / High / Max**) right from the composer.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/login.png" alt="VOID minimal dark-grid sign-in screen" width="100%">
      <br><sub><b>Minimal Grid Auth</b> — Email, OAuth, SMS & Terms</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/model-selector.png" alt="VOID composer model and effort selector" width="100%">
      <br><sub><b>Live Model Switcher</b> — Connected models & reasoning effort</sub>
    </td>
  </tr>
</table>

---

### BYOK Providers, Swarm Orchestration & Fallback Routing

Manage every API credential, capability toggle, voice provider, image model, and search key from **Settings → AI Providers**. Then wire up parallel **Swarm** teams in **Orchestration** and deterministic fallback chains in **Routing**.

<p align="center">
  <img src="docs/screenshots/orchestration.png" alt="VOID Swarm Orchestration configuration with parallel workers, Quota Guard, presets, and agent topology" width="100%">
  <br><sub><b>Swarm Orchestration</b> — Single / Sequential / Swarm modes, parallel workers (1–4), Quota Guard (Smart Save / Full Team), and live topology graph</sub>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/ai-providers.png" alt="VOID AI Providers settings with masked API keys and Voice/Image/Search sections" width="100%">
      <br><sub><b>AI Providers</b> — Masked BYOK keys, voice, image & search</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/routing.png" alt="VOID Routing settings showing Primary to Fallback chain" width="100%">
      <br><sub><b>Ordered Routing</b> — Primary → Fallback 1 → Fallback 2</sub>
    </td>
  </tr>
</table>

---

### MCP Servers, Workspace Connectors & Custom Skills

Extend VOID and its Swarm workers with external tools without sacrificing control. Connect **GitHub**, **Notion**, **Slack**, and **Google Workspace**, attach any public HTTPS **Remote MCP Server**, and manage reusable `.md` **Skills** inside **Personalization**. All connector write operations require explicit user confirmation.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/integrations.png" alt="VOID Integrations panel showing GitHub, Notion, Slack, Google Workspace, and Remote MCP Servers" width="100%">
      <br><sub><b>Integrations & MCP</b> — First-party connectors + Streamable HTTP / SSE MCP</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/personalization-skills.png" alt="VOID Personalization Skills panel with .md import and templates" width="100%">
      <br><sub><b>Skills & Personas</b> — Import <code>.md</code> skills and response templates</sub>
    </td>
  </tr>
</table>

---

### Live Research, Citations, Charts & Diagrams

Watch specialist models orchestrate live, ground answers with verified web sources and inline domain chips, plot quantitative comparisons as native interactive charts, and render crisp Mermaid flowcharts with zoom, reset, source inspection, and SVG download.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/live-orchestration.png" alt="VOID live orchestration status inside chat" width="100%">
      <br><sub><b>Live Orchestration</b> — Streaming agent execution state</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/research-citations.png" alt="VOID streaming answer with inline source citation chip" width="100%">
      <br><sub><b>Grounded Answers</b> — Inline source chips & structured synthesis</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/benchmark-chart.png" alt="VOID native bar chart showing MMLU benchmark comparison" width="100%">
      <br><sub><b>Native Charts</b> — Interactive Recharts data visualizations</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/diagrams.png" alt="VOID Mermaid flowchart with zoom and SVG export controls" width="100%">
      <br><sub><b>Mermaid Diagrams</b> — Clean vector rendering, zoom & SVG export</sub>
    </td>
  </tr>
</table>

---

### Voice Mode, Web/3D Artifacts & Isolated Code Sandbox

Converse naturally in **Voice Mode**, inspect live HTML/CSS/JS and Three.js outputs inside the sandboxed **Artifact Canvas**, and run Python or JavaScript directly inside your browser using disposable **Pyodide** and **QuickJS** workers.

<table>
  <tr>
    <td width="33.3%" align="center">
      <img src="docs/screenshots/voice-mode.png" alt="VOID live voice listening mode" width="100%">
      <br><sub><b>Live Voice Mode</b> — Multilingual STT/TTS</sub>
    </td>
    <td width="33.3%" align="center">
      <img src="docs/screenshots/web-artifacts.png" alt="VOID Artifact Canvas rendering a live interactive 3D preview" width="100%">
      <br><sub><b>Artifact Canvas</b> — Sandboxed HTML & 3D preview</sub>
    </td>
    <td width="33.3%" align="center">
      <img src="docs/screenshots/code-workspace.png" alt="VOID Workspace Code tab executing Python in Pyodide" width="100%">
      <br><sub><b>Browser Sandbox</b> — Pyodide Python & QuickJS</sub>
    </td>
  </tr>
</table>

---

## Tool & Integration Ecosystem

VOID combines a core runtime of built-in agent tools with dynamically scoped **MCP** and **Connector** tools per authenticated turn:

| Category | Capabilities / Tools |
| --- | --- |
| **Web & Research** | `web_search`, `web_fetch`, `news_search`, `academic_search`, `image_search` |
| **Visualization & Media** | `render_diagram`, `render_chart`, `generate_image`, `edit_image` |
| **Sandbox & Files** | `code_execution` (Pyodide / QuickJS), `file_read`, `file_write`, `generate_document`, `generate_spreadsheet`, `generate_pdf` |
| **Memory & Recall** | `memory_set`, `memory_get`, `memory_list`, `memory_delete`, `conversation_search` |
| **Data & Utilities** | `calculator`, `weather_fetch`, `currency_convert`, `stock_quote`, `maps_search` |
| **System & Routing** | `tool_search`, `usage_tracker`, `provider_router` |
| **GitHub Connector** | `github_search_repos`, `github_list_issues`, `github_read_file`, `github_create_issue` *(confirmation required)* |
| **Notion Connector** | `notion_search`, `notion_read_page`, `notion_create_page` *(confirmation required)* |
| **Slack Connector** | `slack_list_channels`, `slack_read_messages`, `slack_post_message` *(confirmation required)* |
| **Google Workspace** | `gdrive_search_files`, `gmail_list_messages`, `gmail_send_message` *(confirm)*, `gcal_list_events`, `gcal_create_event` *(confirm)* |
| **Remote MCP** | Dynamically discovered tools via `Streamable HTTP` or `SSE` (`mcp__<server>__<tool>`), isolated per request |

---

## Architecture

```mermaid
flowchart LR
    U["Browser Client<br/>Next.js 16 + React 19"] -->|"Supabase Auth JWT"| API["Next.js API Routes<br/>Vercel"]
    U --- WS["Local Workspace<br/>Pyodide · QuickJS · IndexedDB"]
    API <-->|"RLS + AES-256-GCM Keys"| DB[("Supabase<br/>Auth & Postgres")]
    API -->|"VOID_INTERNAL_KEY<br/>SSE Stream"| BE["Agent Server<br/>Express 5 on Render"]
    BE --> O["Swarm Orchestrator<br/>& Quota Guard"]
    O --> R["Provider Router<br/>& Fallback Chain"]
    R --> LLM["OpenAI · Gemini · Anthropic<br/>Groq · OpenRouter · Custom"]
    O --> T["Scoped Tool Runtime<br/>Built-in · Connectors · Remote MCP"]
```

### Security Model

- **Encrypted BYOK Storage:** All provider, voice, search, connector, and MCP credentials are encrypted server-side with **AES-256-GCM** (`ENCRYPTION_KEY`) and stored behind service-role-only Supabase RLS policies. Browser clients never receive plaintext keys or ciphertext.
- **Request-Scoped Isolation:** Next.js verifies the user's Supabase session token, passes encrypted owned records over `VOID_INTERNAL_KEY` to Express, and scopes both credentials and MCP/connector tools to a single turn via `AsyncLocalStorage`.
- **Safe Remote Fetching:** Custom OpenAI-compatible endpoints and Remote MCP servers enforce public **HTTPS** with DNS/IP validation to block private/loopback SSRF targets.
- **Explicit Write Confirmation:** Every state-changing connector action (creating GitHub issues, Notion pages, Slack messages, Gmail sends, Calendar events) pauses for user confirmation before executing.
- **Disposed Execution Sandbox:** Browser code execution runs in opaque WebAssembly workers (**Pyodide** / **QuickJS**) with a 30-second wall limit, no host filesystem access, and no access to account storage.

---

## Quick Start

### Prerequisites

- **Node.js `24.13+`** (`24.x`)
- **npm `11.x`**
- A **Supabase** project (Auth + Postgres)

### 1. Clone and install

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

1. **Supabase:** Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and server-only `SUPABASE_SERVICE_ROLE_KEY`. Add your local/deployed redirect URLs and any OAuth/SMS providers in Supabase Auth.
2. **Migrations:** Apply SQL files in `backend/supabase/migrations/` in filename order (includes `20261202000000_mcp_and_connectors.sql` and `20261211000000_expand_connectors.sql`).
3. **Shared Secrets:** Use identical `ENCRYPTION_KEY` and `VOID_INTERNAL_KEY` values on both Next.js and Express.
4. **Optional Services:** Set `TAVILY_API_KEY` for web search/image retrieval, then connect AI, voice, MCP, and workspace connector credentials inside **Settings** after signing in.

### 3. Run locally

```sh
npm run dev
```

- **Frontend:** `http://localhost:3000`
- **Agent Backend:** `http://127.0.0.1:3001`

---

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Next.js frontend and supervised Express agent backend |
| `npm run build` | Build Next.js (`frontend/`) and compile the TypeScript agent server (`backend/server/`) |
| `npm test` | Run backend unit and integration tests (orchestration, MCP, connectors, routing, quota resilience) |
| `npm run test:frontend` | Run frontend Vitest suite |
| `npm run test:database` | Verify Supabase migrations and RLS policies with PGlite |
| `npm run test:production` | Smoke-test the built production app and security boundaries |
| `npm run check:repository` | Scan tracked/staged files for accidental secrets or private artifacts |
| `npm start` | Start the built frontend and backend together |

---

## Repository Layout

| Directory | Description |
| --- | --- |
| `frontend/` | Next.js 16 web app, API routes, Settings, Integrations, Artifact Canvas, and browser Workspace |
| `backend/server/` | Express 5 agent engine, Swarm orchestrator, Quota Guard, MCP client, connectors, and provider adapters |
| `backend/supabase/` | Postgres schema, private storage policies, BYOK, voice, search, and MCP/connector migrations |
| `shared/` | Shared contracts for routing, execution config, integrations, tool protocol, diagrams, and SSRF-safe fetching |
| `scripts/` | Process supervisor (`app-supervisor.mjs`), sandbox builder, smoke tests, and repo security check |
| `docs/` | Architecture notes, deployment guides, capability inventory, and README screenshots |
| `.github/workflows/` | Scheduled 10-minute backend keep-alive ping workflow |

---

## Deployment

- **Frontend (Vercel):** [https://void-omega-puce.vercel.app](https://void-omega-puce.vercel.app)
- **Backend (Render):** Express 5 agent server (`https://void-exp-be.onrender.com/api/ping`), kept warm by [`.github/workflows/keep-alive.yml`](.github/workflows/keep-alive.yml) every 10 minutes.
- **Self-Hosting:** Full Docker Compose + Caddy HTTPS, Railway/Render/PaaS, split deployment, and optional Basic auth (`VOID_ACCESS_USER` / `VOID_ACCESS_PASSWORD`) instructions live in [docs/deployment.md](docs/deployment.md) and [docs/deployment-release.md](docs/deployment-release.md).

---

## Documentation

- [BYOK, Orchestration & Storage Architecture](docs/byok-architecture.md)
- [Capabilities & Tool Inventory](docs/void-capabilities.md)
- [Deployment Overview](docs/deployment.md)
- [Release Setup & Production Guide](docs/deployment-release.md)
- [Verification Notes](docs/verification.md)
- [Screenshots Index](docs/screenshots/README.md)

---

## Attribution

The agent server and shared components include code derived from FreeLLMAPI (MIT License preserved in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)). Bundled browser runtime license notices for Pyodide and QuickJS live in [docs/licenses](docs/licenses).
