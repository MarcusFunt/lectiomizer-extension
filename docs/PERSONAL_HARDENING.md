# Lectiomizer Personal: first hardening branch

Based on upstream v2.4.1 (693c9ce). This is a local development branch, not a release or a claim that Lectiomizer can replace Lectio for submissions.

## Landed work

- The foreground UI requires a positively identified student homepage in real mode, unmounts private routes while checking, locks this mounted app if a different student appears, and drops cached query/mutation state on verification failure.
- Offline HTML uses a new owner-bound store and is read only for an expected owner. Old offline pages are not adopted. They can still be removed via the existing cache-clear action.
- Credentialed requests check the initial HTTPS Lectio origin; postbacks also check that the form target is in the source school's path. This is not a comprehensive redirect or native-bridge audit.
- Native storage observers only see successful saves/deletes. The mobile transport never tries a streamed POST again via the other HTTP implementation after an ambiguous error. This does not establish a receipt for Lectio hand-ins.
- Android keeps preferences, files, databases, and WebView state out of its backup rules. The personal Android app ID and Firefox extension ID are separate, the Firefox build has no upstream update URL, and the inherited publish command refuses on this branch. The native shell only loads bundled assets; Android disallows cleartext.
- Both browser previews use a generated synthetic corpus on loopback. Private captures, the capture routes, and the live iBog proxy are not available in the personal preview.

## Still required before using a real account daily

1. A shared, durable device-owner policy, including the login checkbox and real memory-only guest mode. Scope *all* data stores and effects, including background notifications/sync, Assistant, and MCP; do not treat the foreground lock as isolation for these. Don't associate unknown legacy records with the first account merely because it signs in. Explicitly handle incoming account changes, storage failure, and cancellation between actions and their commit. Foreground rechecks currently remount the router, so unsaved in-memory input can be lost.
2. Finish native OS-protected secret storage, sign-out/in-flight refresh ordering, native/extension message schema validation, redirect policy, and Worker feature isolation. Keep existing integrations disabled until scoped and validated.
3. Validate a clean Android install and actual login/foreground/restart without touching working installs. Verify official receipts for hand-ins before enabling them for daily use. Keep the official site for deadline-critical writes in the meantime.
4. Add the separate versioned snapshot API, E Ink adapter, and narrow local MCP. Neither a public API nor a privileged browser bridge should serve these clients.

Use npm ci and npm test for local browser/shared testing. npm run dev:app and npm run dev:mobile generate the demo data and bind to 127.0.0.1. Build the Android target with npm run build:mobile, then npx cap sync android, then Gradle assembleDebug in android. iOS still needs a macOS build and its own identity/signing check.
