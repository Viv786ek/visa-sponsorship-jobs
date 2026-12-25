# Job Copilot

**Find the jobs that can actually sponsor your visa.** Job Copilot collects open roles from public company career boards, reads what each posting says about visas, and scores every job against your resume and your right to work.

[**Open the live demo**](https://viv786ek.github.io/visa-sponsorship-jobs/) · [Try it with a sample resume](https://viv786ek.github.io/visa-sponsorship-jobs/discover/?sample=1) (no sign-up) · [Employers sponsoring now](https://viv786ek.github.io/visa-sponsorship-jobs/sponsors/)

[![CI](https://github.com/Viv786ek/visa-sponsorship-jobs/actions/workflows/ci.yml/badge.svg)](https://github.com/Viv786ek/visa-sponsorship-jobs/actions/workflows/ci.yml) [![Site](https://github.com/Viv786ek/visa-sponsorship-jobs/actions/workflows/pages.yml/badge.svg)](https://github.com/Viv786ek/visa-sponsorship-jobs/actions/workflows/pages.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![Jobs ranked for a sample candidate, each with a score, a visa label and the reasons](docs/images/matches.jpg)

## The problem

If you need a visa, most job listings are a dead end, and you often find out after applying. Job boards rarely let you filter on sponsorship, and when a posting does mention it, the answer is one sentence near the bottom. Job Copilot reads that sentence for you, shows it as evidence, and ranks jobs by whether you fit *and* could be hired there.

## What it does

- **Finds jobs:** about 17,000 open roles from 600+ company career boards and public job feeds, refreshed every six hours.
- **Reads the visa line:** offers, refuses, or doesn't say, with the quoted sentence. UK and Dutch official sponsor registers add a second signal.
- **Scores the match:** 0 to 100 from skills, experience, title, location and work rights. The same rules apply to every job, and each reason is shown.
- **Helps you apply:** tailored resume, cover letter, outreach and interview prep. Code checks remove skills, employers and numbers that aren't in your original resume.
- **Tracks what happens:** applications, interviews and follow-up reminders.

It never applies on your behalf, and it doesn't scrape LinkedIn, Indeed or Wellfound.

## Does it work?

Visa detection is the feature people would rely on most, so it is measured. On 209 held-out postings from the live index:

| | Before | Now |
|---|---|---|
| Correct label | 78.5% | **93.8%** |
| Refusals caught | 61% | **90%** |
| Sponsorship offers caught | 45% | **82%** |

The set is small and was labelled in one AI-assisted pass, so treat these as estimates. [Method and limits](docs/EVALUATION.md) · [Same numbers in the product](https://viv786ek.github.io/visa-sponsorship-jobs/accuracy/). CI fails if accuracy drops.

## How it is built

One codebase ships two editions. The **browser edition** (the live demo) runs the whole product client-side, so a resume never leaves the device. The **server edition** adds accounts, background jobs and email.

```mermaid
flowchart LR
  S["Career boards and job feeds"] --> C["connectors<br/>fetch, enrich, de-duplicate"]
  C -->|"GitHub Actions, every 6 h"| D["Static job index"]
  D --> B["Browser edition<br/>matching runs on the device"]
  D -->|"job feed import"| W["Worker<br/>BullMQ"]
  W --> P[("PostgreSQL")]
  P --- A["NestJS API"]
  A --- N["Next.js server edition"]
  M["shared<br/>visa, matching, guardrails"] -.-> B
  M -.-> W
  M -.-> A
  L["Optional AI: Gemini, OpenAI, Claude or local"] -.-> A
```

| Decision | Why |
|---|---|
| [Rules, not an LLM, for scoring and visa labels](docs/decisions/0001-deterministic-core.md) | Every label can be explained and tested, and scoring 17,000 jobs costs nothing |
| [One domain package, two editions](docs/decisions/0002-two-editions.md) | The free demo and the hosted product can't drift apart |
| [The published index feeds the server](docs/decisions/0003-index-as-feed.md) | Import peaked at 249 MB instead of 564 MB, which fits a free 512 MB host |

**Stack:** TypeScript, Next.js 15, React 19, NestJS 10, PostgreSQL, Prisma, Redis, BullMQ, Tailwind, GitHub Actions.

## Run it

You need Node 20 or newer, and Docker.

```bash
npm install
npm run build -w @copilot/shared && npm run build -w @copilot/connectors
npm run infra:up
cp .env.example apps/api/.env && cp .env.example apps/web/.env.local   # then fill in the secrets
(cd apps/api && npx prisma migrate deploy)
npm run dev
```

Open http://localhost:3000. More in [setup](docs/SETUP.md) and [free hosting on Render and Neon](docs/DEPLOYMENT.md).

```
apps/web            Next.js app, both editions
apps/api            NestJS API and background worker
packages/shared     visa detection, matching, resume parsing, guardrails, evaluation set
packages/connectors job sources, enrichment, index builder
```

## Status

The browser edition is live. The server edition passes unit and end-to-end tests in CI but is not hosted yet. AI writing is optional and has been tested with mocked providers, not yet with a live key; without one, documents come from templates.

[Case study](docs/CASE_STUDY.md) · [Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

MIT licensed.
