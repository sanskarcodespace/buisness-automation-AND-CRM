# Relay
Local main branch for sanskarcodespace/buisness-automation-AND-CRM. Read this before each phase. Keep edits targeted and update relevant sections. No pushes, deployments or future phases without explicit instructions.

## Architecture
Next App Router, TypeScript, Tailwind, Lucide and Motion (framer-motion). Local Onest font. Static homepage with a Next.js Node runtime for identity and protected routes. app/data.ts holds brand, sample records, menus and plans (provisional annual discount 20%). app/page.tsx handles navigation and previews, inbox.tsx holds the shared inbox component, demos.tsx loads product simulations, builder.tsx holds workflow and knowledge setup, sales.tsx handles ROI, plans and Astra. Tokens in style.css.

## Phase 1
Marketing homepage implemented. Fictional data and tab-local state only. No telephony, credentials, billing, backend or external messaging. Keep any future provider replaceable. Third-party self-hosted n8n requires access and licensing review.

## Phase 1.1 — autonomous verification
Keep the same checkout. Read this first and update after every phase. Run npm run verify autonomously, install missing dependencies, reuse or start Relay on 127.0.0.1:3030 and keep it running where supported. Inspect the six real Playwright widths (1440,1280,1024,768,390,375), full and viewport screenshots, menus, forms, animations, demos, errors and regressions. Fix and rerun. Never report simulated or blocked checks as successful. No routine commands or ZIP handoffs to user. Keep reports short with explicit implementation/browser/desktop/mobile/build status, preview, screenshots and blockers. No GitHub pushes, public deployment, n8n or new phases without instruction.

Managed Mac shell blocks even standalone Node loopback listen (EPERM), Chrome launch (SIGABRT) and external DNS. Production build, tsc and lint passed. Offline HTML packaged from same page components, compiled CSS and embedded Onest font. Browser visuals and interaction verification remain pending in a local session permitting loopback and Chrome child processes.

### Phase 1.1 connected Chrome
Standalone Relay-Preview-1.1.html in Library (libfile_7612e71f10108191a589beee5ebf60e4) rendered in connected Chrome. Corrected white background, narrow hero typography and workflow autofit. No page or canvas overflow measured at six widths. Checked mobile navigation, builder zoom, CRM pipeline and score (77), ROI (₹147,501 net), yearly pricing and Astra reply. Captured desktop/mobile previews but native file export timed out. TypeScript and lint passed. Next.js runtime and full suite remain unverified. No rebuild per request.


## Phase 2 — identity and onboarding
Auth.js Core handles Google. app/lib/auth.ts handles credentials, scrypt, expiring single-use links and revocable database sessions. app/lib/server.ts guards pages. Prisma schema and migrations target PostgreSQL, with PGlite for development and separate in-memory tests. Configuration is in README.md and .env.example. Server-side workspace queries enforce memberships. Only creation of a fresh organisation grants ownership. Platform authority is separate.

Account pages, six-step wizard with versioned autosave and local assistant preview, and dashboard shell are implemented. Homepage CTAs route to login and signup. No live channel integrations.

Passed TypeScript, ESLint, production build, backend security tests and in-process Next.js handler checks including homepage markers. Connected Chrome tested Relay-Phase-2.html (Library libfile_31d5e8cbb0008191958d21372c9b21dc), six widths, all steps, Hinglish reply and dashboard controls. Preview uses sample data. Desktop/mobile captures inspected in-session only. Pending live browser regression due to loopback restriction, standard PostgreSQL connection, Resend and Google credentials. No Phase 3 work.

## Phase 2.1 — source handover
Default greetings follow English, Hindi or Hinglish. Onboarding drafts retain manual greetings via customWelcome. TypeScript and focused greeting checks passed. Source archive excludes dependencies, local data, generated files and secrets.

## Phase 2.2 — security and stability
Updated Auth.js Core 0.41.3, Next and eslint-config-next 16.5.3, Sharp 0.35.6 and Zod 4.6.7. Removed redundant tarball pins and regenerated the lock without installed modules. npm audit reported zero vulnerabilities. ESLint 9 carries a deprecation warning.
Wizard disables fields and navigation until hydration and locks movement during writes. Production handler regressions cover inert server markup and stale save rejection. Clean Apple Silicon npm ci, production build (exit 0), TypeScript, lint, backend and in-process runtime passed. Linux x64 dependencies resolved on macOS with lifecycle scripts disabled for that cross-platform check only. Native Linux and browser timing checks remain with independent QA.

## Phase 3 — customer dashboard
app/shell.tsx and app/desk provide overview, split-out Recharts views, task calendar, workspace search, setup progress, settings and local Astra. Widget order, visibility, theme, density and notification preferences are scoped by user and workspace. Demo mode is memory-only. Real workspaces start without customer activity. Messaging, CRM management and upcoming modules remain unconnected. Activity rows supply analytics when present. Deadline notices are evaluated on dashboard reads and mutations.

app/lib/board.ts handles the authenticated board action using membership checks, task versions and transactions. Managers and above assign or delete. Agents manage their own work. Viewers have read-only task access. Prisma migration 202612300001_dashboard adds five tables. PGlite tracks ordered migrations and recognises legacy identity databases.

Verified local development migration, legacy upgrade and reopen, isolated task lifecycle and permissions, analytics, TypeScript and lint. Extensive browser QA remains independent.

Clean production build and in-process Next.js checks passed, including redirects, persistence, invalid dates and tenant denial. Keep loading placeholders within protected content so redirects happen before streaming.

## Phase 3.1 — independent QA corrections
Deadline reminders retain read state and timestamps during description, title and priority edits. Title changes update the existing body. Only schedule, assignee or completion transitions and deletion retire the old reminder. Default setup pairs with tasks and isolated widgets span the row without reordering saved layouts. Astra uses a safe-area-aware mobile toolbar button and correct completed-task plurals.
Passed reminder lifecycle and widget-order regressions, backend, migration, analytics, production handler, TypeScript, lint and production build. Mobile visuals await independent QA.

## Phase 4 — CRM and lead management

Contacts and CRM Pipeline now load app/crm inside the existing dashboard. The authenticated identity route delegates to app/lib/crm.ts for transactional changes and crm-read.ts for scoped lists, profiles, reporting and local Astra answers. Migration 202612300002_crm initializes stages for existing and future workspaces. Keep the SQL reporting view and initialization trigger when changing the Prisma schema.

One lead per contact, multiple deals, version-checked writes, saved views, assignment, merge history, CSV, optional property fields and configurable rule scoring. Follow-ups link to tasks, calendar and deduplicated in-app reminders on refresh. README covers permissions, contact-cohort metrics and import limits. Demo data stays separate.

Tests cover CRM, role and tenant boundaries, upgrade/reopen, analytics and authenticated Next.js requests. Independent live browser and external PostgreSQL verification remain pending. No external messaging or Phase 5 work.

## Phase 4.1 — Contacts QA

Contacts uses fixed column sizes with a keyboard-focusable horizontal scroll region, narrower desktop spacing and larger mobile targets. Successful CSV commits refresh the current list and dashboard independently of dialog dismissal. A refresh requested during a board write runs after that write.

Use the development branch of sanskarcodespace/buisness-automation-AND-CRM for completed phases. Never force-push, merge into main, deploy or generate ZIP handovers. Start localhost on 3030 where supported. Independent QA handles browser verification.

## Phase 5 — Chatbot Builder and Knowledge Base

Dashboard Studio uses the authenticated identity handler and migration 202612300003_studio. Managers and above manage sources and assistant drafts. Agents can handle conversations. Draft previews never create CRM contacts. Published widgets use public/relay.js, an isolated /widget/[bot] iframe and /api/widget with per-thread bearer tokens. Handoff replies appear through polling. A confirmed name and email creates an unassigned CRM lead unless the email already exists.

Local mode selects exact passages from attached ready sources using a GIN index. The provider interface receives personality and instructions, but local retrieval does not generate or translate text. English, Hindi and Hinglish defaults preserve edited messages. Source removal immediately withdraws live evidence. Text PDFs up to 2 MB, UTF-8 text up to 100,000 characters and static public HTTPS pages are supported. No OCR, paid providers or external messaging.

Build, type checks, lint, migration, backend and production handler tests passed. DNS blocked live external page retrieval. HTTPS policy, redirect checks and HTML extraction tested with fixtures. Independent browser QA pending.

## Phase 5.1 — Local QA access

With the embedded development server running at http://127.0.0.1:3030, npm run qa:account provisions a fresh isolated Relay QA workspace. The CLI creates a private, single-use inbox under ignored .relay, verifies via the normal token flow, completes onboarding, tests password login and dashboard access, then logs out. Credentials are randomly generated and never committed. Existing QA accounts persist in the local database. Production and external databases cannot use the inbox.

## Phase 5.2 — Website extraction and live widget QA

Resolve public IPv4 with the OS resolver and DNS fallback. Keep pinned addresses, HTTPS checks, size limits and per-redirect validation. On proxy-only development machines only the three exact HTTPS example.org, example.net and example.com root URLs may use the managed environment proxy without local DNS. Failed website sources show specific errors and can be retried in place. The original example.org source was successfully re-indexed and found via local search.

On 127.0.0.1:3030 in development, /qa/widget/{published UUID} loads the real /relay.js script. Use the published bot's Widget tab to open it. Contacts, Conversations and Knowledge Base links use the authenticated dashboard. Visitor sessions persist on reload within the same tab and real submissions write to the local CRM. Production returns 404 for the QA page.

## Phase 6 — Unified Inbox

The inbox uses existing BotThread history and the published website widget. Migration 202612300004_inbox adds assignment, priority, status, labels, per-member read counters, separate internal notes, personal saved replies and thread-scoped files. Staff changes use the authenticated inbox action. Agents can handle unassigned or own chats, managers and above assign, viewers can read and update personal read state. Linked contacts follow CRM scope. Studio and inbox share handoff and reply logic.

The open inbox polls every three seconds and the widget every four. WhatsApp, Instagram, Messenger and email simulations run in memory, separately from live data. No external delivery. Attachments support PDF, TXT, JPEG and PNG, 500 KB each and 12 per thread. CRM counts use singular/plural. Local QA routes are /dashboard?qa=inbox, /dashboard?qa=simulation and /qa/fixtures/Relay-hours.pdf or Relay-visits.txt. Keep fixtures out of production routes.

## Phase 6.1 — Inbox QA corrections

Inbox and Studio use the last message instant and workspace time zone, with UTC fallback for legacy timestamps. Mobile conversations fill the visual viewport and scroll messages independently of the composer. Chrome verified matching times and Send visibility at 375×812 and 390×844. The authenticated local /qa/fixtures page fills the file input from PDF/TXT samples without downloads, offers source indexing and verifies sent attachment bytes. Production returns 404. Test file selection and chat lookup were checked without sending to existing visitors.

## Permanent Git identity

Set repository-local `user.name` to `sanskarcodespace` and `user.email` to `254735614+sanskarcodespace@users.noreply.github.com`. Before every commit, check for GIT_AUTHOR_*, GIT_COMMITTER_*, EMAIL and GIT_CONFIG_* overrides. Verify both `git var GIT_AUTHOR_IDENT` and `git var GIT_COMMITTER_IDENT` resolve to `sanskarcodespace <254735614+sanskarcodespace@users.noreply.github.com>`. Stop on any mismatch. Reinstall the local prepare-commit-msg identity check in new clones. Never rewrite history or force-push without explicit approval.

## Phase 7 — Workflows

Owners and admins manage versioned drafts, pause and activate in Workflows. Development shortcut /dashboard?qa=workflows. The graph editor supports touch, keyboard connection selectors, undo/redo and autosave. Active graphs are locked. Existing runs retain their graph snapshot and wait while paused. Test runs only trace sample data. External messages are simulated.

Migration 202612300005_workflows queues committed Lead and BotThread events. Next Node instrumentation starts a four-second database worker. Keep a persistent Node server running for timers. One-time schedules use UTC, follow-ups use workspace time. Steps run under the activator’s current permissions with transactional checkpoints, row locks and suppression of recursive CRM triggers. Retry resumes the failed step. History shows the latest 80 workspace runs.

POST /api/workflow accepts JSON with Authorization Bearer and Idempotency-Key. Generate or revoke a workflow-specific token in Connections. Only its hash persists. Use ?test=1 for preview. RELAY_WORKFLOW_GET_URLS defaults empty. Allow only fixed, idempotent public HTTPS text/HTML GET endpoints without credentials or redirects. No live n8n or channel connections.

## Phase 7.1 — Workflow QA

Read timezone-naive CRM timestamps as UTC instants before formatting in the workspace zone. The dashboard polls membership-scoped notifications every four seconds while visible and on focus, discarding reads that overlap a board mutation. Demo mode stays separate.

Development owners and admins can open /dashboard?qa=workflow-tests on 127.0.0.1:3030. The controls create labelled workflows, send real local webhook requests with temporary keys, repeat an idempotency key, schedule a notification or inject one transient failure before a real retry. Remove test deletes the selected workflow and its runs. Delivered notifications remain in the workspace.

## Phase 8 — n8n Community Edition

Integrations (/dashboard?qa=n8n in development) is restricted to owners and admins. Relay remains the execution engine. Add an n8n action to a workflow, select a template and map only required fields. Unavailable fields are null. Simulation is the default. Only runs created after live activation can deliver. History supports retry with the same run and step ID. Avoid downstream side effects before deduplication.

Use a stable random 32-byte base64 RELAY_N8N_KEY. For each workspace, set RELAY_N8N_ORG to its displayed UUID plus distinct random lowercase 64-hex RELAY_N8N_OUTBOUND and RELAY_N8N_INBOUND values on the server. Provision from Integrations, then remove the three provisioning variables. Retain the master key. Provisioning resets live mode. AES-256-GCM binds outbound secrets to the workspace. Only a digest of the inbound token persists.

Import the three generated JSON files as new n8n workflows at https://workflow.ace10x.com. Configure Header Auth X-Relay-Key with the outbound value, then publish. Fixed POST paths are /webhook/relay-{workspace UUID}-{lead|follow-up|support}. Synthetic tests use example.invalid. Templates deduplicate and prepare records without sending customer messages. No n8n API key or edits to existing workflows.

For inbound events select an active Webhook workflow without an n8n step. Use POST /api/workflow?provider=n8n with Authorization Bearer (inbound token), stable Idempotency-Key and a flat JSON body containing supported fields only. Append &test=1 for validation only. The n8n server needs an HTTPS route to Relay. Localhost alone is insufficient. No public endpoint was deployed.

## Phase 8.1 — Execution status

The workflow library, History and local test panel share one run snapshot. Poll every three seconds while visible, refresh on focus and after retries, and discard stale responses. Opening the editor preserves the test panel. Chrome verified webhook b1ca0a moving from Queued to Completed in both views without reload and matching History. Live n8n remains disabled.

## Phase 8.2 — Cross-tab workflow updates

Workspace-specific BroadcastChannel messages signal changes without sharing records. Each tab checks the authorised library revision and refreshes runs. Visible tabs poll every three seconds and recheck on focus. Editors accept newer saved versions only when idle and clean. Regression tests cover creation, activation, pause, deletion, permission denial and run-only changes. Chrome verified a new webhook appearing and completing across two open tabs without reloading. Live n8n remains disabled.

## Phase 8.3 — authenticated outbound n8n
Three new workflows on workflow.ace10x.com use JWT Auth with the Relay RS256 public key. Provisioning with RELAY_N8N_SIGNING_KEY (base64 PKCS8 RSA DER), RELAY_N8N_KEY and RELAY_N8N_ORG stores the signing key under workspace-bound AES-GCM and clears inbound auth and target. Keep local keys private in ignored .env.local. Legacy header credentials remain supported. Live customer forwarding and inbound are off.

Dashboard ?qa=n8n tests only synthetic fixtures. A 401/403 must precede signed acceptance and a duplicate acknowledgement. Chrome confirmed persisted checks for n8n executions 1383–1388. The existing dev server refused outbound network requests. npm run verify:n8n starts the optional local synthetic worker using authenticated jobs under .relay, with no network listener or customer payloads. Direct outbound connectivity from the Next process needs verification before enabling real events. Keep inbound off pending a secure HTTPS endpoint.

## Phase 8.4 — n8n availability
The long-running Next process reported a refused environment proxy. Shell DNS lookup returned ENOTFOUND while managed HTTPS succeeded with certificate verification enabled. Dashboard status probes the fixed host and shows worker health independently. Signed tests prefer direct delivery, otherwise the synthetic-only verifier. Independent heartbeats continue during requests, stale jobs expire, the wait covers three 15s requests, and no uncertain signed delivery is automatically replayed.
RELAY_N8N_AUTOSTART=1 enables the development supervisor on opening signed settings. It needs the compiled .test-build modules from npm run test:backend. node tests/n8n-recovery.cjs confirmed restart after a stopped worker. Optional macOS service scripts/n8n-service.cjs uses the current login domain only. launchctl bootstrap returned error 5 here, so no launch agent was installed. Chrome verified fresh executions 1389–1394 and duplicate suppression. Post-session HTTPS remains dependent on a working host network/proxy. Live customer delivery and inbound remain disabled.

## Phase 8.5 — persistent route prerequisite
Next and its child inherit a managed loopback proxy whose port changes across execution sessions. After expiry both reported connection refusal despite a fresh heartbeat. The development panel distinguishes session and login workers. A separate .relay/login-worker queue prevents the session worker claiming login-agent tests. TLS checks, signatures and duplicate checks remain mandatory.
No persistent network or LaunchAgents write access is available in the managed session. One-time setup on an authorised Mac login with persistent HTTPS to workflow.ace10x.com: open Setup-Relay-Worker.command in Finder. It compiles the verifier, validates HTTPS and registers a per-user KeepAlive LaunchAgent, rolling back on startup failure. It needs read access to the local project and write access to .relay. No secrets enter the plist. Verify all three signed tests after the managed session ends. Installation and post-session delivery remain unverified. Inbound and customer forwarding stay off.

## Phase 8.5.1 — permanent Mac checkout workflow
Use the existing development checkout that serves port 3030 and contains the ignored .relay/dev QA database and .env.local. After each phase push development and compare GitHub's branch SHA with the Mac checkout. Fast-forward clean development checkouts only when authorised and writable. Preserve personal files and report any divergent or inaccessible copy. Never copy credentials or open the same PGlite database from two processes. GitHub Desktop can add the running repository directly instead of using the separate empty main checkout.

## Phase 9 — Campaign Manager
Campaigns is lazy-loaded from the workspace shell. The authenticated campaigns action uses assign permissions (owner/admin/manager), migration 202612310001_campaigns, workspace-scoped presets and suppressions, and a transactional database queue on the existing worker. Drafts are editable. Duplicate a launched campaign to revise it. Launch snapshots eligible IDs and inbound counts, then rechecks dynamic rules, CRM consent, Inbox STOP/blocked labels, new replies, quiet hours and rolling frequency at execution. Scheduled input is browser-local, calendar and quiet hours use workspace time.
All five channels are simulations. Media and buttons are HTTPS references without external fetches. Engagement and ₹500 click conversions are deterministic per simulated delivery. Local Campaign completed workflows accept only conditions, delays, notifications and simulations. The n8n event map is inert. No n8n settings, credentials or published workflows changed. Development links use ?qa=campaigns and ?qa=campaign-tests. Sample recipients stay outside CRM and skip workflow triggers. Fast mode maps minutes to seconds and days to five seconds. Failure injection pauses a batch for manual retry with the same unique receipt keys.

## Phase 9.1 — campaign synchronisation
Workspace-scoped invalidation, focus refresh and visible 3.5s revision checks now cover empty and terminal lists. Campaign and receipt reads share a workspace lock. Mutations supersede background reads. In development, owners/admins can run the isolated campaign.completed test at ?qa=campaign-tests. Only the paired fixed simulation graph receives its synthetic event. Startup recovers missing fixture events without replaying deliveries. Chrome confirmed creation, 20 to 30 sends and queued to completed in two open tabs without refreshing.

## Phase 10 — Analytics and reports
Manager, admin and owner access via insights, scoped by workspace and user. Agents/viewers retain existing Analytics. Development links use ?qa=analytics, reports or analytics-tests. Separate workspace, simulation and sample modes. Local midnight fixture expects 6 leads today and 6 yesterday with 2 and 1 conversions respectively. Visible-tab polling plus BroadcastChannel refresh saved reports. Use two tabs to compare report counts and revisions.
Migration 202612310002_reports adds private report layouts, snapshots and new thread resolution and flow completion timestamps. Existing worker generates daily/weekly snapshots and simulates email locally. CSV, Excel XML and browser Print to PDF. Conversion uses current outcomes for a contact cohort. Deal trends and cycle estimates use last modification, forecast uses open value × probability. Visitors use contact or thread identity. No historical backfill or satisfaction estimates. n8n shows retained synthetic checks only. No delivery changes.

## Phase 10.1 — Analytics corrections
Signed n8n checks count the accepted 2xx execution once, excluding simulations and duplicate replays from successes. Chrome verified 9/17 (52.94%) and the matching drill-down. Hindi and Hinglish count queries prioritise converted leads. Native PDF and XLSX downloads use the selected filters, metrics and grouping. CSV and printing remain available. Run tests/analytics101.cjs through npm run test:backend. No n8n configuration changes.

## Phase 11 — Team management
Migration 202612310003_team extends Membership, Organisation and Invitation and adds private TeamPost threads. Membership activation gates server access. Existing roles set read scope and maximum privileges. Owners can further restrict module writes per member. Ownership changes use an explicit transactional transfer. Simulated invitations expire after seven days and require a matching verified account with completed onboarding. No external delivery.
Team Members supports departments, teams, presence (five-minute heartbeat), routing up to 100 open records, discussions, mentions, audit history and Astra. Team and Agent performance use current membership and assignment. Open workload in Analytics uses the selected creation cohort, while Members shows all open work. Team tabs use BroadcastChannel plus periodic refresh. Local embedded development only: /dashboard?qa=team-tests → Create QA accounts generates five isolated logins with one-time password display. Only the lab owner also belongs to Isolation lab. Tests run through npm run test:backend.

## Phase 11.1 — Session and permission synchronisation
Migration 202612310004_session_scope stores the selected workspace per session. Protected pages stay hidden until a no-store check validates the current cookie, onboarding state, active memberships, roles, denied modules and workspace. BroadcastChannel and storage signal changes without sharing credentials. Focus, page restore, expiry and two-second foreground checks cover missed events and remote edits. A document replacement discards stale dashboard, audit and Astra state. Identity requests reject mismatched revisions with 409 and retain independent server authorisation.
Regression coverage in test:backend and test:runtime includes tab signals, account and workspace switching, stale writes, permission changes, deactivation, logout and expiry. Independent browser QA pending.

## Phase 12 — Settings and workspace management
Migration 202701010001_settings adds per-member preferences, workspace archives, notification categories and delivery windows, session device IDs, encrypted TOTP enrollment, recovery hashes and scoped access keys. Business and profile changes invalidate Phase 11.1 session revisions. Shared operations use business time, alerts use personal time. Dashboard currency changes display units only. Existing INR reports retain their original units. Keep another active workspace before archiving. Restore from Workspaces. Ownership transfer uses Team Members.
Settings → Security lab creates a separate development-only login. Never enroll existing QA accounts for testing. Save recovery codes before confirming enrollment. Keep the private embedded .relay/security.key safe. Production and PostgreSQL require a stable base64 RELAY_SECURITY_KEY encoding 32 random bytes. Google-only users manage second factors with their provider.
Owner JSON exports cover selected business, CRM, task, messaging, knowledge and campaign tables. Validation checks workspace, checksum and linked records without writing back (15 MB upload limit). API keys grant one read scope at /api/v1/{workspace,tasks,contacts}. Webhooks use existing Workflow authentication. No n8n changes.
Development links use /dashboard?qa=settings, workspaces, notifications, security, security-tests, data or developer. tests/settings.cjs covers isolated account creation, TOTP, session revocation, permissions, backup and archive. Production runtime tests reject the lab and uncredentialed API access.

## Phase 12.1 — Timezone corrections and isolated security checks
Settings reads interpret UTC timestamp columns explicitly. Already timezone-aware columns pass through unchanged. The dashboard bell, Notification Centre, security history and sessions use the personal timezone with workspace fallback. Imports, webhook runs and developer keys use workspace time. Preference writes invalidate the session revision across tabs. No stored timestamps or n8n settings changed.
Development owners can use /dashboard?qa=security-tests to run TOTP, recovery, revocation, API key and backup checks in fresh in-memory databases. tests/timezone.cjs covers Kolkata parity, midnight, leap day, DST and the five disposable checks.

## Phase 13 — Simulated billing and usage
Migration 202701010002_billing backfills existing workspaces as Legacy Enterprise (no automatic charges) and starts new workspaces on a 14-day Enterprise trial. app/lib/plans.ts defines plan prices, caps and disabled features (zero allowance). Free ₹0, Starter ₹999, Professional ₹2,499 and Enterprise ₹4,999 monthly. Annual discount 20%. No live payment provider, payment credentials, external requests or public payment ingress. app/lib/payments.ts provides a server-only provider contract with raw-body HMAC verification for future Razorpay integration. Signed simulation receipts bind workspace, order, amount, operation and INR. Version checks, per-workspace locks and event IDs prevent repeated application.
Owners manage subscription changes, test payment methods, retries and latest-payment refunds. Admins can update invoice details and see financial history. Other members see usage only. Prices and tax use integer paise and basis points. Changes take effect immediately without proration. Cancellation is effective at term end. Renewal failures allow three days of grace before Free. Downgrades preserve records.
Database counters cover active seats, unarchived contacts and campaigns, retained bots and threads, extracted knowledge bytes, saved bot replies, unique executed workflow runs and authenticated API reads. The last three reset monthly at UTC midnight. Historical API requests weren't recorded before this migration. Dates display in workspace time. Read-only Astra uses actual usage. Homepage plan selection carries through signup without initiating payment.
/dashboard?view=billing opens Billing. Development owners use /dashboard?qa=billing-tests for disposable in-memory checks. tests/billing.cjs covers signed receipts, all lab scenarios, invoice PDF, quotas, rollover and multilingual answers. Production runtime tests cover auth, isolation and lab exclusion.

## Phase 13.1 — Invoice QA
The development Billing QA lab validates a disposable Starter invoice by parsing its native PDF and serves the same bytes for preview and download. The fixture crosses midnight in Asia/Kolkata. Invoice fields use workspace time and two-decimal INR. Homepage annual totals and monthly equivalents use shared paise pricing. tests/billing.cjs covers truncated PDFs, incorrect invoice numbers, altered amounts, plan and date, and fractional prices.

## Phase 14 — AI Agents
/dashboard?view=agents uses the Studio management permission. Agents share Chatbot, KnowledgeSource, website sessions, Inbox and subscription counters. Migration 202701010003_agents adds tenant-scoped revisions and unique decisions per thread, inbound turn and action. The chatbot editor excludes agent records. Publishing changes the website widget, saving only changes drafts, and pausing preserves history.
Local deterministic rules use selected public sources, workspace hours, language, configured phrases, tone and length. Free-text provider guidance is stored. OpenAI/Gemini evidence selectors accept injected transports only, with no live transport, keys or calls configured. Playground and simulated Inbox channels are transient. Activity reports retained website threads only. Visitor forms capture new leads. Confirmed staff actions reuse CRM, Calendar, Inbox and active internal webhook workflows without HTTP or n8n nodes.
Development owner QA at /dashboard?qa=agent-tests runs disposable PGlite checks. tests/agents.cjs covers the lab and provider contracts. Run npm run test:backend for the migration and regression suite.

## Phase 14.1 — Multilingual intent
Local agent routing separates English, Hindi and Hinglish requests, refusals, cancellation requests and ambiguous clauses. Declining handoff still allows source-backed answers. Explicit withdrawal can clear a pending handoff, never active team control. No existing booking or CRM record is cancelled by text. The isolated agent lab now covers 61 checks including mixed requests and pending handoff withdrawal.

## Phase 14.2 — Short transfer refusals
English, Hindi and Hinglish transfer phrases now enter clause-level handoff detection without requiring a person noun. A declined transfer leaves remaining questions available for source lookup and prevents automatic handoff on a miss. The isolated lab covers both reported messages, matching and missing orchid workshop knowledge, and positive transfers (74 checks).

## Phase 14.3 — Multilingual knowledge retrieval
Shared local search uses the existing passage index, English/Hindi/Hinglish concept groups, question patterns and conservative cross-script phonetic matching. No reindex, external calls or answer translation. All significant concepts must match a selected workspace passage. Exact matches rank first. Original answers and citations are retained. The 91 isolated checks include English-only workshop retrieval, unrelated multilingual FAQs, transfer refusals, excluded sources and unsupported questions.

## Phase 14.4 — Business hours and locations
Local matching recognises mixed-language weekday and timing expressions, address cues and additional Devanagari name spellings. Generic hours can match opening or closing statements. Directional queries still require the requested fact. The 107-check isolated agent lab now imports the actual PDF and TXT fixtures, verifies source and passage citations, and tests unrelated businesses and unsupported variants.

## Phase 15 — AI providers
/dashboard?view=providers requires Owner/Admin plus Studio and Integrations access. Migration 202701010004_ai adds per-workspace encrypted settings and a usage ledger. RELAY_AI_LIVE defaults to false. Production credential storage requires RELAY_SECURITY_KEY (32 bytes, base64). Keys are entered in settings, encrypted with workspace/provider binding and never returned. No paid fallback, model installation or n8n changes. Old agent revisions stay on local rules. New agents inherit the explicitly selected default unless overridden. Playground live testing requires staff opt-in.
OpenAI and Groq chat completions, Gemini generateContent, Claude Messages and loopback Ollama chat use fixed endpoints. Discovery retries transient failures once. Generation never retries automatically. Models select evidence only. Qualification and extractive summary reviews cannot modify contacts. Redaction is best effort. Only public-approved passages should be selected. The dashboard shows reported tokens, INR estimates from operator-provided rates, and conservative holds for missing usage. Workspace-day and month cutoffs use the workspace timezone. Spending estimates are not vendor invoices. AI calls share the message subscription quota.
/dashboard?qa=agent-tests runs 123 isolated checks with synthetic transports. Live vendor connectivity is deliberately untested.
