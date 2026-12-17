# Lectiomizer Personal architecture

The project is based on upstream 2.4.6. A WXT extension opens its own React app page. It reads pages from the student's existing Lectio session, parses them and renders shared components. The app does not replace the official Lectio site. A Capacitor wrapper builds the same interface for phones with platform-specific navigation and transport.

## Main areas

| Location | Responsibility |
| --- | --- |
| `src/entrypoints/` | Extension app, background, popup, Chrome offscreen document and Chromium guest entry points |
| `src/app/` | Session gate, routes, desktop shell, command palette, phone shell and navigation |
| `src/features/` | Overview, schedule, assignments, homework, messages, grades, absence, school directories, books, documents, settings and other views |
| `src/components/ui/` and `src/styles/app.css` | Shared controls, semantic color tokens, themes, motion and responsive styles |
| `src/lib/lectio/` | Lectio requests, form postbacks, account verification, page locks, offline storage and parsers |
| `src/lib/sync/` | Change detection, notifications, Google Calendar and calendar-feed synchronization |
| `src/lib/agent/` | Read-only Lectio tools, assistant integration and local MCP bridge |
| `src/mobile/` | Native-shell transport, storage, notifications and platform host |
| `android/`, `ios/` | Capacitor native projects |
| `server/` | Cloudflare Worker and D1 code for the configured ratings and calendar-feed service |
| `legacy/` | Earlier implementation kept for reference and synthetic fixtures |

## Reading data

1. The session gate checks the selected school's Lectio homepage and identifies the student.
2. The normal installation binds to that school and student. Account-scoped storage uses a separate prefix, and revocable leases guard operations that outlive a session.
3. `useLectioPage` fetches and parses a page. Readers return data and, where needed, handles to Lectio form controls. A query cache supports reuse between views.
4. Saved offline pages require a matching owner. Unverified or mismatched pages are not adopted by a different account.

The gate hides an already mounted view during a temporary recheck so its input can survive. Message and feedback editors also retain the form they are editing. A confirmed account change discards the old view and cached queries. This does not guarantee persistence after closing or restarting the app.

## Writes and recovery

Actions use Lectio's forms. An individual file hand-in is confirmed only after a separate live read finds the exact document in the assignment history. An ambiguous final write is not automatically repeated. The warning is in memory for the current app instance. See [submission reliability](SUBMISSION_RELIABILITY.md) for limitations and the live pilot.

## Conversation storage and Wrapped

Conversation updates read and modify the latest stored list under a lock. A reply is saved only if the conversation still matches the question it answers. Larger image copies share a 3 MiB budget and fall back to previews when pruned. Conversation write retries clear image copies only for quota errors. Text typed while a previous draft is being saved remains in the composer.

Web Locks coordinate extension pages when available. The fallback serializes work within one page, which covers the native shell and local previews. Browsers without Web Locks cannot coordinate separate pages through this fallback.

Wrapped caches completed weeks for up to seven days. The intro also offers a manual refresh. Cache keys include the student and school, and unconfirmed owners do not get a persistent week cache. Message statistics use the last-change date and known thread starters, so they do not imply that every thread was created during the school year.

## Background and integrations

Extension background checks compare snapshots and produce local notices. Chrome uses an offscreen document for DOM parsing; Firefox has a background page. The phone app checks while open. Calendar sync, hosted calendar links, ratings, the assistant, book services and Studienet have separate permissions or settings. The local MCP bridge exposes read-only tools to a paired client. Data destinations and caveats are listed in [PRIVACY.md](../PRIVACY.md).

## Platforms

The extension uses WXT. `vite.mobile.config.ts` builds `dist-mobile/`, which Capacitor copies into the native projects with `npm run sync:mobile`. Native capabilities are exposed through the platform host. The personal native build is bundled-only. Browser previews use synthetic fixtures from `fixtures-demo/` on loopback and cannot read live Lectio.

Chromium guest mode uses its own split-incognito entry point and read-only views. It holds displayed data in memory and requires a verified account. Firefox and native builds do not offer that guest mode.

## Development

The dialog in src/features/whatsnew/model.ts currently queries the upstream GitHub releases. Local personal changes are recorded in CHANGELOG.md and are not automatically published as releases.

See [verification](VERIFICATION.md) for commands, CI coverage and test limits. The `scripts/capture-doc-screenshots.mjs` utility captures the synthetic previews in an isolated browser profile.
