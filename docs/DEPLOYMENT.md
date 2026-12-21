# Deployment guide

The order of work, and what is still open, is in [LAUNCH.md](LAUNCH.md).

Everything runs on **Render** from one file, [`render.yaml`](../render.yaml): web app, API with background jobs, Postgres and Redis. Files go to **Cloudflare R2** (or AWS S3), email through any **SMTP** provider.

## 1. Before you start
You need a domain, and these two accounts:

1. **Cloudflare R2**: create a private bucket named `job-copilot` and an API token with Object Read & Write. Note the endpoint (`https://<account>.r2.cloudflarestorage.com`) and both keys.
   AWS S3 instead: in `render.yaml` set `S3_REGION` to the bucket's region, add `S3_FORCE_PATH_STYLE: 'false'`, and leave `S3_ENDPOINT` empty.
2. **Email** (Resend, Brevo, Postmark, SES…): verify your domain there and note the SMTP address. `smtps://user:password@host:465`; write special characters in the password as `%40` style codes.

## 2. Create it on Render
1. New → **Blueprint** → choose the repository and the `main` branch.
2. Render asks for these values. Decide the two addresses now, even though the domain is connected in step 3.

| Value | Service | Example |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | web | `https://www.example.com` |
| `NEXT_PUBLIC_API_URL` | web | `https://api.example.com` |
| `NEXT_PUBLIC_CONTACT_EMAIL` | web | `hello@example.com` |
| `APP_URL` | API | same as `NEXT_PUBLIC_SITE_URL` |
| `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | API | from R2 |
| `SMTP_URL`, `MAIL_FROM` | API | `Job Copilot <hello@example.com>` |

Render generates the other secrets (`JWT_SECRET`, `INTERNAL_API_KEY`, `AUTH_SECRET`) and connects the database and Redis by itself. Never paste these into chat or the repository.

## 3. Connect the domain
Service → Settings → Custom Domains: `www.example.com` on `job-copilot-web`, `api.example.com` on `job-copilot-api`. Add the DNS records Render shows. Certificates and the redirect to HTTPS are automatic.

Trying it without a domain: use the two `onrender.com` addresses shown on the services as the values above, then run Manual Deploy on the web app, because its addresses are built into the pages.

## 4. Check it
1. `https://api.example.com/health` answers `"status":"ok"`.
2. Jobs appear within a few minutes: an empty database starts collecting by itself.
3. Register, confirm the email, upload a resume, track a job, delete the account.
4. **Sign-in limits count per visitor.** Enter a wrong password 11 times on a computer until it says to wait, then sign in on a phone using mobile data. If the phone is blocked too, `TRUST_PROXY` in `render.yaml` is wrong for Render's current setup: lower or raise it until only the computer is blocked. (3 comes from other Render users; Render does not document it.)

## Optional
- **Google / GitHub sign-in**: add `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` (or the `AUTH_GITHUB_*` pair) to the web service, set `NEXT_PUBLIC_AUTH_PROVIDERS` to `google,github` in `render.yaml`, and deploy. Callback: `https://www.example.com/api/auth/callback/google` and `/github`.
- **AI, job-source keys, error alerts**: add them to the API service; see `.env.example`.
- **Railway, Fly or your own server**: the API is `apps/api/Dockerfile`; the web app is `npm run build -w @copilot/web`, then `npm run start:render -w @copilot/web`. Set `TRUST_PROXY` to the number of proxies in front.

## 5. n8n (optional)
- **n8n Cloud**: set Variables `COPILOT_API_URL`, `COPILOT_APP_URL`, `COPILOT_FROM_EMAIL`, `N8N_SELF_URL`; import `n8n/workflows/*.json`; create the `Copilot Internal Key` (Header Auth) and `SMTP` credentials; activate.
- **Self-hosted** (Railway/Render template): same env as `infra/docker-compose.yml`, `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`, Postgres backend.
- Set the API's `N8N_WEBHOOK_BASE_URL=https://<n8n-host>/webhook`.

## 6. CI/CD (GitHub Actions)
- `ci.yml` — on PRs and `main`: install, Prisma generate, migrations applied to a throwaway Postgres, typecheck, unit tests, build both apps, then the end-to-end test against the running API.
- Render deploys a push to `main` once every GitHub check on it has passed (`autoDeployTrigger: checksPass`). No repository secrets are needed. The API's container applies database migrations before it starts.

## 7. Static demo on GitHub Pages
`pages.yml` builds `apps/web` with `BUILD_TARGET=pages` (`npm run build:pages`) on every push to `main` and publishes it to `https://<user>.github.io/<repo>/`.
In this mode `NEXT_PUBLIC_LOCAL_MODE=true` swaps the HTTP client for an in-browser implementation of the API (`src/lib/local`) backed by localStorage. Auth.js and middleware are left out of the static build.
One-time setup: **Settings → Pages → Source: GitHub Actions**.

## 8. Production checklist
- [ ] n8n, if used, has the same `INTERNAL_API_KEY` as the API.
- [ ] `NODE_ENV=production` (disables Swagger UI).
- [ ] Bucket is private; CORS on bucket not required (downloads use presigned GET redirects).
- [ ] `ERROR_WEBHOOK_URL` set, and API logs (JSON on stdout) kept somewhere searchable.
- [ ] Backups: database → Recovery shows point-in-time recovery. Restore once as a test.
- [ ] Spend limits set on every AI provider account.
- [ ] Privacy policy and terms reviewed; `NEXT_PUBLIC_CONTACT_EMAIL` set.
