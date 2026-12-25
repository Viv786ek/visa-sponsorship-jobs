# Job Copilot: Architecture & Project Handoff

> **A practical map of what exists today:** product capabilities, runtime components, data flows, AI boundaries, verification, and how to bring the project back up.

| At a glance | Current implementation |
|---|---|
| Product | Resume-aware job discovery, matching, document drafting, and application tracking |
| Runtime | Next.js web app + NestJS REST API + separate NestJS BullMQ worker |
| Persistence | PostgreSQL via Prisma; Redis for queues/cache/quotas; S3-compatible object storage |
| AI | Optional multi-provider LLM gateway, deterministic fallbacks, optional embeddings |
| RAG | **Not implemented** |
| Evals | Labelled sets for visa detection and match ranking, enforced in CI ([EVALUATION.md](EVALUATION.md)); **no evaluation of LLM-written text** |

## 1. System map

The diagram shows both supported web editions. In **server mode**, the web app talks to the API. In **local mode** (the GitHub Pages edition), the app runs its lightweight backend in the browser and reads the harvested public job index.

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#eef2ff","primaryTextColor":"#172554","primaryBorderColor":"#6366f1","lineColor":"#64748b","secondaryColor":"#ecfeff","tertiaryColor":"#f0fdf4","fontFamily":"Inter, ui-sans-serif, system-ui"}}}%%
flowchart LR
  subgraph CLIENT["01 · Candidate experience"]
    direction TB
    PERSON["Candidate<br/>browser"]
    WEB["Next.js 15 · React 19<br/>App Router · Tailwind · UI components"]
    AUTH["Auth.js v5<br/>session · optional Google/GitHub OAuth"]
    LOCAL["Local edition<br/>browser backend · localStorage<br/>harvested job index"]
    PERSON --> WEB
    WEB --> AUTH
    WEB -. "GitHub Pages build" .-> LOCAL
  end

  subgraph APP["02 · Application services"]
    direction TB
    API["NestJS 10 API<br/>REST · /api/v1 · Zod validation · JWT"]
    QUEUES["BullMQ queues<br/>resume · jobs · pipeline · notifications"]
    WORKER["NestJS worker<br/>resume · discovery · analysis · drafts · reminders"]
    SHARED["Shared TypeScript domain<br/>schemas · parsing · skills · matching · guardrails"]
    API -->|"enqueue work"| QUEUES
    QUEUES -->|"Redis-backed jobs"| WORKER
    API --- SHARED
    WORKER --- SHARED
  end

  subgraph DATA["03 · Data & files"]
    direction TB
    DB[("PostgreSQL · Prisma<br/>users · resumes · jobs · matches · applications")]
    REDIS[("Redis<br/>BullMQ · AI response cache · quotas")]
    OBJECTS[("S3-compatible storage<br/>Versity Gateway locally · Postgres, S3 or R2 in deployment")]
  end

  subgraph INTEL["04 · AI and matching"]
    direction TB
    GATEWAY["AI gateway<br/>provider order · JSON schema validation<br/>one repair attempt · usage tracking"]
    MODELS["Optional chat providers<br/>OpenAI · Anthropic · Gemini · OpenAI-compatible local"]
    VECTORS["Optional embeddings<br/>profile + job vectors"]
    SCORE["Deterministic match scorer<br/>skill · experience · title · location/visa<br/>+ optional cosine similarity"]
    GATEWAY --> MODELS
    GATEWAY --> VECTORS
    SCORE --- SHARED
  end

  subgraph DISCOVERY["05 · Job discovery & automation"]
    direction TB
    SOURCES["Public job sources<br/>ATS boards · job feeds · keyed aggregators"]
    CONNECTORS["@copilot/connectors<br/>fetch · normalize · deduplicate"]
    N8N["Optional n8n workflows<br/>schedules · webhook routing · email delivery"]
    SOURCES --> CONNECTORS
  end

  WEB -->|"Bearer JWT · server edition"| API
  AUTH -->|"OAuth identity exchange"| API
  API --> DB
  API --> REDIS
  API --> OBJECTS
  WORKER --> DB
  WORKER --> OBJECTS
  WORKER --> GATEWAY
  API --> GATEWAY
  VECTORS -. "vectors stored as PostgreSQL arrays" .-> DB
  WORKER --> CONNECTORS
  CONNECTORS -->|"normalized jobs"| WORKER
  N8N -->|"internal key · /internal/*"| API
  API -. "configured outbound webhooks" .-> N8N

  classDef client fill:#eff6ff,stroke:#3b82f6,color:#172554,stroke-width:1.5px
  classDef app fill:#eef2ff,stroke:#6366f1,color:#312e81,stroke-width:1.5px
  classDef data fill:#ecfdf5,stroke:#10b981,color:#064e3b,stroke-width:1.5px
  classDef ai fill:#faf5ff,stroke:#a855f7,color:#581c87,stroke-width:1.5px
  classDef ext fill:#fff7ed,stroke:#f97316,color:#7c2d12,stroke-width:1.5px
  class PERSON,WEB,AUTH,LOCAL client
  class API,QUEUES,WORKER,SHARED app
  class DB,REDIS,OBJECTS data
  class GATEWAY,MODELS,VECTORS,SCORE ai
  class SOURCES,CONNECTORS,N8N ext
```

### Reading the diagram

- **The API and worker are separate processes**, but they share Nest modules and the same domain packages. The API handles interactive requests; the worker handles queued or scheduled work.
- **PostgreSQL is the source of truth.** Redis is infrastructure for queues, caches, and monthly AI quotas; it is not the primary database.
- **Original resumes and rendered documents are object files**, referenced from database records by storage keys.
- **Job connectors are adapters, not an external scraping service.** They collect from public job feeds/ATS endpoints and supported career-page paths; user-initiated imports are separate from automated crawling.
- **n8n is optional orchestration.** Business logic stays in the API/worker; workflows call internal endpoints and can route configured events to email.
- Dashed connections indicate optional/configured paths. In particular, AI providers, embeddings, n8n, and the static local edition are not prerequisites for every server-mode feature.

## 2. Technology stack

| Area | Technologies in this repository | What they do |
|---|---|---|
| Workspace | Node.js 20+, TypeScript 5.6, npm workspaces, Turborepo | Builds and coordinates `apps/*` and `packages/*` |
| Web | Next.js 15, React 19, Auth.js v5, Tailwind CSS 3, Radix UI, TanStack Query, Recharts | App screens, auth session, API client, client-side data and charts |
| API | NestJS 10, Express, JWT, Zod, Swagger, Helmet, throttling, Pino | REST endpoints, authentication/authorization, validation, API docs, logging |
| Worker | NestJS worker entry point, BullMQ 5, Redis 7 | Asynchronous resume processing, job discovery/analysis, document drafts, reminders |
| Database | PostgreSQL 16 (locally; Neon in deployment), Prisma 5 | Relational application data, migrations, typed database access |
| File storage | S3 API, Versity Gateway locally; AWS S3 or Cloudflare R2 when configured, otherwise Postgres (`StoredFile`) | Private resume uploads and generated DOCX files |
| AI providers | OpenAI, Anthropic, Google Gemini, OpenAI-compatible endpoints such as Ollama/LM Studio | Optional structured extraction, analysis, writing, and (where supported) embeddings |
| Shared domain | `@copilot/shared`, TypeScript, Zod | Reused schemas, skill normalization, deterministic parsing/scoring, prompts, templates, guardrails |
| Job ingestion | `@copilot/connectors` | ATS/job-feed adapters, company data, enrichment, harvesting/discovery CLIs |
| Workflow automation | n8n 1.64.3, five importable workflow definitions | Optional scheduled searches, follow-up workflow, notification/email routing |
| CI | GitHub Actions | Builds packages, generates Prisma client, checks migrations/types/tests, builds API and web |

The local infrastructure definition is [docker-compose.yml](../infra/docker-compose.yml); validated environment variables and provider defaults are defined in [.env.example](../.env.example) and [env.ts](../apps/api/src/config/env.ts).

## 3. Product capabilities and implementation status

| Capability | What the project does | Status / important boundary |
|---|---|---|
| Resume intake | PDF/DOCX upload or pasted profile; extract text; derive profile, skills, experience, and resume-health report | Implemented; asynchronous server processing; deterministic parser remains available without an LLM |
| Job discovery | Search supported public ATS boards/job feeds, optional keyed sources, and supported career pages; URL/text import is also available | Implemented; provider coverage depends on source availability and optional API keys |
| Job description analysis | Extract role, skill requirements, experience, keywords, work mode, and visa-related signals | LLM-assisted when configured; deterministic heuristic fallback |
| Candidate/job matching | Explainable 0–100 score, score breakdown, missing skills/keywords, ATS keyword score | Deterministic and tested; embeddings add an optional semantic component |
| Resume tailoring | Generate a job-specific resume and compare ATS keyword coverage before/after | LLM-assisted or deterministic fallback; code-level honesty guardrails remove unsupported claims |
| Application materials | Cover letters, recruiter outreach/follow-ups, interview preparation, and DOCX export | Implemented through document generation flows; provider availability affects generation quality |
| Application tracking | Draft/applied/interview/offer/rejected states, timeline, interview records, follow-up reminders | Implemented; user remains responsible for reviewing and submitting applications |
| Dashboard and insights | Resume health, match/application signals, skill gaps, and activity views | Implemented in app screens and API modules |
| Local browser edition | Static/GitHub Pages edition uses a harvested job index and stores workspace data in that browser | Implemented separately from server mode; optional browser Gemini use sends prompts to Google |

### Main user journey

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#eef2ff","primaryTextColor":"#172554","primaryBorderColor":"#6366f1","lineColor":"#64748b","fontFamily":"Inter, ui-sans-serif, system-ui"}}}%%
flowchart LR
  A["1 · Upload resume<br/>PDF / DOCX / pasted profile"] --> B["2 · Extract & parse<br/>LLM if configured<br/>otherwise deterministic"]
  B --> C["3 · Build candidate profile<br/>skills · experience · health<br/>optional embedding"]
  C --> D["4 · Discover jobs<br/>connectors · imports"]
  D --> E["5 · Analyze & deduplicate<br/>job description · skills · keywords"]
  E --> F["6 · Match & rank<br/>explainable score · ATS gaps"]
  F --> G["7 · Draft application kit<br/>tailored resume · cover letter<br/>outreach · interview prep"]
  G --> H["8 · Human review<br/>honesty checks · edit · download"]
  H --> I["9 · Track application<br/>status · interviews · follow-ups"]

  classDef step fill:#f8fafc,stroke:#6366f1,color:#172554,stroke-width:1.5px
  classDef human fill:#ecfdf5,stroke:#10b981,color:#064e3b,stroke-width:1.5px
  class A,B,C,D,E,F,G,I step
  class H human
```

## 4. AI, embeddings, RAG, and evals — precise status

### AI request path

`AiService` in [ai.service.ts](../apps/api/src/modules/ai/ai.service.ts) is the server-side gateway for LLM calls:

1. Pick configured providers in the configured primary/fallback order. `.env.example` selects Gemini first and lists local, OpenAI, and Anthropic as fallbacks; actual usable providers depend on configured credentials.
2. Check Redis response cache, unless the caller disables caching.
3. Enforce the configured free-plan monthly call quota for user requests.
4. Request structured JSON, validate the result with a Zod schema, and make one repair attempt if validation fails.
5. Continue to the next provider after failure. Feature code can fall back to deterministic parsing/analysis/document generation when available.
6. Record provider/model/token/latency information in `AiUsage` on a best-effort basis.

Embeddings have their own cache and are requested only when a configured provider supports them. The OpenAI adapter supplies embeddings in this codebase. If an embedding is unavailable or incompatible, matching omits that component rather than blocking the rest of the score.

### Is RAG implemented?

**No.** There is no implemented document-ingestion/chunking pipeline, vector database, top-k document retriever, or retrieved-context assembly for generation.

There **is** an embedding-based feature, but it is narrower and should not be called RAG:

- The resume/profile and job text can each be embedded.
- Vectors are stored as PostgreSQL `Float[]` arrays (Prisma `Float[]` / SQL `DOUBLE PRECISION[]`), not in `pgvector`.
- `computeMatch()` calculates cosine similarity in application code and uses it as one optional matching signal.
- Candidate prefiltering for job fan-out uses skill-array overlap and a PostgreSQL GIN index, not vector nearest-neighbor search.
- Generated content uses the supplied resume/profile and job description in its prompt; there is no separate retrieval step or retrieved-source citation layer.

**Therefore:** the product has optional semantic job matching, but neither a RAG answer-generation pipeline nor ANN vector search. `pgvector`/HNSW is documented as future scaling work, not current infrastructure.

### Are evals implemented?

**Yes for the rule-based core, no for generated text.** Visa detection and match ranking are scored on labelled sets in CI; see [EVALUATION.md](EVALUATION.md). There is no evaluation of LLM output quality.

| Verification today | Evidence |
|---|---|
| Matching behavior tests | [matching.engine.spec.ts](../apps/api/src/modules/matching/matching.engine.spec.ts) |
| Resume/job intelligence examples | [intelligence.spec.ts](../apps/api/src/modules/matching/intelligence.spec.ts) |
| Generated-resume honesty checks | [guardrails.spec.ts](../apps/api/src/modules/documents/guardrails.spec.ts) |
| Connector pipeline tests | [pipeline.test.ts](../packages/connectors/src/pipeline.test.ts) |
| CI quality gates | [ci.yml](../.github/workflows/ci.yml): package builds, Prisma generation/migrations, typechecks, API/connector tests, API/web builds; live-source smoke test is non-blocking |

Not currently present: a versioned golden dataset for LLM outputs, repeatable model-vs-model benchmarks, RAGAS/faithfulness or retrieval metrics, an LLM-as-judge pipeline, or release thresholds for model quality. `AiUsage` is operational token/latency/success tracking, **not** an eval framework.

## 5. Matching and honesty rules

The scoring implementation lives in [matching.ts](../packages/shared/src/matching.ts), so server, worker, and browser edition can share the same logic.

| Component | Weight | Signal |
|---|---:|---|
| Required skills | 40 | Normalized candidate skill coverage |
| Preferred skills | 10 | Nice-to-have skill coverage |
| Experience | 10 | Years vs. job minimum/maximum |
| Role title | 15 | Normalized role-token and role-family overlap |
| Semantic similarity | 15 | Optional cosine similarity between profile/job embeddings |
| Location and work authorization | 10 | Remote scope, target countries, relocation, sponsorship signals |

Weights are normalized across applicable components, so absent embeddings do not erase otherwise valid scores. Additional caps prevent sparse/unrelated job evidence from producing misleadingly high matches. ATS coverage is calculated separately from literal resume text and known skill aliases.

Document honesty is enforced in code, not just prompt instructions. The shared guardrail compares generated content with the source resume and reports/removes unsupported skills, roles, projects, or metrics. The user reviews and submits the final application.

## 6. Backend modules and responsibilities

| Location | Responsibility |
|---|---|
| `apps/api/src/common` | Auth decorators/guard, Zod validation pipe, HTTP exception handling |
| `apps/api/src/config` | Zod-validated environment and typed configuration |
| `apps/api/src/core` | Prisma, Redis cache, S3-compatible object storage |
| `apps/api/src/modules/auth` | Registration/login and OAuth identity exchange |
| `apps/api/src/modules/profile` | Candidate profile and preferences |
| `apps/api/src/modules/resumes` | Upload, PDF/DOCX extraction, parsing, health, profile update |
| `apps/api/src/modules/jobs` | Job import/search, ingest/dedupe, analysis, discovery |
| `apps/api/src/modules/matching` | Feature preparation, deterministic scoring, match persistence/fan-out |
| `apps/api/src/modules/ai` | OpenAI, Anthropic, Gemini, and OpenAI-compatible adapters; AI gateway |
| `apps/api/src/modules/documents` | Tailored application documents, guardrails, DOCX rendering |
| `apps/api/src/modules/applications` | Application tracker, timeline, interviews, follow-up scheduling |
| `apps/api/src/modules/dashboard` | Dashboard aggregation |
| `apps/api/src/modules/notifications` | In-app notifications and configured webhook forwarding |
| `apps/api/src/modules/queue` and `apps/api/src/workers` | BullMQ producers, processors, worker entry |
| `apps/api/src/modules/internal` | Authenticated internal endpoints for trusted integrations such as n8n |
| `packages/shared/src` | Cross-runtime types/schemas, skills, parsing, matching, templates, prompts, guardrails |
| `packages/connectors/src` | Job source adapters, harvesting/discovery, normalization and enrichment |
| `apps/web/src/app` | Landing, authentication, dashboard, jobs, analyzer, resumes, documents, applications, settings |
| `n8n/workflows` | Five importable definitions for scheduled search, intake, new-job flow, follow-ups, notifications |

The server API is mounted at `/api/v1`; health is `/health`, and Swagger is served at `/docs` in the API process. API and worker bootstrap separately through [main.ts](../apps/api/src/main.ts) and [worker.ts](../apps/api/src/worker.ts).

## 7. Data model at a glance

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#eff6ff","primaryTextColor":"#172554","primaryBorderColor":"#3b82f6","lineColor":"#64748b","fontFamily":"Inter, ui-sans-serif, system-ui"}}}%%
erDiagram
  User ||--o| CandidateProfile : owns
  User ||--o| JobPreference : configures
  User ||--o{ OAuthAccount : links
  User ||--o{ Resume : uploads
  User ||--o{ JobMatch : receives
  User ||--o{ Application : tracks
  User ||--o{ GeneratedDocument : creates
  User ||--o{ Notification : receives
  User ||--o{ AiUsage : consumes
  User ||--o{ SavedSearch : saves
  Company ||--o{ Job : publishes
  Job ||--o{ JobMatch : scored
  Job ||--o{ Application : applied_to
  Job ||--o{ GeneratedDocument : tailored_for
  Resume ||--o{ GeneratedDocument : source
  Application ||--o{ ApplicationEvent : records
  Application ||--o{ Interview : schedules
  Application ||--o{ GeneratedDocument : attaches
```

The Prisma schema contains 16 models: `User`, `OAuthAccount`, `CandidateProfile`, `JobPreference`, `Resume`, `Company`, `Job`, `JobMatch`, `SavedSearch`, `GeneratedDocument`, `Application`, `ApplicationEvent`, `Interview`, `Notification`, `AiUsage`, and `SkillAlias`. Skills use PostgreSQL string arrays with GIN indexes for overlap queries; analysis and generated content use JSON fields validated at application boundaries. See [schema.prisma](../apps/api/prisma/schema.prisma) and [migrations](../apps/api/prisma/migrations).

## 8. Async work and integrations

The worker consumes four BullMQ queue groups: `resume`, `jobs`, `pipeline`, and `notifications`. The processor entry points are in [processors.ts](../apps/api/src/workers/processors.ts).

- **Resume:** upload is stored and queued; worker extracts/parses, updates the candidate profile, then schedules discovery.
- **Jobs:** source searches/harvests normalize and deduplicate listings; new or changed jobs are queued for analysis.
- **Pipeline:** analyze jobs, calculate/store matches, and create optional document/application drafts.
- **Notifications:** process due follow-ups and issue in-app notifications; n8n can handle configured outbound email/workflow delivery.

The n8n JSON files are definitions to import and configure, not a replacement for the API worker. Local service definitions and their ports are in [docker-compose.yml](../infra/docker-compose.yml): PostgreSQL `5432`, Redis `6379`, Versity Gateway `9000`, and n8n `5678`.

## 9. Security and data boundaries

- Server mode authenticates API requests with a signed bearer JWT; trusted internal integrations use `x-internal-key`.
- The API config validates required secrets and service settings at startup; CORS, rate limiting, Helmet, and redacted request logging are configured in the API.
- Resume upload validates size and file type before processing; files are stored in the configured private S3-compatible bucket.
- User-owned records are scoped to the authenticated user in service queries.
- **Local edition:** resume, saved jobs, applications, and documents are persisted in the browser's localStorage. If the user opts into browser Gemini features, the relevant prompt content is sent directly to Google's API; do not describe that optional AI path as entirely offline.
- **AI privacy:** server-mode prompts go to whichever external or local provider is configured. Choose credentials/providers according to the data-handling requirements of the deployment.

## 10. Run the project again (Windows / PowerShell)

For detailed provider setup and troubleshooting, continue with [SETUP.md](./SETUP.md). The shortest server-mode path is:

1. Install Node.js 20+, npm 10+, and Docker Desktop. From the project root:

   ```powershell
   npm install
   npm run build -w @copilot/shared
   npm run infra:up
   ```

2. Create the two environment files and set real local secrets/API credentials. The example contains placeholders and is not production-ready:

   ```powershell
   Copy-Item .env.example apps/api/.env
   Copy-Item .env.example apps/web/.env.local
   ```

   Configure `DATABASE_URL`, `DIRECT_DATABASE_URL`, `REDIS_URL`, storage settings, `JWT_SECRET`, `INTERNAL_API_KEY`, and web `AUTH_SECRET`. Add at least one AI provider key only if you want LLM features; deterministic paths still work for supported features.

3. Apply migrations and optionally seed development data:

   ```powershell
   npm run db:migrate
   npm run db:seed
   ```

4. Start three processes in **three PowerShell terminals**, from the repository root:

   ```powershell
   npm run dev -w @copilot/api
   ```

   ```powershell
   npm run dev:worker -w @copilot/api
   ```

   ```powershell
   npm run dev -w @copilot/web
   ```

   The web app is at `http://localhost:3000`, API at `http://localhost:4000`, health at `http://localhost:4000/health`, and Swagger at `http://localhost:4000/docs`.

5. To enable workflow/email automation, start n8n at `http://localhost:5678`, import the five JSON files from `n8n/workflows`, configure credentials and matching internal key, then activate the workflows you need.

Useful checks:

```powershell
npm run typecheck -w @copilot/api
npm run typecheck -w @copilot/web
npm test -w @copilot/api
npm test -w @copilot/connectors
```

**If resuming feature work:** first decide whether the next task concerns (a) the current deterministic/embedding-based matching and existing product, (b) a genuinely new RAG pipeline, or (c) a dedicated LLM eval suite. Only (a) exists today; treat (b) and (c) as new work with explicit data, privacy, and quality requirements.

## 11. Repository map and further reading

```text
apps/
  api/                 NestJS REST API, worker, Prisma schema and migrations
  web/                 Next.js server edition and static/local browser edition
packages/
  shared/              Shared domain and deterministic intelligence
  connectors/          Job-source integrations and harvesting tools
n8n/workflows/         Importable automation workflows
infra/                 Local Docker Compose services
docs/                  Setup, API, deployment, product, discovery, readiness
.github/workflows/     CI, deployment, and static-pages workflows
```

- [Setup and troubleshooting](./SETUP.md)
- [API endpoints](./API.md)
- [Deployment options](./DEPLOYMENT.md)
- [Job discovery and source coverage](./JOB_DISCOVERY.md)
- [Product flows and roadmap](./PRODUCT.md)
- [Production readiness notes](./PRODUCTION_READINESS.md)
