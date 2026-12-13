# OpenGravity — Product Feature Catalog

> **Version**: v1.12.0 · 2026-11-29
> **Positioning**: AI-native learning & knowledge exploration platform — platform courses / AI self-created courses / degrees / hackathons / practice projects / certificates / AI tutor, end-to-end shippable.
> **What this is**: A systematic, per-domain catalog of capabilities. Each feature is described as `name · audience · purpose · capabilities · business rules · entry points`, for product, engineering, QA, sales and customers.
> **English**: [FEATURES.md](./FEATURES.md) ｜ 中文版: [FEATURES.zh-CN.md](./FEATURES.zh-CN.md)
> **Per-domain specs**: [docs/features/README.md](./features/README.md) (10 domains) ｜ **User journeys**: [docs/user-journeys/README.md](./user-journeys/README.md) (10 journeys)

---

## 0. Role Overview

| Role | Permission stance | Primary scenarios |
| --- | --- | --- |
| **Visitor** | not logged in, read-only | browse courses / degrees / hackathons / instructors, search, public certificate verification |
| **Student** | authenticated user | enroll / order / learn / notes / reviews / points / certificates / notifications |
| **Instructor** | student + public instructor wall | appear as an instructor (auto-back-filled + admin-editable) |
| **Admin** | everything + backend | dashboard / content governance / users / audit / CMS / AI config |

---

## 1. Identity & Accounts

> Spec: [`docs/features/identity-and-sso.md`](./features/identity-and-sso.md) · Journey: [`docs/user-journeys/student-account-and-preferences.md`](./user-journeys/student-account-and-preferences.md)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Email sign-up** | visitor→student | email + password + nickname | password 12–128 chars, must include uppercase + lowercase + digit + symbol | `/auth/register` · `POST /api/v1/auth/register` |
| **Email login** | student | email + password | Access Token 15 min / Refresh Token 7 days (httpOnly cookie) | `/auth/login` · `POST /api/v1/auth/login` |
| **OAuth login** | student | Google / GitHub third-party | driven by `AUTH_PROVIDERS`; email + OAuth combinable (SAML ships but is off by default, see the row below) | `/auth/oauth/callback` · `/api/v1/auth/:providerId/{start,callback}` |
| **SAML SSO** | student (enterprise) | connect to an IdP | **shipped, disabled by default**: needs all four `AUTH_SSO_SAML_*` values (entry point / issuer / cert / callback URL) or the provider is not loaded at all; once configured, `GET /auth/sso.saml/start` returns the IdP authorize URL and the IdP posts the assertion to `POST /api/v1/auth/sso/saml/acs` | `/auth/sso/saml/complete` · `/api/v1/auth/sso/saml/{acs,complete}` |
| **Auto token refresh** | student | front-end auto-refreshes Access via Refresh | refresh rotation, replay-safe | front-end interceptor auto |
| **Logout** | student | clear in-memory token + destroy refresh session | multi-device invalidation handled | `/api/v1/auth/logout` |
| **Forgot / reset password** | student | emailed reset link | link valid 30 min | `/auth/forgot` · `/auth/reset` |
| **Password & bindings** | student | link/unlink OAuth providers, bind or change local password (12–128 chars, upper+lower+digit+symbol) | must keep at least one login method | `/dashboard/settings/bindings` |
| **Soft-delete & recovery** | student / admin | users soft-deleted (`deletedAt`), not physically removed | deleting revokes sessions; admin can restore | `/api/v1/users/:id` · `/admin/users` |
| **Role management** | admin | change `student` / `instructor` / `admin` roles | backend-enforced permissions (`RolesGuard`) | `/admin/users` |

---

## 2. Public Browsing & Home

> Spec: [`docs/features/white-label-cms.md`](./features/white-label-cms.md) · Journeys: [`docs/user-journeys/visitor-browsing.md`](./user-journeys/visitor-browsing.md) · [`docs/user-journeys/instructor-publishing.md`](./user-journeys/instructor-publishing.md)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Home 8 sections** | visitor | Hero+metrics / popular courses / degrees / hackathon countdown / AI CTA / instructor wall / Footer / FAB | wall ordered by `orderIndex`; API errors never silently degrade — show error state + retry; fixed light mode (`themeStore.ts`) | `/` |
| **Course listing** | visitor | left multi-condition filter + right sorting | 4 sorts (newest/recent/rating/popular) and filters synced to URL, shareable | `/courses` |
| **Course detail** | visitor | cover / learning points / price card / outline / preview / reviews / similar courses | free/paid/charity pricing states; paid CTA routes to `/enterprise` | `/courses/:id` |
| **Instructor wall** | visitor | public instructor directory & profile pages | published instructors only; expertise chips; instructor role has no dedicated self-serve dashboard yet | `/instructors` · `/instructors/:slug` |
| **Global search (⌘K)** | visitor | command-palette popover, grouped by type (courses/degrees/hackathons/instructors) | 200ms debounce; keyboard nav ↑↓/Enter/⌘Enter/Esc | top search icon · `/search` |

---

## 3. Course Learning Core

> Spec: [`docs/features/learning-workspace.md`](./features/learning-workspace.md) · Journey: [`docs/user-journeys/student-learning-and-certificate.md`](./user-journeys/student-learning-and-certificate.md)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Course content hierarchy** | all | `Course → Chapter(module) → Lesson → Resource` | fixed hierarchy; NanoDegree counts courses+lessons | `/api/v1/courses` |
| **Enrollment** | student | free/charity enroll directly; paid via enterprise inquiry or dev mock order | `EnrollmentGrant` ledger supports `order` / `degree` / `direct` grants concurrently | `/api/v1/enrollments` |
| **3-column learning center** | student | left outline / center video+notes+subtitles+resources / right AI tutor | 3 responsive breakpoints | `/dashboard/learning/:courseId/lessons/:lessonId` |
| **Lesson completion** | student | "Complete section" marks lesson completed | 100% visible lesson completion triggers course certificate (and checks degree completion) | `POST /api/v1/progress/lessons/:lessonId/complete` |
| **Cross-device progress sync** | student | progress persisted server-side, consistent across devices | — | `/api/v1/progress` |
| **AI tutor (RAG)** | student | course-aware LLM Q&A with citations (citation = title + link, **no video timestamp**) | AI answers carry citations (`TYPE:ID:TITLE:URL`); without config returns "service unavailable" | learning-center right rail / bottom FAB |

---

## 4. Assessments & Certificates

> Specs: [`docs/features/learning-workspace.md`](./features/learning-workspace.md) · [`docs/features/degrees-and-access.md`](./features/degrees-and-access.md) · Journey: [`docs/user-journeys/student-learning-and-certificate.md`](./user-journeys/student-learning-and-certificate.md)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Lesson assessments** | student | lesson-level assessment; tied to progress | results drive scores / completion conditions | learning center |
| **Certificate issuance** | student | course / degree / hackathon certificates | issued ONLY on: 100% visible course lesson completion, all courses in active degree completed, or hackathon submission judged `winner` (never on payment); idempotent by `(userId, type, refId)` | `/dashboard/certificates` |
| **Public certificate verification** | visitor | anyone verifies a certificate by serial number | holder name masked; revoked certs remain auditable and occupy `(userId, type, refId)` | `/verify/:serial` |
| **Certificate download** | student | download image / copy verification link | list page downloads **.svg**; detail page goes through the browser print dialog → "Save as PDF" (no direct PDF file is produced) | `/dashboard/certificates` · `/dashboard/certificates/:id` |

---

## 5. Notes & Reviews

> Spec: [`docs/features/learning-workspace.md`](./features/learning-workspace.md) · Journey: [`docs/user-journeys/student-learning-and-certificate.md`](./user-journeys/student-learning-and-certificate.md)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Lesson notes** | student | lesson-level markdown notes | owner-editable; optional `positionSec` (video timestamp) anchor | `/api/v1/notes` |
| **Course ratings & reviews** | student | rate + written review | dedup (one review per course per student); helpful vote dedup | `/api/v1/reviews` · `/admin/reviews` |

---

## 6. Orders & Payments

> Spec: [`docs/features/payments-and-orders.md`](./features/payments-and-orders.md) · Journey: [`docs/user-journeys/student-enrollment-and-payment.md`](./user-journeys/student-enrollment-and-payment.md)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Create order** | student | orders for courses / degrees (`free`/`charity` auto-enroll; `paid` creates `pending`) | order state machine `pending → paid → (refunded)` / `expired`; `pendingKey` deduplicates concurrent pending orders | `/dashboard/orders` |
| **Payment (dev mock)** | student | mock payment in dev (`NODE_ENV !== production && ENABLE_MOCK_PAYMENTS=true`); production returns `503` | **no real gateway is integrated**: production purchases route to enterprise inquiries ("联系顾问购买" → `/enterprise`); concurrent pay via `updateMany + status guard`; payment unlocks enrollment only (never issues certificates) | `POST /api/v1/orders/:id/pay` |
| **Cancel order** | student | cancel pending order | sets status `expired` and releases `pendingKey` | `/dashboard/orders` |
| **Refund (dev mock)** | student | returns `refundAmount` (dev only; production returns `503`) | `course`: 0 completed → 100% / `<7d` & `<20%` → 95% (5% fee) / else rejected; `degree`: 0 started lessons across linked courses → 100% / else rejected; revokes only that order's `EnrollmentGrant` | `POST /api/v1/orders/:id/refund` |
| **Order audit trail** | admin | `order.create` / `order.pay` / `order.cancel` / `order.refund` audit ledger | — | `/admin/audit` |

---

## 7. Degree Paths (NanoDegree)

> Spec: [`docs/features/degrees-and-access.md`](./features/degrees-and-access.md) · Journey: [`docs/user-journeys/student-enrollment-and-payment.md`](./user-journeys/student-enrollment-and-payment.md)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Degree management** | admin / visitor | 4-8 course systematic path, independent SKUs | only completing every lesson of every linked course under an active degree enrollment issues a degree certificate | `/degrees` · `/api/v1/degrees` |
| **Degree-course links** | admin | link courses, auto-count courses / lessons / hours | buying a single course does not grant the degree | `/admin/degrees` |
| **Degree progress** | student | staged learning path + progress tracking | — | `/degrees/:id` |

---

## 8. Hackathons

> Spec: [`docs/features/hackathon-lifecycle.md`](./features/hackathon-lifecycle.md) · Journeys: [`docs/user-journeys/hackathon-participant.md`](./user-journeys/hackathon-participant.md) · [`docs/user-journeys/admin-hackathon-operations.md`](./user-journeys/admin-hackathon-operations.md)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Event browsing** | visitor | 2 tabs: open (`upcoming` + `active`) / past (`judging` + `finished`, folded to finished) | state machine `upcoming→active→judging→finished` / `cancelled` | `/hackathons` |
| **Registration and WeChat invitations** | student / admin | Custom on-site form, shareable WeChat text and optional referral code | Registration is effective on submission. First successful registration determines attribution | `/hackathons/:id` · `/admin/hackathons/:id/people` |
| **Project submission** | student | Save a draft or submit organizer-configured demo, repository, video and cloud share links | Required materials are checked on formal submission. Editing locks during judging | `/hackathons/:id` |
| **Judging & results** | admin | Review submitted work under **Event Management → Submissions**. A winner receives a hackathon certificate in **My Certificates** | Public rankings and prize claims are unavailable | `/admin/hackathons/:id/people?tab=submissions` |
| **Announcements / sponsors** | admin | committee announcements & sponsor tiers | — | `/api/v1/hackathons` · `/admin/hackathons` |

---

## 9. Practice Projects

> Spec: [`docs/features/learning-workspace.md`](./features/learning-workspace.md) · Journey: [`docs/user-journeys/student-learning-and-certificate.md`](./user-journeys/student-learning-and-certificate.md)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Practice project CRUD** | admin | configure practice projects | — | `/admin/courses` (practices tab) |
| **Student completion & scoring** | student | start + complete practice projects, scored results | tied to course completion / placement | `/api/v1/practices` |

---

## 10. Points & Badges

> Spec: [`docs/features/learning-workspace.md`](./features/learning-workspace.md) · Journey: [`docs/user-journeys/student-learning-and-certificate.md`](./user-journeys/student-learning-and-certificate.md)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Points system** | student | earn points for lessons/courses/degrees/hackathon wins & invites (own ledger, currently read-only) | own points via `GET /api/v1/points/me` | `/api/v1/points` |
| **Badges** | student / admin | course/degree/hackathon/achievement badges; admin CRUD; **points leaderboard** (with user ranks) | unlock via nested rules DSL (`and` / `or` / `not`); leaderboard aggregated by badges service | `/admin/badges` · `/api/v1/badges` |

---

## 11. Notifications

> Spec: [`docs/features/identity-and-sso.md`](./features/identity-and-sso.md) · Journey: [`docs/user-journeys/student-account-and-preferences.md`](./user-journeys/student-account-and-preferences.md)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **In-app notifications** | student | system / interaction notifications, unread count | 4-category enum; 30s polling for unread badge; links constrained to real dashboard routes | `/dashboard/notifications` |
| **Notification management** | student | mark read / delete | single / all | `/api/v1/notifications` |

---

## 12. Search

> Spec: [`docs/features/white-label-cms.md`](./features/white-label-cms.md) · Journey: [`docs/user-journeys/visitor-browsing.md`](./user-journeys/visitor-browsing.md)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Command-palette search** | visitor | ⌘K popover cross-type search, keyboard nav | 200ms debounce; grouped results | top search icon |
| **Search results page** | visitor | full search page (pagination / all results / filtering) | URL `?q=` shareable | `/search?q=` |

---

## 13. AI Assistant & RAG (WebAssistant)

> Specs: [`docs/features/learning-workspace.md`](./features/learning-workspace.md) · [`docs/features/ai-operations.md`](./features/ai-operations.md)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **AI sessions** | student | WebAssistant sessions and messages | stored per session | `/api/v1/chat/sessions` |
| **RAG retrieval** | student | course-aware Q&A with citations (citation = title + link, **no video timestamp**) | Prisma `contains` fallback retrieval; without a Verified+Active provider returns "service unavailable" | learning-center right rail / FAB |

---

## 14. AI Content Generation (course/degree drafts)

> Spec: [`docs/features/ai-operations.md`](./features/ai-operations.md) · Journey: [`docs/user-journeys/student-account-and-preferences.md`](./user-journeys/student-account-and-preferences.md)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Draft generation** | student/admin | generate course/degree drafts from outlines | driven by admin-configured provider | `/api/v1/ai/*` |
| **Admin AI provider config** | admin | configure OpenAI-compatible / Anthropic / Gemini / Ollama providers | enabled after save + Verify; Key encrypted | `/admin/ai` |
| **Bring-Your-Own-Key** | student | override platform provider with own key | key stored encrypted | `/dashboard/settings/ai` |

---

## 15. AI Self-Created Courses (v1.7.0 focus)

> Specs: [`docs/features/ai-course-generation.md`](./features/ai-course-generation.md) · [`docs/features/ai-operations.md`](./features/ai-operations.md) · Journey: [`docs/user-journeys/student-ai-self-course.md`](./user-journeys/student-ai-self-course.md)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Create from any question** | student | input question/keyword/topic/book + level/time/language/math-code pref/depth | async job (`202`); gated by `AI_PERSONAL_COURSES_ENABLED` + DB switch | `/ai-courses/new` |
| **Blueprint review** | student | preview AI-generated chapters/lessons/concepts/durations | edit titles, reorder, hide lessons before confirming | `/ai-courses/:projectId/plan` |
| **Structured handouts** | student | stable deep links, reading-position restore, on-demand next lesson, safe regeneration | regeneration keeps prior versions | `/ai-courses/:projectId/learn/:lessonId` |
| **Three explain actions** | student | simpler / deeper / another example | generates a variant of the current content version, persisted | within handout |
| **Understanding quiz** | student | fixed 3 questions with per-question feedback + misconceptions + mastery evidence + single next-step | **answer key never sent to the client** | within handout |
| **Course-level AI tutor** | student | per-project sessions, auto-aware of the current lesson | continues context across lessons | `/ai-courses/:projectId/learn` |
| **Strict private isolation** | student | accessible only to creator + admin | excluded from search/recommendation/sitemap/degrees/public certs/points/badges | — |
| **Cost & reliability safeguards** | system | DB Outbox + dedicated Worker + idempotent retries + provider checkpoint + concurrency semaphore + budget reserve/settle + BYOK + admin kill switch | failures return stable error codes (`CONTENT_RESTRICTED` / `AI_BUDGET_EXCEEDED`) and allow retry | `/admin/ai` (Metrics / DLQ / Alerts tabs) · `/api/v1/admin/ai-course-metrics` · `/api/v1/admin/ai-operations/dlq` |

### 15.1 Production go-live checklist (ops / platform team)

[deploy/AI_GO_LIVE.md](../deploy/AI_GO_LIVE.md) is the full runbook. Two gates, three kill switches:

**Two gates (user-visible only when both are open)**
1. **Code gate** — `AI_PERSONAL_COURSES_ENABLED=true`. Production hard check requires an HTTPS `AI_OPS_ALERT_WEBHOOK` to be set alongside it.
2. **DB gate** — `ai_runtime_controls.personal_courses_disabled = false`. False by default; only flip back if an admin explicitly disabled it.

**Three kill switches (smallest blast radius first)**
1. Admin UI `/admin/ai` → Runtime Control tab → Kill switch (leaves an audit trail; fastest)
2. SQL `UPDATE ai_runtime_controls SET personal_courses_disabled=1 WHERE id=1` (bypasses audit; seconds)
3. Env rollback `AI_PERSONAL_COURSES_ENABLED=false` + restart (also stops the Worker enqueueing; 30–90 s)

**Dry-run**: run `deploy/ai-preflight.sh` on the production host. All 7 steps must be OK before restart. The script is read-only — it never modifies files, containers, or the database. Idempotent seed SQL: `deploy/ai-runtime-control.sql`.

---

## 16. Enterprise

> Spec: [`docs/features/payments-and-orders.md`](./features/payments-and-orders.md) · Journey: [`docs/user-journeys/enterprise-procurement.md`](./user-journeys/enterprise-procurement.md)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Enterprise training & purchase inquiry** | visitor | contact/company/scale/topic/duration/needs form (also target of paid-course "联系顾问购买" CTA) | persisted + email notification (only with `RESEND_API_KEY`); rate-limited 3/min/IP; no separate enterprise user role | `/enterprise` |
| **Inquiry tickets** | admin | ticket list + status flow (`pending` → `contacted` → `qualified` → `closed` / `archived`) | — | `/admin/enterprise` |

---

## 17. Admin Console

> Spec: [`docs/features/admin-console.md`](./features/admin-console.md) · Journeys: [`docs/user-journeys/admin-content-and-cms.md`](./user-journeys/admin-content-and-cms.md) · [`docs/user-journeys/admin-hackathon-operations.md`](./user-journeys/admin-hackathon-operations.md)

All **12** admin console pages (`AdminLayout.tsx` & `router.tsx`; legacy `/admin/audit-logs` redirects to `/admin/audit`, `/admin/cms` redirects to `/admin/settings`):

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **1. Dashboard** | admin | 4 KPI cards + 4 charts + todos + system status | 60s auto-refresh; backed by `GET /api/v1/admin/stats` | `/admin/dashboard` |
| **2. Course management** | admin | 6 tabs: `info` / `instructors` / `chapters` / `practices` / `pricing` / `publish`; import from URL | publish workflow; physical delete (blocked if enrolled/ordered) | `/admin/courses` |
| **3. Instructor management** | admin | instructor CRUD, expertise management, course-instructor links | public wall shows published instructors only | `/admin/instructors` |
| **4. Degree management** | admin | degree CRUD + linked courses | — | `/admin/degrees` |
| **5. User management** | admin | 7-section Drawer: basic / learning / orders / certs / points / grant (`grant-course` & `grant-degree`) / activity; role / reset-password / soft-delete & restore | soft delete (`deletedAt`) revokes sessions | `/admin/users` |
| **6. Hackathon management** | admin | 7 tabs: `basic` / `registration` / `registrations` / `invitations` / `sponsors` / `judges` / `submissions` | `judges` & `submissions` panels wired; no public results-publication / rankings UI yet | `/admin/hackathons` |
| **7. Enterprise inquiries** | admin | inquiry list, status updates, delete | — | `/admin/enterprise` |
| **8. Badge management** | admin | badge CRUD + nested unlock rules DSL | — | `/admin/badges` |
| **9. Review moderation** | admin | review list + helpful stats + soft delete | — | `/admin/reviews` |
| **10. Audit log** | admin | who did what, when (entity/action/userId filters) | IP & UA masked; all sensitive admin actions recorded | `/admin/audit` · `GET /api/v1/audit-logs` |
| **11. AI configuration & ops** | admin | 5 tabs: Config / Runtime / Metrics / DLQ / Alerts | keys encrypted (last 4 digits shown); Verify required; CAS runtime kill switches | `/admin/ai` |
| **12. Settings (White-label CMS)** | admin | 13-tab CMS console connected to 16 CMS tables | zero hard-coded copy/enums/nav | `/admin/settings` |

---

## 18. CMS White-label

> Spec: [`docs/features/white-label-cms.md`](./features/white-label-cms.md) · Journey: [`docs/user-journeys/admin-content-and-cms.md`](./user-journeys/admin-content-and-cms.md)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Config-driven white-label** | admin | 16 config tables: enum translations / site settings / page settings / industries / testimonials / nav… | **zero hard-coded config in source**; rebrand/recatalog without code changes; explicit DTO-to-Prisma field mapping | `/api/v1/cms` |
| **Config CRUD** | admin | edit copy/enums/nav/brand colors in the 13-tab settings console | — | `/admin/settings` · `/api/v1/admin/cms` |

---

## 19. Common Infrastructure

> Specs: [`docs/features/uploads-and-imports.md`](./features/uploads-and-imports.md) · [`docs/features/ai-operations.md`](./features/ai-operations.md)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Object storage upload** | student | presigned upload to S3/MinIO + private bucket access checks | scope-based quotas and key verification | `/api/v1/uploads` |
| **URL content import** | admin | parse a URL for course content import | allowlisted YouTube/Bilibili oEmbed/API hosts only (SSRF guard) | `/admin/courses` (import) · `/api/v1/url-import` |
| **Learning event reporting** | student | client learning-behavior telemetry (analytics) | event body must not contain handouts/answers/prompts/keys | `/api/v1/learning-events` |
| **Health checks** | ops | liveness + readiness (mysql/redis/minio trio) + worker heartbeat | `health` = alive; `health/ready` probes the three infra pieces; `/health/ai-worker` checks Redis heartbeat | `/api/v1/health` · `/api/v1/health/ready` · `/api/v1/health/ai-worker` |

---

## Appendix A: Role × Feature Matrix

| Domain | Visitor | Student | Instructor | Admin |
| --- | :-: | :-: | :-: | :-: |
| Browse courses/degrees/hackathons | ✅ | ✅ | ✅ | ✅ |
| Register / login / reset password | ✅ | ✅ | ✅ | ✅ |
| Enroll (free) / order / dev-only mock pay & refund (`503` in prod → enterprise inquiry) | | ✅ | ✅ | ✅ |
| Learn / progress / notes / reviews | | ✅ | ✅ | ✅ |
| AI tutor / AI self-created courses | | ✅ | ✅ | ✅ |
| Points / badges / certificates / notifications | | ✅ | ✅ | ✅ |
| Public cert verification `/verify/:serial` | ✅ | ✅ | ✅ | ✅ |
| Enterprise training inquiry form | ✅ | ✅ | ✅ | ✅ |
| Instructor-wall visibility | view | view | ✅(back-filled+editable) | view |
| Backend 12-page console (content/instructors/users/audit/badges/hackathons/AI/CMS) | | | | ✅ |

*(✅ = available; blank = not available. Instructor-wall display/edit rights see §2 / §17.)*

---

## Appendix B: Domain ↔ Data Models (PRISMA 72 models)

| Domain | Core models |
| --- | --- |
| Identity & accounts | `User` / `UserProviderAccount` / `RefreshToken` / `PasswordResetToken` / `UserAiProviderConfig` |
| Course learning | `Course` / `Chapter` / `Lesson` / `Resource` / `Enrollment` / `EnrollmentGrant` / `ProgressRecord` / `Order` |
| Assessments & certificates | `Certificate` (course/degree/hackathon subtype) |
| Interaction | `Note` / `Review` / `ReviewHelpful` |
| Degrees & instructors | `NanoDegree` / `DegreeCourse` / `Instructor` / `InstructorExpertise` / `CourseInstructorLink` |
| Hackathons | `Hackathon` / `HackathonRegistration` / `HackathonInvitation` / `Submission` / `Judge` / `Sponsor` / `Announcement` |
| Practice projects | `PracticeProject` / `PracticeCompletion` |
| Points & badges | `PointTransaction` / `Badge` / `UserBadge` |
| Notifications & enterprise | `Notification` / `EnterpriseInquiry` |
| AI assistant/generation/self-courses | `ChatSession` / `ChatMessage` / `LearningProject` / `AiGenerationJob` / `AiBudgetReservation` / `AiRuntimeControl` / `AiConfig` |
| CMS white-label | 16 config tables (`AppSetting` / `EnumTranslation` / `DateFormatTemplate` / `SiteSetting` / `PageSetting` / `Industry` / `EnterpriseMethod` / `Testimonial` / `QuickPrompt` / `CourseCategory` / `PopularSearch` / `HotKeyword` / `AuthProvider` / `TopNavItem` / `FooterColumn` / `I18nMessage`) |
| Infrastructure | `AuditLog` / `LearningEvent` |

> Full definitions in [prisma/schema.prisma](../prisma/schema.prisma) (72 models / 149 index & unique constraints (`@@index` 127 + `@@unique` 22) / 30 migrations).

---

**Document version**: v1.12.0 · 2026-11-29
**Sources**: [README](../README.md) / [README.zh-CN](../README.zh-CN.md) / [User Manual](USER_MANUAL.md) / [Admin Manual](ADMIN_MANUAL.md)
