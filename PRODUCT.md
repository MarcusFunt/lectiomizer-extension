# Product

## Identity

Lectiomizer Personal is an unofficial personal fork of [Lectiomizer](https://github.com/Turtlezztz/lectiomizer-extension), currently based on upstream 2.4.6. It is independent of Lectio, Macom, schools and the upstream developer. Preserve the upstream copyright and license notices.

## Users and purpose

Danish upper-secondary students use the app to review their own Lectio schedule, homework, assignments, messages, grades and absence. The app renders a separate interface using the existing Lectio session. Official Lectio remains the source of truth for deadlines and submissions.

## Current platforms

- Chrome and Chromium extension with a separate personal identity. Chrome also has a read-only guest view.
- Firefox extension with its own ID and temporary local installation support. Guest mode is unavailable.
- Capacitor source projects for Android and iOS, built from the shared React interface. Native login, storage and upload behavior need device validation.
- Loopback-only synthetic previews for development. They cannot read real school data.

The personal build has no public store listing or release channel. The upstream website and release tooling describe the original distribution.

## Design

The default identity uses blue primary actions, teal secondary accents, cool surfaces and a two-bar L mark. The app supports light and dark themes, optional blue/teal accent variants, compact spacing and reduced motion. See [DESIGN.md](DESIGN.md).

## Capabilities and limits

The interface includes the overview, schedule, homework, assignments, messages, grades, absence, study plan, directories, books, documents, questionnaires and optional integrations. Availability depends on Lectio markup, permissions and platform capabilities. The phone shell checks only while open. The assistant and MCP tools read Lectio data. Direct submissions require separate confirmation from live assignment history and are not validated on a real account.

Remembered sessions bind to one school and student per installation. Guest mode is a separate, read-only Chromium view. Optional services and their data flows are documented in [PRIVACY.md](PRIVACY.md).

## Voice

Use clear Danish for student-facing text. Keep names, times, locations, status and recovery actions easy to find. Do not promise release readiness, school approval or service availability without evidence.
