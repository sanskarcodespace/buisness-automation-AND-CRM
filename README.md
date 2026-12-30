# Relay

Next.js App Router on Node.js 24. The homepage is statically rendered. Accounts, onboarding and dashboard access require a Node server. The standalone Library preview uses sample data and disables authentication.

## Configuration

Keep values in an ignored .env file or server secret store. See .env.example.

- APP_ORIGIN is the exact browser origin. Development defaults to http://127.0.0.1:3030. Production requires HTTPS.
- DATABASE_URL is a PostgreSQL connection string. Apply versioned Prisma migrations with `npm run db:migrate` before using a server database. Production requires this setting. Without it, development initializes single-process PGlite in .relay/dev using each pending migration in version order. Keep this private directory out of source control.
- AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET identify a Google web OAuth client. Register APP_ORIGIN followed by /api/auth/callback/google. AUTH_SECRET must be a strong random server secret of at least 32 characters. These three settings enable Auth.js Google sign-in. Existing password accounts are never linked automatically.
- RESEND_API_KEY and MAIL_FROM (verified sender) enable verification and recovery mail. Missing settings disable registration and email requests. Delivery failures can be retried using resend verification or forgot password.
- TRUST_PROXY defaults to 0. Only enable with 1 when a trusted ingress overwrites X-Real-IP and direct access is blocked. Otherwise clients share the network throttle. Account limits are independent.

## Verification

`npm ci` generates Prisma Client. `npm run verify` checks TypeScript, lint, the production build, isolated backend and production handler tests, then starts or reuses port 3030 for six-width Chrome regression tests. The browser suite saves images under screenshots/. Check screenshots and animation manually before reporting a visual pass.

`npm run test:backend` compiles the test modules and exercises an ephemeral PostgreSQL database. After this and a build, `npm run test:runtime` uses a fresh isolated database with the production Next.js request handler over in-process HTTP. Neither test sends mail or contacts Google. Live browser authentication requires a reachable server and configured provider credentials.


## Dashboard

The authenticated dashboard reads the selected membership on the server. The board action under /api/identity requires a completed session, a matching origin and an authorised organisation. Owners, admins and managers can assign and delete tasks. Agents can create and modify their own tasks. Viewers can read tasks. Each member can update their own appearance and notification preferences.

Due dates are calendar days in the business time zone. Due-today and next-day reminders are evaluated on dashboard reads and updates. Real messaging and CRM ingestion are pending. Sample records exist only in browser memory during demo mode. Search recents and Astra history are session-local. No AI service is called.

The backend tests also exercise a temporary legacy database upgrade. The test:analytics script checks date boundaries and aggregates. Run test:runtime after test:backend and a production build.

## Phase 4 CRM

The third migration adds the CRM schema, reporting view and seven default stages for both existing and new organisations. PGlite applies pending migrations when opened. For PostgreSQL, apply migrations with `npx prisma migrate deploy` before running this release. Back up existing databases first.

- Contacts own one lead each. Archived and merged records leave active reporting. A merge retains the selected primary profile and consolidates related history. Review both profiles before confirming.
- Dashboard dates select contacts by creation time in the business time zone. Metrics reflect their current state. Qualification counts each contact once if its lead or a deal is Qualified, Proposal sent, Negotiation or Won. Conversion counts each contact once if its lead or any deal is Won, divided by the selected contacts. Won revenue sums won deals in INR, while open pipeline value excludes Won and Lost. Multiple deals contribute their individual values without duplicating leads. Representative breakdowns use the contact owner.
- Scoring uses six representative-entered ratings from 0 to 100 and configurable percentage weights totalling 100. Scores below 40 are cold, 40–74 warm and 75–100 hot. The optional property template uses custom fields.
- CRM requests use the authenticated identity handler. Agents work within assigned contacts. Viewers have read-only access. Search, export and local Astra queries apply workspace and role checks. Astra returns up to 20 matching contacts. Demo activity stays separate.
- CSV import accepts a header and up to 100 contacts per batch (150 KB). Review mapping, duplicates and invalid rows before confirming. Exports escape spreadsheet formulas.
- Follow-ups use workspace local time and linked calendar tasks. In-app reminders are evaluated on dashboard reads and refreshes. No background scheduler or external messaging service is required. Refresh the dashboard to see new reminders.
