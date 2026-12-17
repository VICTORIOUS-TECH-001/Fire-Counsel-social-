# ExamMark integration (Fire Counsel)

ExamMark uses Fire Counsel's OpenAI-compatible Victorious AI router for provisional, question-level marking. The router is server-to-server only; the API key is never sent to browser code. The current router accepts string `messages[].content` only, so answer-script images are never sent to it.

## Private deployment configuration

Set these values in the Fire Counsel server's private environment (Render: **Dashboard → fire-counsel → Environment**):

- `AI_BASE_URL=https://new-engine.victorioustechaistudio.workers.dev/v1`
- `AI_API_KEY` (or `VICTORIOUS_API_KEY`) — a server-side Victorious router key. Never use a `VITE_` variable or commit the key.
- `AI_DEFAULT_MODEL=auto` (optional `EXAM_MARKING_MODEL` can override it).
- `EXAM_MARKING_ENABLED=false` by default. Set it to `true` only after the production rubric, consent, and examiner workflows have been configured and checked.
- `FIREBASE_PROJECT_ID=fire-counsel` and `FIREBASE_SERVICE_ACCOUNT_JSON` — the existing Fire Counsel Firebase project's service-account JSON, stored as a private server secret. Do not put service-account material in the repository or chat.
- `PYTHON_BIN=python3` and `EXAMMARK_OCR_THREADS=1` for bounded local document extraction.

`/api/health` reports configuration/readiness without returning keys. In production, `examMarking.ready` remains false unless both the router is configured and explicitly enabled and Firebase Admin credentials are structurally valid. This status does not prove that a live router call succeeded.

## Authentication and authorization

- Production requests under `/api/bootstrap` and `/api/exams` require `Authorization: Bearer <Firebase ID token>`. Firebase Admin verifies the signature, project, expiry, revocation state, and Google sign-in provider. The server sets `req.auth.userId` only from the verified token's `uid`; bootstrap returns the signed-in user's own exams and is marked `private, no-store`.
- The client passively restores Fire Counsel's existing Firebase Google session and sends its ID token on bootstrap and ExamMark calls. There is no separate ExamMark sign-in screen or ExamMark account; the verified Firebase UID that owns the exam submission is also the identity used to retrieve its answer/report.
- Production examiner routes under `/api/examiner` require the same verified token plus a trusted Firebase custom claim: `examiner: true`, `admin: true`, or an allowed `roles` entry. Roles never come from request bodies, query parameters, or browser headers. Admin/moderator checks on Admin Studio likewise use verified claims in production. Assign or revoke privileged claims only through a trusted Firebase Admin process; the normal Admin user-update API cannot set roles.
- Missing/invalid credentials fail closed (401); an authenticated user without an examiner/admin claim is denied (403); invalid or unavailable Firebase Admin configuration returns 503.
- The old `x-user-id` mock is restricted to non-production local development. Production bootstrap and ExamMark requests remove mock identity headers and never send role headers; a request cannot use `x-user-id`, `x-role`, or `x-admin-studio` to authenticate or acquire an examiner role.
- The browser Firebase Web SDK settings default to Fire Counsel's existing public Firebase project configuration. Optional `VITE_FIREBASE_*` overrides are public Web SDK config only, never service-account credentials. The server still requires its private `FIREBASE_SERVICE_ACCOUNT_JSON` to verify ID tokens.

## Marking and manual-review safeguards

- AI processing is optional per submission. The client must explicitly submit `allowAiProcessing: true`; without consent, no answer content or page image is sent to the router.
- The server retrieves the exact exam questions, stored question-specific rubric criteria, and exam-linked source IDs. It sends only typed answer text plus those exact materials as string message content.
- Every criterion must be scored. The server checks criterion IDs and maxima, totals, and verbatim answer evidence. A draft is stored as `PROVISIONAL`, never as a final `ExamRecord.result` until an authorized examiner approves it.
- Uploaded answer scripts are retained with bounded extraction, but the current router is text-only. Jobs with uploaded scripts go to manual review; the worker never sends page images to the router. OCR/handwriting uncertainty also remains a human-review concern.
- Examiner-only endpoints are available under `/api/examiner/reviews`: list and retrieve open cases, fetch retained originals, visually verify each script page, enter or confirm a transcription (including manual transcription when OCR is blank/uncertain), map each page to a stored question ID, approve a validated provisional result, or submit a question/criterion-level manual result. Finalization rechecks the stored rubric/source fingerprint, exact question order, marks, and verbatim evidence; it derives the total, percentage, and band server-side. Uploaded scripts must have a current examiner verification and page-to-question mapping before a final result can be published.
- An uploaded marking scheme is retained but is not automatically treated as an approved rubric. There is no criterion-mapping UI in this checkout; final results stay blocked unless complete, question-specific criteria already exist in trusted stored exam data.
- If the router is disabled/unavailable, consent is absent, exact source/rubric data is missing, or validation fails, the submission remains saved and is routed to manual review. No final score is published from an invalid draft.

## Persistence and validation

- Production requires the existing Render `DATABASE_URL` and persists the canonical Fire Counsel `AppDatabase` as JSONB in `fire_counsel.app_state` in the existing Neon database. The application state, including exams, marking jobs/reports, users, and document metadata, is committed to PostgreSQL; the server does not use the JSON file as its production source of truth.
- On the first Neon startup only, if `fire_counsel.app_state` is empty, the server imports the existing mounted `.data/fire-counsel-db.json` snapshot when present, otherwise it seeds the database. Once the Neon row exists, later startups read Neon and ignore the legacy JSON snapshot. The migration is additive and does not create another database or alter the existing `public` schema.
- Original uploaded documents continue to be retained on the existing Render persistent disk under `.data/exam-documents`; PostgreSQL stores their metadata and file paths. Keep the Render disk mounted at `/opt/render/project/src/.data` unless a deliberate storage migration is planned.
- Local development without `DATABASE_URL` continues to use the ignored `.data` JSON file. Production startup fails closed if `DATABASE_URL` is absent or invalid. The Render blueprint declares the existing secret as `sync: false`, so its dashboard value is consumed at runtime without being stored in the repository, logs, or chat.
- `/api/health` reports the configured persistence provider and checks Neon connectivity without returning the connection string. A healthy startup/migration path is not a substitute for a deployment smoke test against the private database.

Run local checks with:

- `npm run lint`
- `npm run build`
- `npm run test:exammark` (Python extraction/render tests, mocked router contract tests, Firebase verifier/role tests, and API integration tests)

Tests use a mocked router response and injected Firebase verifier; no live router request, real Firebase token, or deployment credential was used in this workspace. Do not describe the integration as live-verified until a permissioned, non-sensitive smoke test has been completed in the deployment environment.
