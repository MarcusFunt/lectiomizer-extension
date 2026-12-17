# Documentation guide

## Current project

- [README](../README.md) covers installation, features and development.
- [Product](../PRODUCT.md) describes the audience, platforms and limitations.
- [Architecture](ARCHITECTURE.md) maps the app, storage and integrations.
- [Design](../DESIGN.md) and [blue–teal design](BLUE_TEAL_DESIGN.md) describe the current interface.
- [Motion and UX research](MOTION_AND_UX_RESEARCH.md) records the design rationale and benchmark limits.
- [Account hardening](PERSONAL_HARDENING.md) and [submission reliability](SUBMISSION_RELIABILITY.md) document boundaries and remaining validation.
- [Verification](VERIFICATION.md) lists the automated checks and their limits.
- [Privacy](../PRIVACY.md), [terms](../TERMS.md) and [license](../LICENSE.md) cover data handling, use and attribution.

## Historical and upstream material

The [2.4.5 comparison](TEST_COMPARISON_UPSTREAM_2_4_5.md) records a past test run. The [upstream privacy notice](upstream/PRIVACY-2026-12-02.md), [upstream terms](upstream/TERMS-2026-11-27.md) and [teacher-rating assessment](laererbedoemmelser-afvejning.md) describe the original deployment. The [server guide](../server/README.md) describes that service and its checked-in configuration. These documents do not identify an operator for a new deployment.

The `.impeccable/` files and the old `legacy/` app are historical design and implementation references. Current behavior comes from `src/`, the build configuration and tests.

## Screenshots

Run `node scripts/capture-doc-screenshots.mjs` from the repository root after `npm ci`. The script starts local synthetic previews, uses an isolated Chromium profile and replaces the images in `docs/screenshots/`. Set `CHROME_BINARY` to the browser executable if needed. Ports 5299 and 5298 must be free. The captures use dates chosen to match the synthetic fixtures.
