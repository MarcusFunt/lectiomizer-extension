# Verification
Run from the root with Node 24.15.0:
- npm ci
- npm ci --prefix server
- npm run typecheck and npm test
- npm --prefix server run typecheck, npm --prefix server test, npm --prefix server run build
- npm run build, npm run build:firefox, npm run build:mobile
- node scripts/verify-personal-builds.mjs
- node scripts/smoke-guest-chromium.mjs, node scripts/smoke-submission-chromium.mjs and node scripts/smoke-motion.mjs (require a current Chrome; CHROME_BINARY can override the default).

Windows and Linux CI run the suites and verify packages. Linux CI also runs the packaged Chromium checks; Windows Chromium can be checked locally with the same commands. The motion smoke check exercises desktop and narrow views, dark appearance, menu focus and reduced motion. The workflow is read-only and uses synthetic fixtures, no Live Lectio credentials and no release secrets. Package checks validate generated manifests, not the config source alone. Chromium uses fresh OS-temp profiles and intercepts its synthetic Lectio traffic. A verified empty homework list, interrupted submission, invalid receipt, wrong account, cache corruption and native storage ordering have separate regressions.

Passing checks do not prove compatibility with a school, Android native upload behavior, account isolation after a real restart, or eligibility for a public release. Keep the separately documented live pilot requirement. These tests cover known behavior; they do not add persistent submission recovery or wider account binding.

## Session and calendar failure tests
The React Query tests verify how real hooks behave when a session changes or is rechecked during an in-flight read. They also distinguish stale-but-readable data from login or parser failures and verify that cached forms cannot write. They do not prove durable owner isolation across restarts.

Calendar tests use in-memory storage and fake providers. A full-range hosted feed is not replaced when a requested week is partial. Google Calendar touches only successfully read dates and waits for pending writes after a failure. A create is not automatically repeated after a temporary HTTP error; a later sync still has to reconcile what the service actually saved. These tests do not authorize live calendar access.

## Defensive reliability checks
- Student identity must come from one unambiguous same-school marker. The signed-in app, read-only guest view, and individual submission handler share the strict parser; ambiguous metadata is never authorization.
- The mobile/page lock is exercised across 24 deterministic seeds (40 jobs each) with overlapping readers, exclusive holders, multiple names, and injected failures. A failing seed can be rerun by its test title. Fake-clock tests cover exact freshness expiry, sleep, backwards clock changes, and cancellation before a queued write.
- Worker tests simulate provider responses and exact signed-session expiry cutoffs. A required-but-unconfigured verification feature declines vote writes. No test connects to the actual verification provider or a school account.

These checks do not certify every security boundary. Keep optional integrations off until they have an account-scoped validation pilot, and keep the README everyday-use warning in place.

## Optional features
- Teacher and room ratings: consent denial, independent concurrent votes sharing verification, session rejection and renewal, no retry after ambiguous failures, correct identifiers and credential policy. Worker tests cover server privacy thresholds, teacher opt-out, room namespace and verification expiry.
- Local read-only MCP: real stdio/loopback bridge tests plus synthetic disconnect, token change, port change and in-flight result suppression. Not a live-account or remote-access test.
- Calendar sharing: complete snapshots only, failure retention, same-snapshot deduplication, deletion and renewal; a failed remote deletion keeps revocation credentials and disables new uploads.
- Messages and attachments, Assistant, iBog, and guest flows have separate synthetic tests. None of these tests validates a real deployment, publisher entitlement, school account, or public release.

## Conversation and Wrapped regression tests

The app suite covers overlapping conversation changes and deletion, recovery after a failed write, drafts edited during a send, image budget limits and quota classification. It also checks attachment fallback, unknown message dates and starters, school-year boundaries, cache expiry, and manual refresh. These tests use synthetic data.

## Documentation screenshots

After installing root dependencies, run node scripts/capture-doc-screenshots.mjs with a Chromium browser installed. Set CHROME_BINARY if needed. The script starts two loopback-only synthetic previews on ports 5299 and 5298, uses a temporary browser profile and writes docs/screenshots/. It does not sign in to Lectio. The selected dates match the synthetic fixtures and are not a live-account test.

## Local verification, 17 December 2026

On Windows with Node 24.15.0, the app typecheck and 1,042 tests passed, as did the server typecheck and 83 tests. The server, Chromium, Firefox and mobile web builds passed, along with the personal package checks. The deadline tests also passed with `TZ=America/Los_Angeles`. Packaged guest and submission smoke tests passed in Edge 159 with synthetic Lectio data.

This run used the installed dependencies. It did not build native apps with platform SDKs, use a real school account, or validate a genuine submission. The GitHub workflow separately installs dependencies from the lockfiles and runs on Windows and Linux.
