# Account handling and development limits

## Current behavior

The normal personal installation binds to one confirmed school and student. The binding is stored locally, with a revision used to reject work after a session is invalidated. A different student cannot take over that installation. Use a separate browser profile or a fresh app installation for another student.

Account data is scoped to the verified owner. Old unscoped records are not automatically assigned to a new account. Offline pages also require an expected owner and matching stored page identity. Device settings such as theme remain separate from student data.

During a temporary session recheck, the app hides its mounted view so supported editors can retain input. Confirmed account changes lock the view and clear the previous query and mutation state. Unsaved text is still vulnerable to a full app restart or other unhandled navigation.

## Guest mode

Chromium provides a separate read-only guest entry point for schedule, homework and assignments. It requires split incognito mode and an incognito tab. The guest view does not initialize the normal settings, background sync or integrations. Chrome storage is shared across extension contexts, so the guest implementation avoids using the normal stored account data.

Close all incognito windows or sign out of Lectio after use. Incognito does not protect against a monitored computer. Firefox and the native apps have no guest mode.

## Remaining validation

- Exercise account binding, restart, sign-out and recovery on real browser profiles and physical devices.
- Validate a teacher-approved, non-graded hand-in and its receipt in official Lectio. Repeat on each client used for submissions.
- Verify native storage, login and upload behavior on Android and iOS. Review platform-specific secret handling before distribution.
- Review optional service permissions and the ownership of any external deployment before enabling it for others.

The automated tests use synthetic data. They cover known session, storage and request-ordering cases without certifying a real school account or public release. See [verification](VERIFICATION.md).
