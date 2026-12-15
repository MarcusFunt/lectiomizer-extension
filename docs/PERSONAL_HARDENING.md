# Lectiomizer Personal: first hardening branch

Based on upstream v2.4.1 (693c9ce). This is a local development branch, not a release or a claim that Lectiomizer can replace Lectio for submissions.

## Landed work

- The foreground UI requires a positively identified student homepage in real mode, unmounts private routes while checking, locks this mounted app if a different student appears, and drops cached query/mutation state on verification failure.
- Offline HTML uses a new owner-bound store and is read only for an expected owner. Old offline pages are not adopted. They can still be removed via the existing cache-clear action.
- Credentialed requests check the initial HTTPS Lectio origin; postbacks also check that the form target is in the source school's path. This is not a comprehensive redirect or native-bridge audit.
- Native storage observers only see successful saves/deletes. The mobile transport never tries a streamed POST again via the other HTTP implementation after an ambiguous error. This does not establish a receipt for Lectio hand-ins.
- Android keeps preferences, files, databases, and WebView state out of its backup rules. The personal Android app ID and Firefox extension ID are separate, the Firefox build has no upstream update URL, and the inherited publish command refuses on this branch. The native shell only loads bundled assets; Android disallows cleartext.
- Both browser previews use a generated synthetic corpus on loopback. Private captures, the capture routes, and the live iBog proxy are not available in the personal preview.

## Guest mode

In the personal Chromium extension, use **Fortsæt som gæst** before choosing a school, or uncheck **Husk mine data på denne enhed** on the login screen. Grant the extension access to incognito in the browser's own extension settings if Chrome asks. The guest page requires both a split incognito extension process and an incognito tab before it can read anything.

The guest view has read-only schedule, homework, and assignments. It uses a separate entrypoint and only keeps selected school, account binding, and the displayed records in memory. It does not initialize the normal settings provider, query cache, background checks, storage, notifications, calendar, AI or MCP. **Chrome extension storage is shared even in split mode**; the private background and normal app entrypoints explicitly avoid using it. Guest reads verify the selected student before and after the read and refuse unverifiable school pages. Hiding the tab clears displayed results, and ending the guest view clears its state.

The official login is still managed by Lectio and Chrome. Existing Chrome incognito windows share the same private session. Sign out on Lectio or close **all** Chrome incognito windows when leaving. This is not a defense against a monitored computer. Firefox and the bundled Android/iOS apps do not start a guest session; use official Lectio in the browser's private mode instead.

For the optional Chromium smoke test, build the extension and run `node scripts/smoke-guest-chromium.mjs` with a current Chrome installation (set `CHROME_BINARY` if needed). It creates a fresh test profile and uses synthetic responses; it never signs into Lectio.

## Still required before using a real account daily

1. A shared, durable device-owner policy for the regular remembered mode. Scope *all* normal-mode data stores and effects, including background notifications/sync, Assistant, and MCP; the foreground lock alone is not isolation for these. Native and Firefox guest support require separately validated auth isolation. Don't associate unknown legacy records with the first account merely because it signs in. Explicitly handle incoming account changes, storage failure, and cancellation between actions and their commit. Foreground rechecks currently remount the router, so unsaved in-memory input can be lost.
2. Finish native OS-protected secret storage, sign-out/in-flight refresh ordering, native/extension message schema validation, redirect policy, and Worker feature isolation. Keep existing integrations disabled until scoped and validated.
3. Validate a clean Android install and actual login/foreground/restart without touching working installs. Verify official receipts for hand-ins before enabling them for daily use. Keep the official site for deadline-critical writes in the meantime.
4. Add the separate versioned snapshot API, E Ink adapter, and narrow local MCP. Neither a public API nor a privileged browser bridge should serve these clients.

Use npm ci and npm test for local browser/shared testing. npm run dev:app and npm run dev:mobile generate the demo data and bind to 127.0.0.1. Build the Android target with npm run build:mobile, then npx cap sync android, then Gradle assembleDebug in android. iOS still needs a macOS build and its own identity/signing check.

## One remembered student
A normal installation binds to one confirmed school and student. Reading, forms, and integration operations that outlive a session use a revocable login revision. On a browser/phone restart, another student cannot inherit the original student's installation. Use another browser profile (or a fresh app installation) for a different student. Old unscoped account records are quarantined, not automatically attributed or deleted; settings like theme remain. Reconfigure optional integrations from the verified profile. Disabling the new local link does not revoke a link made before this update; old links need revocation from the original profile/build.
