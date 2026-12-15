# Verification
Run from the root with Node 24.15.0:
- npm ci
- npm ci --prefix server
- npm run typecheck and npm test
- npm --prefix server run typecheck, npm --prefix server test, npm --prefix server run build
- npm run build, npm run build:firefox, npm run build:mobile
- node scripts/verify-personal-builds.mjs
- node scripts/smoke-guest-chromium.mjs and node scripts/smoke-submission-chromium.mjs (require a current Chrome; CHROME_BINARY can override the default).

Windows and Linux CI run the suites and verify packages. Linux CI also runs the packaged Chromium checks; Windows Chromium can be checked locally with the same commands. The workflow is read-only and uses synthetic fixtures, no Live Lectio credentials and no release secrets. Package checks validate generated manifests, not the config source alone. Chromium uses fresh OS-temp profiles and intercepts its synthetic Lectio traffic. A verified empty homework list, interrupted submission, invalid receipt, wrong account, cache corruption and native storage ordering have separate regressions.

Passing checks do not prove compatibility with a school, Android native upload behavior, account isolation after a real restart, or eligibility for a public release. Keep the separately documented live pilot requirement. These tests cover known behavior; they do not add persistent submission recovery or wider account binding.
