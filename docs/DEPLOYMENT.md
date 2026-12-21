# Deployment guide

The order of work, and what is still open, is in [LAUNCH.md](LAUNCH.md).

Everything runs on free plans, with two accounts: **Render** (web app, API with background jobs, Redis; see [`render.yaml`](../render.yaml)) and **Neon** (Postgres, which also keeps the uploaded files). GitHub Actions collects the jobs and publishes them with the demo; the API imports that file.

## 1. Create the database
1. Sign up at [neon.com](https://neon.com) and create a project in **Frankfurt**, Postgres 16 or newer.
2. Click **Connect**, switch **Connection pooling** off, and copy the address (`postgresql://…`). It contains the password: paste it only into Render.

## 2. Create the services
1. Sign up at [render.com](https://render.com) with GitHub.
2. New → **Blueprint** → choose this repository and the `main` branch.
3. Paste the Neon address into `DATABASE_URL`, the only value it asks for, and apply. Every plan shown must be **Free**.

Render generates the other secrets and connects the parts. If it gives the services other addresses than `visa-job-copilot.onrender.com` and `visa-job-copilot-api.onrender.com`, correct them in `render.yaml` and push.

## 3. Check it
1. `https://visa-job-copilot-api.onrender.com/health` answers `"status":"ok"`.
2. Jobs appear after the first import. On a free server this takes several minutes.
3. Register, upload a resume, open the download link, track a job, delete the account.
4. **Sign-in limits count per visitor.** Enter a wrong password 11 times on a computer until it says to wait, then sign in on a phone using mobile data. If the phone is blocked too, `TRUST_PROXY` in `render.yaml` is wrong for Render's current setup: lower or raise it until only the computer is blocked. (3 comes from other Render users; Render does not document it.)

## Limits of the free plans
- **Sleep**: after 15 minutes without visitors a service stops; the next visit waits a minute or two. Reminders and digests run only while it is awake.
- **Hours**: 750 a month for both services together. They count only while awake.
- **Size**: 512 MB of memory and a tenth of a processor. Good for a demo and first testers, not for many people at once.
- **Neon**: 1 GB of data, 5 GB of traffic and 100 compute hours a month. Over a limit, the database pauses until the next month.
- **Email**: none by default, so nobody can reset a forgotten password. Render blocks the usual mail ports on free services; use a provider that also accepts port 2525, and set `SMTP_URL` (`smtp://user:password@host:2525`) and `MAIL_FROM` on the API.
- Plans change: check both providers' pricing pages now and then.

## Optional
- **Google / GitHub sign-in**: add `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` (or the `AUTH_GITHUB_*` pair) to the web service, set `NEXT_PUBLIC_AUTH_PROVIDERS` to `google,github` in `render.yaml`, and deploy. Callback: `https://visa-job-copilot.onrender.com/api/auth/callback/google` and `/github`.
- **AI, error alerts**: add the keys to the API service; see `.env.example`. Job-source keys go into the GitHub repository's Actions secrets, because the collection runs there.
- **Contact address**: `NEXT_PUBLIC_CONTACT_EMAIL` on the web service. The privacy policy and terms show it.

## 4. Growing beyond free
Change `plan:` in `render.yaml`; nothing else has to move.

| Part | Plan | Why |
|---|---|---|
| API | `0.5c-512mb`, later `1c-2g` | No sleep. Collecting jobs itself (without `JOB_FEED_URL`) used 564 MB, so it needs `1c-2g` |
| Web | `0.5c-512mb` | No sleep |
| Redis | `256mb` | Queued work survives a restart |
| Files | S3 or Cloudflare R2: set the `S3_*` values on the API before the first real users | Files are not moved between the database and S3 |
| Email | Any provider, normal ports work on paid plans | Password reset, digests |

**Other hosts**: the API also runs from `apps/api/Dockerfile`; the web app is `npm run build -w @copilot/web`, then `npm run start:render -w @copilot/web`. Set `TRUST_PROXY` to the number of proxies in front.

## 5. n8n (optional)
- **n8n Cloud**: set Variables `COPILOT_API_URL`, `COPILOT_APP_URL`, `COPILOT_FROM_EMAIL`, `N8N_SELF_URL`; import `n8n/workflows/*.json`; create the `Copilot Internal Key` (Header Auth) and `SMTP` credentials; activate.
- **Self-hosted** (Railway/Render template): same env as `infra/docker-compose.yml`, `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`, Postgres backend.
- Set the API's `N8N_WEBHOOK_BASE_URL=https://<n8n-host>/webhook`.

## 6. CI/CD (GitHub Actions)
- `ci.yml` — on PRs and `main`: install, Prisma generate, migrations applied to a throwaway Postgres, typecheck, unit tests, build both apps, then the end-to-end test against the running API.
- Render deploys a push to `main` once every GitHub check on it has passed (`autoDeployTrigger: checksPass`). No repository secrets are needed. The API's build applies database migrations.

## 7. Static demo on GitHub Pages
`pages.yml` builds `apps/web` with `BUILD_TARGET=pages` (`npm run build:pages`) on every push to `main` and publishes it to `https://<user>.github.io/<repo>/`.
In this mode `NEXT_PUBLIC_LOCAL_MODE=true` swaps the HTTP client for an in-browser implementation of the API (`src/lib/local`) backed by localStorage. Auth.js and middleware are left out of the static build.
One-time setup: **Settings → Pages → Source: GitHub Actions**.

## 8. Production checklist
- [ ] n8n, if used, has the same `INTERNAL_API_KEY` as the API.
- [ ] `NODE_ENV=production` (disables Swagger UI).
- [ ] With S3 storage: the bucket is private. CORS is not needed (downloads use signed links).
- [ ] `ERROR_WEBHOOK_URL` set, and API logs (JSON on stdout) kept somewhere searchable.
- [ ] Backups: know how far back your database plan can restore. Restore once as a test.
- [ ] Spend limits set on every AI provider account.
- [ ] Privacy policy and terms reviewed; `NEXT_PUBLIC_CONTACT_EMAIL` set.
