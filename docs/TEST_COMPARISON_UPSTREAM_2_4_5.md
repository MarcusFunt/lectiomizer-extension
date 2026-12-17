> Historical comparison against upstream 2.4.5, recorded on 15 December 2026. The current personal build is based on 2.4.6. See [verification](VERIFICATION.md) for current checks.

# Test comparison with upstream 2.4.5

Measured on 15 December 2026 on Marcus Computer. Upstream is `12f55a74753ada437e26230bb402260fdd5cab3a`. The fork is the integration branch based on PR #3 at `81b11143cb9c45c2b079257fa0b22b190de4061e` with upstream merged and the journal removed.

## Results

| Suite | Passed | Failed | Pending | Test files |
| --- | ---: | ---: | ---: | ---: |
| Upstream application | 699 | 0 | 0 | 78 |
| Integration application | 973 | 0 | 0 | 102 |
| Integration worker | 83 | 0 | 0 | 9 |

The first upstream run timed out in the mobile initialization beforeAll hook while the integration suite was also running. The table uses the subsequent isolated upstream rerun. A timeout is a test-run observation and does not establish a product defect. The worker suite is separate from the application suite.

## Distribution by topic

Counts below group whole files by filename for orientation. They are not line or branch coverage percentages, and the groups contain tests of varying depth.

| Topic | Upstream cases | Integration cases |
| --- | ---: | ---: |
| Assignments, identity and stored data | 30 | 230 |
| Assistant and integrations | 30 | 44 |
| Mobile | 132 | 140 |
| Other application behavior | 405 | 406 |
| Schedule, readers and synchronization | 102 | 153 |

## File-level comparison

Compared files in the application suite. Added 24, modified 14, unchanged 64, removed 0. Counts include any pending cases reported by Vitest. Modified means the file differs from upstream, including fixture-path changes.

| Test file | Upstream | Integration | Change |
| --- | ---: | ---: | --- |
| `tests/absence-calc.test.ts` | 14 | 14 | Unchanged |
| `tests/absence-cause.test.ts` | 3 | 3 | Unchanged |
| `tests/absence-utils.test.ts` | 2 | 2 | Unchanged |
| `tests/agent-tools.test.ts` | 8 | 8 | Modified |
| `tests/agent.test.ts` | 8 | 8 | Unchanged |
| `tests/appointments.test.ts` | 7 | 7 | Unchanged |
| `tests/assignment-deadline.test.ts` | — | 2 | Added |
| `tests/assignment-status-safety.test.ts` | — | 1 | Added |
| `tests/assignments-calendar.test.ts` | 4 | 4 | Unchanged |
| `tests/assignments-model.test.ts` | 8 | 8 | Modified |
| `tests/book-assistant.test.ts` | 5 | 5 | Modified |
| `tests/book-summary.test.ts` | 1 | 1 | Modified |
| `tests/calendar-failure-boundaries.test.ts` | — | 28 | Added |
| `tests/completions.test.ts` | 39 | 39 | Unchanged |
| `tests/device-account-isolation.test.ts` | — | 9 | Added |
| `tests/documents.test.ts` | 19 | 19 | Unchanged |
| `tests/exam-pack.test.ts` | 7 | 7 | Unchanged |
| `tests/extension-session-gate.test.ts` | 6 | 6 | Unchanged |
| `tests/feed-upload-contract.test.ts` | — | 14 | Added |
| `tests/feedback.test.ts` | 13 | 13 | Unchanged |
| `tests/fixture-isolation.test.ts` | — | 1 | Added |
| `tests/grades-simulator.test.ts` | 27 | 27 | Unchanged |
| `tests/grades-utils.test.ts` | 4 | 4 | Unchanged |
| `tests/groups.test.ts` | 10 | 10 | Unchanged |
| `tests/guest-login-choice.test.tsx` | — | 1 | Added |
| `tests/guest.test.ts` | — | 28 | Added |
| `tests/hand-in-card.test.tsx` | — | 3 | Added |
| `tests/hold-picker.test.ts` | 1 | 1 | Unchanged |
| `tests/home-lessons.test.ts` | 5 | 5 | Unchanged |
| `tests/home-overview.test.ts` | 6 | 6 | Unchanged |
| `tests/homework-todos.test.ts` | 6 | 6 | Unchanged |
| `tests/homework.test.ts` | 6 | 6 | Unchanged |
| `tests/ibog-links.test.ts` | 6 | 6 | Unchanged |
| `tests/ibog-video.test.ts` | 3 | 3 | Unchanged |
| `tests/ibog.test.ts` | 15 | 15 | Unchanged |
| `tests/install-ping.test.ts` | 4 | 4 | Unchanged |
| `tests/lectio-media.test.ts` | 2 | 2 | Unchanged |
| `tests/lectio-query-transitions.test.tsx` | — | 12 | Added |
| `tests/lesson-utils.test.ts` | 3 | 3 | Unchanged |
| `tests/link-embeds.test.ts` | 6 | 6 | Unchanged |
| `tests/mcp-bridge-consent.test.ts` | — | 5 | Added |
| `tests/mcp-bridge.test.ts` | 2 | 2 | Unchanged |
| `tests/mcp-server.test.ts` | 6 | 6 | Unchanged |
| `tests/message-attachments.test.ts` | 4 | 4 | Unchanged |
| `tests/message-edit.test.ts` | 6 | 6 | Unchanged |
| `tests/message-recipients-files.test.ts` | 5 | 5 | Unchanged |
| `tests/messages-bbcode.test.ts` | 11 | 11 | Unchanged |
| `tests/messages-local.test.ts` | 14 | 14 | Unchanged |
| `tests/messages-model.test.ts` | 6 | 6 | Unchanged |
| `tests/mobile-ext.test.ts` | 11 | 11 | Unchanged |
| `tests/mobile-http.test.ts` | 26 | 27 | Modified |
| `tests/mobile-init.test.ts` | 33 | 33 | Modified |
| `tests/mobile-session-gate.test.ts` | 7 | 13 | Modified |
| `tests/mobile-storage-commit.test.ts` | — | 1 | Added |
| `tests/mobile-storage.test.ts` | 15 | 15 | Modified |
| `tests/mobile-tabs.test.ts` | 21 | 21 | Unchanged |
| `tests/mobile-urls.test.ts` | 19 | 19 | Unchanged |
| `tests/offline-owner.test.ts` | — | 2 | Added |
| `tests/offline-storage-contract.test.ts` | — | 19 | Added |
| `tests/offline.test.ts` | 7 | 7 | Modified |
| `tests/page-lock-interleavings.test.ts` | — | 24 | Added |
| `tests/page-lock.test.ts` | 5 | 5 | Unchanged |
| `tests/people-favorites.test.ts` | 4 | 4 | Unchanged |
| `tests/people-rooms.test.ts` | 14 | 14 | Unchanged |
| `tests/person-lookup.test.ts` | 3 | 3 | Unchanged |
| `tests/person.test.ts` | 4 | 4 | Unchanged |
| `tests/personal-device-storage.test.ts` | — | 9 | Added |
| `tests/personal-lectio-boundary.test.ts` | — | 2 | Added |
| `tests/personal-session-view.test.tsx` | — | 7 | Added |
| `tests/photo-cache.test.ts` | 4 | 4 | Unchanged |
| `tests/photos.test.ts` | 3 | 3 | Unchanged |
| `tests/popup.test.ts` | 5 | 5 | Unchanged |
| `tests/questionnaire-filter.test.ts` | 8 | 8 | Unchanged |
| `tests/questionnaire-results.test.ts` | 13 | 13 | Unchanged |
| `tests/questionnaire.test.ts` | 13 | 13 | Unchanged |
| `tests/rate.test.ts` | 3 | 3 | Unchanged |
| `tests/ratings-provider-contract.test.ts` | — | 9 | Added |
| `tests/readers.test.ts` | 6 | 6 | Modified |
| `tests/room.test.ts` | 3 | 3 | Unchanged |
| `tests/rooms-render.test.ts` | 1 | 1 | Modified |
| `tests/schedule-completeness.test.ts` | — | 4 | Added |
| `tests/schedule-free-time.test.ts` | 14 | 14 | Unchanged |
| `tests/schedule-ics.test.ts` | 8 | 8 | Unchanged |
| `tests/schedule-layout.test.ts` | 9 | 9 | Unchanged |
| `tests/schedule-shortcuts.test.tsx` | — | 2 | Added |
| `tests/student-identity.test.ts` | — | 21 | Added |
| `tests/studienet.test.ts` | 7 | 7 | Unchanged |
| `tests/study.test.ts` | 24 | 24 | Unchanged |
| `tests/submission.test.ts` | — | 51 | Added |
| `tests/sync-check-coordination.test.ts` | — | 3 | Added |
| `tests/sync-deadlines.test.ts` | 5 | 5 | Unchanged |
| `tests/sync-feed.test.ts` | 6 | 6 | Unchanged |
| `tests/sync-notices.test.ts` | 14 | 14 | Modified |
| `tests/sync.test.ts` | 9 | 9 | Modified |
| `tests/takeover.test.ts` | 20 | 20 | Unchanged |
| `tests/teacher-votes.test.ts` | 4 | 4 | Unchanged |
| `tests/teams-study.test.ts` | 11 | 11 | Unchanged |
| `tests/teams-subjects.test.ts` | 5 | 5 | Unchanged |
| `tests/teams.test.ts` | 6 | 6 | Unchanged |
| `tests/term.test.ts` | 10 | 10 | Modified |
| `tests/whatsnew.test.ts` | 3 | 3 | Unchanged |
| `tests/wrapped-stats.test.ts` | 14 | 14 | Unchanged |

## What the extra tests cover

- Submission checks exercise exact document receipts, lost responses, interrupted requests, changing student context and same-instance duplicate suppression. A module restart test confirms the uncertainty flag is no longer present after restart. There is no persistent submission journal.
- Schedule tests exercise keyboard focus inside the actual calendar, handled events, editable controls and normal shortcuts. Reader tests distinguish unreadable bricks from explicitly marked notes and readable unlinked lessons.
- Offline ownership tests cover unknown owners and legacy indexes. Mobile storage tests check failed writes do not publish a new cached value. Existing mobile HTTP tests distinguish safe read fallback from ambiguous writes.
- Fixture isolation tests generate test data in a temporary directory and verify a captured fixture index remains untouched. Sync coordination tests cover a forced check following a skipped automatic check.
- The existing fork adds account and session transition, guest mode, mobile session, calendar, assistant and worker contract tests beyond the upstream suite. The file inventory shows where those tests live.

## Verification and limits

Both application installations and the integration worker installation used npm ci. Integration type-check, full application suite, Chrome and Firefox builds, mobile web build, worker type-check, worker tests and worker build passed. The packaged Chromium smoke used synthetic responses. No live student account or native Android/iOS device was exercised. A clean run does not establish line coverage or release readiness.

Run the application checks with `npm run typecheck`, `npm test`, `npm run build`, `npm run build:firefox`, `npm run build:mobile`, and `node scripts/smoke-submission-chromium.mjs`. In `server`, run `npm run typecheck`, `npm test` and `npm run build`.


## Windows checkout reconciliation

The older Windows checkout contained 21 modified tracked files. The integration keeps the newer implementations where they already cover the same behavior and adds focused regression tests for the remaining differences.

| Local change | Integration treatment and verification |
| --- | --- |
| Test fixture generation, ignore rules and fixture-path tests | Keep `fixtures-test` separate from captured pages. `fixture-isolation.test.ts` runs the generator in a temporary directory and checks the captured index is unchanged. |
| Schedule reader and demo note | Reject unreadable lesson bricks even without a link. Explicitly marked day notes remain separate. `schedule-completeness.test.ts` covers both cases and readable unlinked lessons. |
| Offline owner handling | Reject unknown owners in the save plan and discard legacy entries without a proven owner. `offline-owner.test.ts` and `offline.test.ts` cover these paths. |
| Query ownership and account changes | Keep the current lease and page-owner checks. `lectio-query-transitions.test.tsx` and `device-account-isolation.test.ts` cover transitions. |
| Concurrent synchronization | Keep the current forced-check behavior. `sync-check-coordination.test.ts` covers overlapping checks and a forced check following a skipped automatic check. |
| Mobile HTTP and storage | Keep safe read fallback and prevent automatic replay of ambiguous writes. `mobile-http.test.ts` and `mobile-storage-commit.test.ts` cover failure handling. |
| Worker opt-out entry point | Keep the existing error handling. The worker's `test/optout.test.ts` checks invalid input and missing configuration. |

The old checkout remains intact. Its changes were reconciled by behavior and tests, without applying the old patch wholesale.

## Submission behavior after restart

The application keeps an uncertain submission in memory for the current app instance. It blocks another attempt in that instance and directs the student to official Lectio. Restarting or reloading the app clears the warning. No file or warning marker is persisted for recovery. The student must check the official assignment before trying again. There is no automatic resend.

## Temporary account-check failures

The final review added nine cases for HTTP failures during the live account check. Temporary service failures stop the operation while preserving the current account state. Explicit login rejection still invalidates it. The next successful check can proceed without re-enrollment.
