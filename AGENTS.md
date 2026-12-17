# Lectiomizer Personal – agent notes

## Project

This is an unofficial personal fork based on upstream 2.4.6. The current app is a separate React interface built with WXT for Chrome and Firefox, with Capacitor source projects for phones. Preserve the upstream license and modification notices. See [README.md](README.md), [architecture](docs/ARCHITECTURE.md) and [design](DESIGN.md).

## Working on changes

- Keep personal data, captured Lectio pages, credentials and local environment files out of commits. Use synthetic fixtures for tests and previews.
- Preserve the school and student account boundary. Verify live assignment receipts before reporting a submission as confirmed. Keep the official Lectio link available for uncertain outcomes.
- Preserve unsaved input through temporary session checks where the page supports it. A confirmed account change must lock the old account view.
- Use the shared blue–teal tokens and respect reduced-motion preferences. Review both themes and narrow layouts when changing UI.
- Update the relevant documentation and student-facing Danish notes when behavior changes.

## Verification

Run the commands in [docs/VERIFICATION.md](docs/VERIFICATION.md). The workflow in `.github/workflows/verify.yml` runs the automated checks on Windows and Linux. Browser smoke tests use synthetic responses. Live account and native-device testing remain separate.

## Publishing

`lectiomizerPersonalBuild` is enabled in `package.json`. The inherited `npm run release` command exits without publishing. Build local packages with the documented commands. Do not publish upstream store releases or use upstream signing credentials for this fork.

The old `.impeccable/` design records and dated upstream comparisons are historical. Current design and deployment scope are documented in `DESIGN.md`, `PRIVACY.md` and `docs/README.md`.
