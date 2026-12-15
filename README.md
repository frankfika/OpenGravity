# OpenGravity

**English** | [简体中文](./README.zh-CN.md)

OpenGravity is an AI-native learning and knowledge-exploration platform: personal AI-generated curricula, courses, nano-degrees, hackathons, practice projects, certificates, and an AI tutor. The production application is a React/Vite frontend, a NestJS API, and an independent BullMQ AI Worker. The Go API in `apps/api-go` is a **frozen** reference implementation: its migration stopped at Phase 3, it has never received production traffic, and it must not receive any.

> **Single-product repository:** this repository holds the full OpenGravity platform — organization governance, advanced identity, AI cost controls, high-availability operations, white-label delivery, and commercial support. There is no separate Community Edition any more; the former public AGPL-3.0 repository was archived and its history merged here. See [Product Strategy](./docs/PRODUCT_STRATEGY.md).

## Repository

| Item | Value |
| --- | --- |
| Git | `git@github.com:frankfika/OpenGravity.git` (public, proprietary license) |
| Scion | [13916784060/OpenGravity](https://scion.opencsg.com/13916784060/OpenGravity) |
| Branching | `main` is the only long-lived branch; releases are immutable tags `vX.Y.Z` |
| License | Proprietary — all rights reserved, see [LICENSE](./LICENSE) |
| Strategy | [Product Strategy](./docs/PRODUCT_STRATEGY.md) · [Contributing](./CONTRIBUTING.md) · [Security](./SECURITY.md) · [Trademarks](./TRADEMARKS.md) |

## Release status

**Upgrading from v1.15.0 to main** requires applying `20261215090000_topic_works` and `20261215140000_hackathon_audience` in order before updating the API and web app. See the [hackathon operations guide](./docs/features/hackathon-lifecycle.md) and [topic configuration](./docs/OPEN_GRAVITY_TOPICS.md).

The **v1.15.0** release introduces OpenGravity. Deploy the web app and API together. This release adds no database migration. See [CHANGELOG.md](./CHANGELOG.md) for details.

Run `pnpm docs:check` to validate documentation links. See [Common commands](#common-commands) for tests and release checks.

> **AI personal courses:** introduced in v1.7.0 and hardened through v1.11.0, learners can turn a question, keyword, topic, or book into a private editable course with structured lessons, understanding checks, saved explanation variants, and a course-aware tutor. The production capability remains off by default until the target environment passes the real-provider activation gate.

> **Payments:** mock payment and refund operations are development-only (`ENABLE_MOCK_PAYMENTS=true` when `NODE_ENV !== production`). Production mock endpoints return `503`; paid purchase and refund requests are routed to a traceable enterprise inquiry flow until a real payment provider and verified webhooks are released. Paid courses currently lead buyers to the enterprise inquiry channel.

> **Legal content:** the public legal pages now describe only the currently available capabilities. They are product copy, not a substitute for jurisdiction-specific legal review.

## Product Documentation & User Journeys

| Resource | What it covers |
| --- | --- |
| [**Product Manual (产品说明书)**](./docs/PRODUCT_MANUAL.md) | Current platform overview: positioning, RBAC matrix, 10 product domains, core journey flows, safeguards, delivery architecture, and honest product boundaries |
| [**Feature-domain specifications (`docs/features/`)**](./docs/features/README.md) | 10 domain specs (`identity-and-sso`, `learning-workspace`, `degrees-and-access`, `hackathon-lifecycle`, `payments-and-orders`, `ai-course-generation`, `ai-operations`, `uploads-and-imports`, `admin-console`, `white-label-cms`) |
| [**User journey documents (`docs/user-journeys/`)**](./docs/user-journeys/README.md) | 10 role-based end-to-end journeys with real breakpoint tracking (`visitor`, `student`, `hackathon-participant`, `instructor`, `admin`, `enterprise`) |
| [**Product Feature Catalog**](./docs/FEATURES.md) · [**中文功能书**](./docs/FEATURES.zh-CN.md) | Complete per-domain catalog (`name / role / purpose / capabilities / rules / entry points`) |
| [**User Manual**](./docs/USER_MANUAL.md) · [**Admin Manual**](./docs/ADMIN_MANUAL.md) | Learner walkthroughs and 12-page administrator operations SOP |
| [**Glossary**](./docs/GLOSSARY.md) | Shared product and technical terminology |
| [**AI Go-Live Runbook**](./deploy/AI_GO_LIVE.md) · [**v1.10 Test Guide**](./docs/TEST-GUIDE-v1.10.zh-CN.md) | AI personal-course activation gates, kill switches, and QA guide |

## What is included

### Learners

- Create a private AI course from a question, keyword, topic, or book, then edit and approve its curriculum before lesson generation.
- Learn from structured AI lessons, request simpler/deeper/example-based explanations, complete three-question understanding checks, and continue with a project-aware AI tutor.
- Get AI tutor answers that cite their sources with `src` tags of the form `TYPE:ID:TITLE:URL` (course / degree / hackathon / site / lesson). A citation carries no video timestamp — `positionSec` belongs to lesson notes.
- Resume the last lesson and reading position across refreshes and authenticated sessions.
- Browse published courses, nano-degrees, instructors, and hackathons (internal registration or external link, per event).
- Register for an on-site hackathon with its custom form. Successful submission confirms registration immediately. An optional referral code is available when invitations are enabled.
- Open **My Learning → My Hackathons** to see your registration. In the event’s **Submissions** section, save a draft or submit your project using the materials requested by the organizer, including a cloud share link and optional access code.
- Filter free, paid, and charity courses without silently hiding a category.
- Enroll in free content and track lesson completion.
- Receive course certificates after completing all lessons.
- Receive degree certificates only after completing every lesson in every course attached to an active degree enrollment.
- Download a certificate as an SVG file from the certificate list, or open the certificate detail page and use the browser print dialog to save it as PDF.
- Review orders, certificates, notifications, account bindings, and AI preferences from the learner dashboard.
- Verify active certificates through the public verification page.

### Instructors and administrators

- Control personal-course availability and platform AI budgets independently, inspect queue/provider/cost metrics, evaluate alerts, and replay eligible DLQ jobs with an audit trail.
- Manage courses, chapters, lessons, degrees, instructors, users, badges, hackathons, enterprise inquiries, reviews, AI settings (5-tab `/admin/ai`), and site configuration (13-tab `/admin/settings`) across the 12-page admin console.
- Configure events, featured ordering, posters, registration questions and submission requirements in the event editor. Open **Event Management** to view registrations, export referral statistics and evaluate submitted work. Event winners receive a hackathon certificate in their dashboard.
- Use CMS-backed navigation, page copy, enums, industries, testimonials, search terms, and footer content across 16 CMS tables. CMS admin writes go through an explicit DTO-to-Prisma field mapping, so fields that do not exist in the table are dropped with a warning instead of failing the request.
- Inspect audit logs and operational dashboards based on real stored events.
- Configure email/password (`≥12` chars with upper + lower + digit + symbol) and Google/GitHub OAuth. SAML (`sso.saml`) is not fully delivered yet: its provider is filtered out of the login provider list and `GET /auth/sso.saml/start` returns `400`, so it cannot be used as a browser login method today.
- Note on theme: the web app currently enforces a unified light mode (`apps/web/src/stores/themeStore.ts`); live dark-mode switching is not active.

### Reliability and product safeguards

- Anonymous degree APIs expose published content only.
- API failures render explicit retry states instead of pretending that no content exists.
- Missing AI providers and the unfinished AI/URL-import features of the frozen Go implementation return `503` instead of fabricated success data.
- Payment never acts as proof of course or degree completion.
- Revoked certificates remain auditable, and the unique key `(userId, type, refId)` means a revoked certificate still occupies its slot — re-completing the same content does not issue a second certificate for it.
- Enrollment access is granted through the `EnrollmentGrant` ledger: one target can hold `order`, `degree`, and `direct` grants side by side, and a refund revokes only the grant that came from that source instead of overwriting the others.
- Referral attribution is recorded on the first successful registration. Repeat registrations keep the original attribution. Cancelling a registration reduces the active count, while the points ledger retains rewards already issued.
- Notification links are constrained to real dashboard routes.
- Dialogs and drawers include accessible names, Escape handling, focus trapping, and focus restoration.
- Production request-body limits are applied at the reverse proxy before requests reach the API.
- Personal AI courses are owner/admin only, never enter public discovery or degree paths, and never grant platform points, badges, or formal certificates.
- AI generation uses transactional outbox delivery, durable provider checkpoints, per-user concurrency limits, atomic budget reservations, and conservative crash/timeout accounting.

## Architecture

```mermaid
flowchart LR
  Browser["React 19 + Vite + Tailwind"] --> Nginx["Nginx / TLS / routing"]
  Nginx --> API["NestJS API /api/v1"]
  API --> MySQL["MySQL 8 + Prisma"]
  API --> Redis["Redis throttling and runtime state"]
  Redis --> Worker["Independent BullMQ AI Worker"]
  Worker --> MySQL
  Worker --> Providers
  API --> MinIO["MinIO object storage"]
  API --> Providers["Configured OAuth and external providers"]
  Go["Frozen Go API (apps/api-go)"] -. "frozen reference — not in the production path" .-> MySQL
```

The public API prefix is `/api/v1`. Swagger is available at `/api/docs` in environments where API documentation is enabled.

`apps/api-go` is a frozen reference implementation. Its migration stopped at Phase 3 and it has never received production traffic: `deploy/nginx.conf` upstreams to `api:8080` only and `docker-compose.production.yml` has no Go service. The directory must not be deleted — `go build ./...` runs in `scripts/ai-course/run-contracts.mjs`, which CI executes as the `ai-contracts` job, and `publish-images` depends on that job, so removing the module breaks the production image release chain.

Health endpoints:

- `GET /api/v1/health` — liveness.
- `GET /api/v1/health/ready` — MySQL, Redis, and MinIO readiness.

## Repository layout

```text
.
├── apps/
│   ├── api/                 NestJS production API (37 domain modules)
│   ├── api-go/              FROZEN Go reference implementation — migration stopped at Phase 3,
│   │                        never in the production path. Do not delete: `go build ./...` is on the
│   │                        release gate chain (ci.yml ai-contracts → publish-images)
│   └── web/                 React/Vite web app — unified light mode (`themeStore.ts`); colors only via src/styles/tokens.css
│                              (ink surfaces: bg-neutral-950 + text-ink-fg; see apps/web/DESIGN.md)
├── packages/
│   └── shared-types/        shared TypeScript contracts (dist/ is a committed build artifact)
├── prisma/                  canonical schema and migrations
├── deploy/                  production validation and entrypoints
├── scripts/                 setup, release gates, secret and license scan, documentation link check
├── docs/                    architecture, product, and roadmap documents,
│                            plus docs/features/ (per-domain specs) and docs/user-journeys/ (journeys)
├── .github/workflows/       CI, Go API, deploy, and the automerge bot
├── docker-compose.yml       local dependencies
└── docker-compose.production.yml
```

## Quick start

### Requirements

- Node.js 20 or newer
- pnpm 11.18.0
- Docker Desktop or a compatible Docker engine

### Automated demo setup

```bash
git clone git@github.com:frankfika/OpenGravity.git OpenGravity
cd OpenGravity
pnpm install
pnpm setup:demo
```

The setup script starts the local dependencies, prepares the database, loads demo data, and starts the application. Open <http://localhost:5500> for the web app and <http://localhost:8080/api/docs> for Swagger.

### Manual setup

```bash
cp .env.example .env
pnpm install
docker compose up -d mysql redis minio
pnpm db:generate
pnpm db:migrate
pnpm db:seed:demo
pnpm dev
```

Do not reuse `.env.example` credentials in production. Production configuration must pass the repository validation script before deployment.

## Common commands

```bash
pnpm dev                 # start all workspace development servers
pnpm dev:web             # start the web application only
pnpm dev:api             # start the NestJS API only
pnpm setup:demo          # one-shot local environment: dependencies, schema, demo data
pnpm lint                # TypeScript and lint checks
pnpm test                # deployment, API, and web unit tests
pnpm build               # production builds
pnpm check               # lint + unit tests + production builds
pnpm e2e                 # Playwright browser suite
pnpm e2e:real            # real API + DB + Redis + MinIO business flow
pnpm check:go            # Go formatting, vet, build, and non-Docker tests
pnpm check:full          # complete local release gate
pnpm e2e:ai-course      # AI course browser release gate
pnpm test:queue-recovery # real queue and recovery evidence
pnpm deploy:ai-course:preflight # production AI configuration/contracts
pnpm deploy:validate     # validate production environment configuration
pnpm db:migrate          # apply development database migrations
pnpm --filter @secondplanet/api db:migrate:prod # apply production database migrations (deploy only)
bash scripts/scan.sh     # secret and dependency-license scan (release gate)
pnpm docs:check          # strict documentation link and anchor check (node scripts/check-doc-links.mjs --strict)
```

The Go Docker E2E suite is intentionally excluded from `check:go`: it currently starts many MySQL containers and is not yet a stable release gate. `apps/api-go` is frozen and never receives production traffic, but it must keep compiling because `go build ./...` runs inside the `ai-contracts` release gate.

## Configuration

Copy `.env.example` to `.env` for local development. Important groups include:

| Group | Purpose |
| --- | --- |
| `DATABASE_URL` | MySQL connection used by Prisma |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` | shared throttling, BullMQ queues, and runtime state (optional `REDIS_DB`) |
| `MINIO_*` | object-storage endpoint and credentials |
| `JWT_*` | access and refresh token signing |
| `AUTH_PROVIDERS` | enabled authentication provider list (`email_password`, `oauth.google`, `oauth.github`) |
| `AUTH_OAUTH_*` | OAuth client and callback configuration |
| `ENABLE_MOCK_PAYMENTS` | explicit development-only mock payment switch (`false` in production; endpoints return `503`) |
| `CORS_ORIGIN` | comma-separated allowed production web origins |
| `AI_PERSONAL_COURSES_ENABLED` | deploy-time personal-course capability flag; defaults to `false` |
| `AI_PLATFORM_DAILY_BUDGET_USD` | hard daily platform-provider budget |
| `AI_FEATURE_DAILY_BUDGET_RATIOS` | per-feature budget allocation |
| `AI_JOB_*` / `AI_WORKER_*` | queue leases, concurrency, reconciliation, and Worker heartbeat |
| `AI_OPS_ALERT_WEBHOOK` | HTTPS operations alert destination required when the feature is enabled |

Authentication examples:

```bash
# Email and password only
AUTH_PROVIDERS=email_password

# Email and Google OAuth
AUTH_PROVIDERS=email_password,oauth.google
AUTH_OAUTH_GOOGLE_CLIENT_ID=example.apps.googleusercontent.com
AUTH_OAUTH_GOOGLE_CLIENT_SECRET=replace-me
AUTH_OAUTH_GOOGLE_REDIRECT_URI=https://opengravity.example.com/auth/oauth/callback
```

Only advertise a provider after its complete start, callback, account-linking, and error paths have been verified.

## Production deployment

Production runs the NestJS API behind Nginx with MySQL, Redis, and MinIO. The deployment workflow is manually dispatched and creates an immutable release directory before switching the `current` symlink.

The live production environment is hosted on Tencent Cloud at `https://www.secondplanet.cc`. Verify a deployment with `https://www.secondplanet.cc/healthz` (expected: `ok`). Note that the local `.env.production` targets a local test domain (`academy.test.local`) and is not the production configuration.

Before deployment:

```bash
pnpm check:full
pnpm deploy:ai-course:preflight
docker compose --env-file .env.production -f docker-compose.production.yml config --quiet
```

The production workflow expects configured GitHub environments and deployment secrets. Creating a GitHub release does not automatically deploy production.

### Deploying to production (current path: direct SSH, no GitHub Actions)

> **GitHub Actions is currently unusable for this repository.** The organization's billing is locked, so every job — including `workflow_dispatch` on `Deploy production` — fails before it starts with:
>
> > The job was not started because recent account payments have failed or your spending limit needs to be increased.
>
> Until billing is fixed, **deploy manually over SSH**. The workflow file `.github/workflows/deploy-production.yml` still describes the intended shape of a release and remains useful as reference, but do not spend a run on it.

The production host pulls its own source. A read-only deploy key is registered on the repository, so the server clones the commit itself instead of receiving an uploaded archive.

| Item | Value |
| --- | --- |
| Host | `49.234.25.35` (Tencent Cloud Lighthouse, Shanghai) |
| User | `ubuntu` (passwordless `sudo`; root SSH disabled) |
| Local private key | `~/Documents/secretkey/serverdeploy.pem` (RSA 2048, mode `0600`) |
| Deploy root | `/opt/secondplanet-enterprise/` (`current` symlink → `releases/<40-char SHA>`) |
| Production env | `shared/.env.production` (`0600`; all secrets live here — grep on the server, never copy values into a repo or a doc) |
| Backups | `shared/backups/<UTC timestamp>/` (`mysql.sql` + `minio/` + `manifest.txt`) |
| Server-side deploy key | `~/.ssh/sp_git_deploy` (read-only; registered as a GitHub deploy key) |

**Step 1 — commit and push.** The release directory is named after the commit SHA, so the commit must exist on the remote before the server fetches it.

```bash
git add -A && git commit -m "..." && git push origin main
```

Push over HTTPS: GitHub's SSH endpoint rejects connections from some networks (`Connection closed by <ip> port 22`). Use `gh auth setup-git` and an `https://` remote.

**Step 2 — free disk space.** The 40 GB disk routinely sits at 85–93 %. Space is consumed by Docker images, not by `releases/` (each release is ~15 MB): every API image is ~1.4 GB and old ones accumulate. **Prune before building**, or the build dies with `no space left`:

```bash
ssh -i ~/Documents/secretkey/serverdeploy.pem ubuntu@49.234.25.35 \
  'docker image prune -f && docker builder prune -f'
```

Keep the **currently running** release images — they are the rollback target, and the running containers pin them so `docker image prune` will not remove them.

**Step 3 — fetch the source on the server.** Use the full 40-character SHA as the release directory name:

```bash
SHA=$(git rev-parse main)
ssh -i ~/Documents/secretkey/serverdeploy.pem ubuntu@49.234.25.35 "
  R=/opt/secondplanet-enterprise/releases/$SHA
  mkdir -p \"\$R\" && cd \"\$R\"
  git init -q
  git remote add origin git@github.com:frankfika/OpenGravity.git 2>/dev/null
  git fetch --depth 1 origin main
  git checkout -q FETCH_HEAD
  git rev-parse HEAD"
```

**Step 4 — back up, then validate.** Back up the running release before touching anything:

```bash
DEPLOY=/opt/secondplanet-enterprise; ENV=$DEPLOY/shared/.env.production
current=$(readlink -f $DEPLOY/current)
RELEASE_SHA=$(basename "$current") "$current/deploy/backup-production.sh" "$ENV" "$DEPLOY/shared/backups" </dev/null
node $DEPLOY/releases/$SHA/deploy/validate-production-env.mjs $ENV
```

**Step 5 — build the images on the host.** The China-region build uses domestic mirrors and takes 10–20 minutes with a warm cache:

```bash
ARGS="--build-arg BUILDKIT_SYNTAX=docker.m.daocloud.io/docker/dockerfile:1.7 \
  --build-arg NODE_IMAGE=docker.m.daocloud.io/library/node:22.18.0-bookworm-slim \
  --build-arg NGINX_IMAGE=docker.m.daocloud.io/library/nginx:1.28.0-alpine \
  --build-arg DEBIAN_MIRROR=mirrors.tencentyun.com \
  --build-arg NPM_CONFIG_REGISTRY=https://registry.npmmirror.com"
DOCKER_BUILDKIT=1 docker build --progress=plain $ARGS --target api -t secondplanet-api:$SHA $RELEASE
DOCKER_BUILDKIT=1 docker build --progress=plain $ARGS --target web -t secondplanet-web:$SHA $RELEASE
```

`NPM_CONFIG_REGISTRY` does **not** affect pnpm inside the image — pnpm still resolves through `registry.npmjs.org`. Individual packages taking 17–23 s and occasional `error 23` retries are normal, not a network fault.

**Step 6 — switch traffic and check health.** The one-shot `migration` service runs `prisma migrate deploy`; the API and `ai-worker` only start after it exits cleanly:

```bash
API_IMAGE=secondplanet-api:$SHA WEB_IMAGE=secondplanet-web:$SHA \
  docker compose --env-file $ENV -f $RELEASE/docker-compose.production.yml \
  up -d --no-build --wait --wait-timeout 240
curl --fail http://127.0.0.1:8088/healthz
curl --fail http://127.0.0.1:8088/api/v1/health/ready
```

**Step 7 — finalize the release.** Write the image manifest and move the `current` symlink only after the health checks pass:

```bash
printf 'API_IMAGE=secondplanet-api:%s\nWEB_IMAGE=secondplanet-web:%s\n' "$SHA" "$SHA" > $RELEASE/.release-images
ln -sfn $RELEASE $DEPLOY/current
docker image prune -f
```

**Step 8 — verify the migrations actually landed.** A green compose start does **not** prove the schema changed: `prisma migrate deploy` exiting 0 only means the command did not error. Check the ledger and the columns:

```bash
ENV=$DEPLOY/shared/.env.production
DBU=$(grep -oP 'DATABASE_URL=mysql://\K[^:]+' $ENV)
DBP=$(grep -oP 'DATABASE_URL=mysql://[^:]+\:\K[^@]+' $ENV)
DBN=$(grep -oP 'DATABASE_URL=mysql://[^/]+/\K[^?]+' $ENV)
docker exec ai-academy-mysql-1 mysql --default-character-set=utf8mb4 -u"$DBU" -p"$DBP" "$DBN" \
  -e "SELECT migration_name, finished_at IS NOT NULL AS applied, rolled_back_at IS NOT NULL AS rolled
      FROM _prisma_migrations ORDER BY started_at DESC LIMIT 8;"
```

Always pass `--default-character-set=utf8mb4`; without it, Chinese text written to the database becomes mojibake.

**Rollback.** `current/.release-images` holds the previous image tags. If the health check fails, redeploy the previous release images through the previous release's compose file, then confirm the site is serving again. Database migrations only run forward — before rolling back an image, check that the newer migration is compatible with the older code.

```bash
current=$(readlink -f $DEPLOY/current)
old_api=$(sed -n 's/^API_IMAGE=//p' "$current/.release-images")
old_web=$(sed -n 's/^WEB_IMAGE=//p' "$current/.release-images")
API_IMAGE=$old_api WEB_IMAGE=$old_web \
  docker compose --env-file $ENV -f "$current/docker-compose.production.yml" \
  up -d --no-build --wait --wait-timeout 240
```

**Operational notes.**

- The production `sshd` accepts **RSA** client keys only; ed25519 keys are silently rejected during pre-auth (no `Failed publickey` in `auth.log`).
- `docker image prune -a` can drop the previous release's image. `current/.release-images` only records the running release — capture the older tags before pruning if you want a second rollback step.
- Images pinned by digest in `.env.production` (`repo:tag@sha256:...`) still resolve after a prune; `docker images` shows them as `<none>` tags, which is a listing artifact, not a broken reference. Verify with `docker image inspect "<full digest reference>"`.
- Server-to-GitHub SSH throughput is slow (tens of MB per minute). For large releases, uploading an archive is faster than letting the server clone.
- A backup directory containing an `.incomplete` marker did not finish and must not be used for recovery.

### Test environment & demo accounts

The live site doubles as the test environment. Test accounts below are bound in the production database and verified working on 2026-11-29. Swagger UI is available in local development only (`/api/docs`) and is intentionally not exposed in production.

**Full QA guide (step-by-step, with curl smoke scripts and the hackathon registration checklist): [docs/QA_TEST_GUIDE.md](./docs/QA_TEST_GUIDE.md).**

| Link | Purpose |
|------|---------|
| `https://www.secondplanet.cc` | Site home |
| `https://www.secondplanet.cc/hackathons` | Hackathon list (key launch feature) |
| `https://www.secondplanet.cc/admin` | Admin console root (requires an admin account) |
| `https://www.secondplanet.cc/api/v1/health/ready` | Readiness probe, expected `{"status":"ok"}` |
| `https://www.secondplanet.cc/healthz` | Liveness probe, expected `ok` |

Admin console pages (all require an admin login; verified reachable on 2026-11-30):

| Link | Page |
|------|------|
| `https://www.secondplanet.cc/admin/dashboard` | 数据看板 — KPI overview |
| `https://www.secondplanet.cc/admin/courses` | 课程管理 — course management |
| `https://www.secondplanet.cc/admin/instructors` | 讲师管理 — instructor management |
| `https://www.secondplanet.cc/admin/degrees` | 学习路径 — degree / learning path management |
| `https://www.secondplanet.cc/admin/users` | 用户管理 — user management |
| `https://www.secondplanet.cc/admin/hackathons` | 黑客松管理 — hackathon management |
| `https://www.secondplanet.cc/admin/hackathons/:id` | Hackathon editor (open one from the list) |
| `https://www.secondplanet.cc/admin/hackathons/:id/people` | Hackathon people — registrations, invitations, submissions |
| `https://www.secondplanet.cc/admin/enterprise` | 企业咨询 — enterprise inquiries |
| `https://www.secondplanet.cc/admin/badges` | 徽章管理 — badge management |
| `https://www.secondplanet.cc/admin/reviews` | 评价管理 — review moderation |
| `https://www.secondplanet.cc/admin/audit` | 审计日志 — audit log |
| `https://www.secondplanet.cc/admin/ai` | AI 配置 — AI provider configuration |
| `https://www.secondplanet.cc/admin/settings` | 系统设置 — system settings |

`/admin/cms` redirects to `/admin/settings`, and `/admin/audit-logs` redirects to `/admin/audit`.

Two production hackathons are handy for testing the admin console (IDs verified on 2026-11-30):

| Link | Hackathon |
|------|-----------|
| `https://www.secondplanet.cc/admin/hackathons/a27f1569-7e51-47d9-bf2e-614cf8cf9e98` | 测试黑客松 (active) |
| `https://www.secondplanet.cc/admin/hackathons/f25d370d-f2d9-4971-9049-ca4c25521dee` | 测试专用黑客松（QA 验收场）(active) |
| `https://www.secondplanet.cc/admin/hackathons/a27f1569-7e51-47d9-bf2e-614cf8cf9e98/people` | People view for 测试黑客松 |
| `https://www.secondplanet.cc/admin/hackathons/f25d370d-f2d9-4971-9049-ca4c25521dee/people` | People view for 测试专用黑客松 |

Demo accounts (live in production; all verified login on 2026-11-30):

| Account | Password | Role | Notes |
|---------|----------|------|-------|
| `test-admin@secondplanet.cc` | `admin123` | Admin | Primary admin account |
| `test-admin2@secondplanet.cc` | `Sp@Test2026!` | Admin | Second admin — for permission-scope tests |
| `test-instructor@secondplanet.cc` | `Sp@Test2026!` | Instructor | Instructor console / course authoring |
| `test-student@secondplanet.cc` | `123456` | Student | Standard student path |
| `test-newcomer@secondplanet.cc` | `Sp@Test2026!` | Student | Zero points, level 1 — empty-state tests |
| `test-veteran@secondplanet.cc` | `Sp@Test2026!` | Student | 2000 points, level 5 — progress / badge tests |
| `test-participant@secondplanet.cc` | `Sp@Test2026!` | Student | 150 points, level 2, hackathon participant flag |

Passwords for accounts created through the admin API must be at least 12 characters and contain uppercase, lowercase, digits, and a symbol. Accounts created this way do **not** require a password reset on first login.

## Release policy

- Versions follow `vMAJOR.MINOR.PATCH`.
- The root package, API, web app, shared types, and displayed footer version must stay aligned.
- Release notes and commit messages are written in English first.
- A release requires green TypeScript checks, unit tests, browser E2E, production builds, `bash scripts/scan.sh`, and the real dependency flow when the required local services are available.
- The Go API is frozen as a reference implementation; it cannot be promoted by version number alone, and no new feature work starts there.
- Pull requests carrying the `automerge` label are merged by `.github/workflows/auto-merge.yml` once every workflow on that commit is green.

See [CHANGELOG.md](./CHANGELOG.md) for release history.

## Documentation

| Document | Audience |
| --- | --- |
| [Chinese README](./README.zh-CN.md) | Chinese-language setup and product guide |
| [Product Manual (产品说明书)](./docs/PRODUCT_MANUAL.md) | current product manual (positioning, roles, 10 domains, journeys, safeguards, boundaries) |
| [Product strategy](./docs/PRODUCT_STRATEGY.md) | repository role, licensing boundary, release model |
| [Contributing](./CONTRIBUTING.md) | branch, test, and merge conventions |
| [Security](./SECURITY.md) | private disclosure process |
| [Feature-domain specifications](./docs/features/README.md) | one specification per product domain (10 domains) |
| [User journey documents](./docs/user-journeys/README.md) | end-to-end journeys by role, with the real break points (10 journeys) |
| [Product Feature Catalog](./docs/FEATURES.md) | complete per-domain feature list (name / audience / purpose / capabilities / rules / entry points) |
| [产品功能书（中文）](./docs/FEATURES.zh-CN.md) | the same catalog in Chinese |
| [Changelog](./CHANGELOG.md) | release history and verification notes |
| [v1.7.0 release notes](./docs/releases/v1.7.0.md) | personal AI course release highlights and activation notes |
| [User manual](./docs/USER_MANUAL.md) | learners and product demonstrations |
| [Administrator manual](./docs/ADMIN_MANUAL.md) | administrators and operators |
| [AI personal-course development plan](./docs/AI_SELF_COURSE_DEVELOPMENT_PLAN.md) | product, architecture, APIs, and rollout gates |
| [AI personal-course frontend specification](./docs/AI_SELF_COURSE_FRONTEND_SPEC.md) | routes, components, states, and accessibility |
| [AI personal-course test strategy](./docs/AI_SELF_COURSE_TEST_STRATEGY.md) | fixtures, fault matrix, CI, and release evidence |
| [AI Go-Live Runbook](./deploy/AI_GO_LIVE.md) | production activation gates, preflight dry-run, and kill switches |
| [v1.10 Test Guide](./docs/TEST-GUIDE-v1.10.zh-CN.md) | QA test scope and verification checklist |
| [Glossary](./docs/GLOSSARY.md) | shared product and technical terminology |
| [Go migration assessment](./docs/go-migration-assessment-2026-08-10.md) | migration risks and current readiness |
| [Go migration plan](./docs/go-migration-execution-plan.md) | implementation and cutover gates |
| [Roadmap](./docs/ROADMAP-1.6.md) | planned work and migration gates |
| [Deployment runbook](./deploy/README.md) | container orchestration, Nginx, TLS, backup, rollback |

## Contributing

```bash
git checkout -b feature/short-description
pnpm check
pnpm e2e
```

Keep changes scoped, add regression coverage for behavior changes, and never replace unavailable integrations with fabricated success responses or placeholder data. See [CONTRIBUTING.md](./CONTRIBUTING.md) for branch and merge conventions.

## License

This repository is proprietary and closed source. All rights are reserved. See [LICENSE](./LICENSE) and [TRADEMARKS.md](./TRADEMARKS.md).
