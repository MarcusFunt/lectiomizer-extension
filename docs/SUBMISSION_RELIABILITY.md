# Assignment submission reliability

Keep official Lectio one click away. Verify the signed-in student and retrieve the exact live assignment before each stage. Uploading a file is not submitting it. Issue the final postback once, then read the live assignment separately and require a new timeline link for the exact document ID before showing success. No status, filename match, cached page, or HTTP response alone is a receipt. A failure after the final request starts is ambiguous: block a re-send in the same instance and send the user to official Lectio to check before trying again. Do not persist the file or comment. Record the pending attempt before sending the final form; if that storage write fails, do not send the final form. The current supported direct workflow is for one student and one file; group and deadline-critical use should retain the official handoff.

Validate with synthetic assignment pages and failure injection: account changes, timeout after commit, an existing same-name file, wrong destination or assignment, and missing evidence. Real Lectio markup and the native login/upload path require a non-graded live pilot; never submit user schoolwork while testing.

## Current boundaries
- The status classifier rejects negative labels such as "Ikke afleveret"; an existing delivered badge does not prove a new revision was uploaded.
- Deadline instants are interpreted in Europe/Copenhagen. Date-only, invalid and DST-ambiguous values are not converted to fabricated times. The detail page shows Danish time explicitly.
- No write queue, background retry, or success inferred from server status. A failed stage before final POST may leave an unattached uploaded document in Lectio. If the final result is uncertain, use the official link and check the exact file and official status before resubmitting. On a remembered installation, a minimal pending marker (document reference and timestamp, under the verified owner and assignment) survives a restart. No file, filename or comment is saved. The app will not send another final form until it independently sees a receipt. Use the read-only Tjek status igen action or open official Lectio; the app never replays the write. Web Locks protect simultaneous attempts when available; other app instances or official Lectio do not share that lock.
- The receipt indicates the exact file was found in the assignment history, not that it was on time, accepted by a teacher, or delivered through another system. Group submissions, comments without files, and exam portals such as Netprøver use the official interface.
- Test with disposable synthetic identities and uploads first. Before time-sensitive use, validate on a teacher-approved, non-graded assignment: fresh login and reauth, one genuine small file, one resubmission with the same filename but different contents, and compare the file and timestamp in official Lectio. Repeat on each client you will use. Do not use a real deadline as the first pilot.

## Repeat the synthetic checks
- npm run typecheck
- npm test
- npm run build
- node scripts/smoke-submission-chromium.mjs
- npm run build:firefox
- npm run build:mobile

The Chrome smoke test uses a new profile, blocks normal network resolution, and serves only synthetic assignment responses. It drives the packaged extension through the file picker control and the official-link fallback, not a real account.

## Upstream integration
The extension serializes credentialed requests through response headers to let Lectio rotate its session cookie before the next request. If a submission stage times out, the UI stops waiting without unlocking or retrying the underlying request. A timed-out final write stays unconfirmed unless the independent read finds its exact file.
Normal iBog links and reading remain available. Book-page AI tools and summaries are disabled by default in the personal build; only explicitly building with VITE_ENABLE_IBOG_ASSISTANT=true enables them.
