# Antigravity Session Handoff — IGCSE Math AI Homework Checker & Notebook Studio

> **Purpose:** Read this file at the start of a new Antigravity session to resume work seamlessly with full context from the previous account.

---

## 1. Repository & Environment
- **Workspace:** `C:\Users\Ahmed\antigravity\IGCSE-Math-AI-Homework-Checker-&-Notebook-Studio`
- **GitHub Repo / Branch:** `ahamdy200/HaithamMathIGCSE` · `main`
- **HEAD Commit:** `e59fb41` (`chore: remove local media cache after S3 upload succeeds`)
- **Production URL:** `https://haitham-math-api-production.up.railway.app`
- **Local Dev Server:** Currently stopped (port `3000`). Start with `node node_modules/tsx/dist/cli.mjs server.ts` (or `npm.cmd start`) when needed.

---

## 2. Production Infrastructure (Railway)
- **Project:** `haitham-math-igcse` (`d5c346d7-d10c-4722-91ef-006bb1ddba91`)
- **Environment:** `production` (`c621e9bc-6fbc-4eac-9d2c-fccf55722c57`)
- **Services & Storage:**
  - **`haitham-math-api`** (`cbf1ef63-018e-4a17-88c7-ca9836584c60`) — Live deployment `8fb2712c-0360-4bb4-b58c-07ab1989a716` (`[SUCCESS]`, `commit e59fb41`).
  - **`Postgres`** (`bb5b5e7e-93d6-43b6-acef-ec8cee7f6313`, `ghcr.io/railwayapp-templates/postgres-ssl:18`) — Live. Stores `portal_app_state` (`JSONB`, key `'primary'`).
  - **`portal-media`** (`9f4f0cb4-3b2d-4fbe-bf8f-bbce458c59a9`, Railway S3-compatible Storage Bucket, region `sjc`) — Stores compressed submission media at `submissions/<id>.json.gz`.
- **Variables Configured on `haitham-math-api` (15 total):**
  `APP_URL`, `DATABASE_URL`, `EDUCATOR_JWT_SECRET`, `EDUCATOR_NOTIFICATION_EMAIL`, `GEMINI_API_KEY`, `NODE_ENV`, `PORTAL_DATA_DIR`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_REPLY_TO`, `S3_ACCESS_KEY_ID`, `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_SECRET_ACCESS_KEY`.
- **Important Deploy Note:** GitHub pushes to `main` did **not** always auto-trigger Railway builds. If a `git push origin main` does not start a Railway deployment within ~30s, trigger it via Railway MCP `connect-service-source` (`repo: "ahamdy200/HaithamMathIGCSE"`, `branch: "main"`, `staged: false`) or from the Railway dashboard.

---

## 3. What Was Built & Verified in the Previous Session

### A. PostgreSQL + S3 Bucket Migration (Removed 500 MB Volume Cap)
1. **`server/db/postgresStore.ts`**
   - `initPostgresStateStore`: creates `portal_app_state` table, hydrates state on boot, and auto-migrates any initial `portal-state.json` snapshot on first run.
   - `serializeJsonForPostgres`: strips `\u0000` NUL bytes and repairs lone UTF-16 surrogates so PostgreSQL `JSONB` never throws `unsupported Unicode escape sequence`.
   - `enqueuePostgresStateSave` & `flushPostgresWrites`: coalesced, serialized async persistence for rapid concurrent writes.
2. **`server/mediaStorage.ts`**
   - Uses `@aws-sdk/client-s3` (`PutObjectCommand`, `GetObjectCommand`, `DeleteObjectCommand`).
   - Writes a temporary local `.json.gz` so immediate same-tick readers (e.g. AI auto-draft queue) never race S3 upload, then **deletes the local file as soon as `PutObjectCommand` succeeds** (fixing the 500 MB `/app/data` volume cap).
   - `loadSubmissionMediaAsync` reads local fallback if present, otherwise fetches from S3 without re-writing permanently to `/app/data/media`.
   - `syncLocalMediaToS3` migrates any leftover local submission media to S3 on startup and removes the local copy after upload.
   - When `DATABASE_URL` / `S3_*` are unset (local dev and `tests/portal.test.ts`), the app automatically falls back to local file-based storage (`PORTAL_DATA_DIR`).
3. **`server.ts`**
   - Wired `initPostgresStateStore` and `syncLocalMediaToS3` into `startServer()`, `enqueuePostgresStateSave` into `savePortalState()`, `await loadSubmissionMediaAsync(...)` into submission media routes, and `postgres: getPostgresStatus()` into `/api/system/storage`.
   - Added bounded AI grading concurrency (`MAX_CONCURRENT_AUTO_DRAFTS = 3`) so simultaneous student homework submissions queue cleanly instead of hitting Gemini rate limits.

### B. Earlier Session Work Already Live
- **Emails & Branding:** Resend Blue Notebook themed educator & parent emails, KaTeX support, `Ahmed.amin22@yahoo.com` as default educator receiving email (with manual override option), and `miidoo10000@gmail.com` for parent test email (automatically updates when student roster changes).
- **Local Rehearsal Seed:** 100 local rehearsal students across 10 classes (10 students per class) were seeded earlier in local `.portal-data` on port `3000`.
- **Verification:** `npm.cmd run lint` (`tsc --noEmit`) and `npm.cmd test` (7/7 tests in `tests/portal.test.ts`) passed at `e59fb41`.

---

## 4. Constraints & Decisions From the User
- **Passwords:** Do **not** modify staff password handling (`TEACHER_PASSWORD`, `ASSISTANT_PASSWORD`, or directory password storage) unless the user explicitly asks — user previously instructed: *"leave the password thing for now"*.
- **Git / Deployments:** Confirm before committing/pushing unless the user asks to push.
- **No Unnecessary Rewrites:** Keep local file-based mode working when `DATABASE_URL` / `S3_*` are not set so `npm.cmd test` stays fast and offline-safe.

---

## 5. Suggested Next Steps to Continue
1. **Live Load / Rehearsal Test (10 students/class):**
   - Run the full end-to-end flow: student uploads homework -> AI recognizes answers & generates draft preview -> Mr. Haitham / Teaching Assistant reviews, adjusts, and submits -> Resend sends the Blue Notebook report email to the parent (`miidoo10000@gmail.com` for testing) and educator (`Ahmed.amin22@yahoo.com`).
   - Monitor Railway logs (`get-logs`) during concurrent submissions to verify `MAX_CONCURRENT_AUTO_DRAFTS = 3`, Postgres coalesced saves, and S3 uploads.
2. **Optional Security Hardening (only when user asks):**
   - Set custom `TEACHER_PASSWORD` and `ASSISTANT_PASSWORD` environment variables in Railway.
