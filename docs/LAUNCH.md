# Launch guide

What has to happen between this repository and paying or public users, in order. Account setup steps are in [DEPLOYMENT.md](DEPLOYMENT.md).

## Two editions

| | Server edition (the product) | Browser edition (the demo) |
|---|---|---|
| Runs on | API + Postgres + Redis | GitHub Pages, no server |
| Accounts | Email and password, optional Google/GitHub | None: data stays in one browser |
| Jobs | Imported into Postgres from the data GitHub Actions collects every six hours | Static file rebuilt every six hours |
| Use it for | Customers | Showing the idea. GitHub Pages does not allow commercial use |

## P0: before the first real user

- [ ] **Render and Neon accounts**, both free ([DEPLOYMENT.md](DEPLOYMENT.md), steps 1 and 2). A domain is not needed.
- [ ] **Decide on paid plans** before charging anyone: free services sleep, and Render does not recommend them for production.
- [ ] **Email**: `SMTP_URL` and `MAIL_FROM`; with your own domain also SPF and DKIM. Without it nobody can reset a password.
- [ ] **Contact address**: `NEXT_PUBLIC_CONTACT_EMAIL`. The privacy policy and terms show it.
- [ ] **Legal review** of `/privacy` and `/terms`. They describe what the software does, but they are drafts and no lawyer has read them.
- [ ] **Source terms**: confirm that each job source allows commercial use. Some public feeds ask for attribution or a link back, and that can change.
- [ ] **Backups**: turn on point-in-time recovery, then restore once into an empty database.
- [ ] **Sign-in limits**: test that they count per visitor ([DEPLOYMENT.md](DEPLOYMENT.md), step 3).
- [ ] **Alerts**: `ERROR_WEBHOOK_URL` and an uptime check on `GET /health`.

## P1: launch week

- [ ] Google and GitHub sign-in (`AUTH_*`, and list them in `NEXT_PUBLIC_AUTH_PROVIDERS`).
- [ ] `GEMINI_API_KEY` for richer parsing and writing. Free-tier terms may allow Google to use the content; resumes are personal data, so use a paid project and name the provider in the privacy policy.
- [ ] Free keys for Adzuna, Jooble, Reed and USAJobs for wider coverage.
- [ ] Product analytics without cookies, if any.

## P2: after launch

- Billing. Plans and the monthly AI limit exist (`User.plan`, `FREE_PLAN_MONTHLY_AI_CALLS`); there is no payment provider and no pricing page.
- A separate worker (`node dist/worker.js`, with `RUN_WORKER=false` on the API) once scoring slows the API down.
- Nest 10 and zod 3 to their current major versions. `npm audit` reports no critical issue; the two high ones (`zod`, and `openai` through it) are about memory use on very large inputs. Requests are limited to 4 MB and rate limited, so the exposure is small.
- `package.json` → `overrides` pins patched versions of indirect dependencies. Remove each one once its parent package asks for a fixed version itself.

## First deployment

Follow [DEPLOYMENT.md](DEPLOYMENT.md).

## Running it

| Situation | What to do |
|---|---|
| Error alert | Find the request in the API logs (JSON, one line each). Alerts carry no personal data |
| No new jobs | Look at the "Harvest jobs" workflow on GitHub, then for `Job feed` in the API log. Sources fail on their own without stopping the others |
| Bad release | Redeploy the previous image. Migrations only add, so the older version still runs |
| Lost data | Restore to a new database, check it, then change `DATABASE_URL` |
| Scoring rules changed | Raise `SCORING_VERSION` in `packages/shared/src/matching.ts`. The worker re-scores everyone once |
| User asks for or about their data | Settings → Download my data, or Delete account. Deletion also removes the stored files |
| Leaked secret | Replace it and restart. A new `JWT_SECRET` signs everyone out |

## Tests

```bash
npm test -w @copilot/api && npm test -w @copilot/connectors   # no services needed
npm run test:e2e -w @copilot/api                              # needs a running API, see the file header
```

CI runs both, with real Postgres, Redis and S3-compatible storage.
