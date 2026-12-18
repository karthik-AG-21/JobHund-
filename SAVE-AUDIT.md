# Save audit and demo

Run from the repository root in PowerShell after installing dependencies in both folders.

    cd backend
    npm.cmd run test:saves

The runner compiles Express, starts a temporary MongoDB instance, runs the existing unit and integration suites, runs the focused browser suites and tests the live site on port 3197. It prints a pass/fail table and exits nonzero on failure. The first run needs network access to fetch the MongoDB test binary. Use the same Node version as the project (tested with Node 26), Microsoft Edge and free ports 3196 and 3197. Run the production build and browser tests sequentially. Both use the frontend .next directory. Existing development data is not used. The first two browser suites use simulated APIs. The last uses Next.js, Express, real cookies and MongoDB with synthetic students. Mail and job feeds are test doubles. An intentional HTTP 409 and injected database failure stack traces exercise rollback and error feedback.

For just the live checks after compilation run `node tests/saves.mjs --live-only` from backend. Run `npx tsc --noEmit`, `npm run lint` and `npm run build` in frontend for static and production checks.

## Inventory

Paths below start at /api. Working means the existing action was retained. Fixed includes newly implemented actions. Test labels identify coverage, not a guarantee for every browser, third-party service or combination of failures.

| Screen and control | Method and route | Model and fields | Tests | Status |
|---|---|---|---|---|
| Signup, Create account | POST auth/register | User fullName, email, passwordHash, AuthToken | Auth lifecycle and duplicate | Working |
| Verify address, resend | POST auth/verify-email and auth/resend-verification | User isVerified, verifiedAt, AuthToken usedAt, session cookie | Auth lifecycle | Fixed |
| Login, sign out | POST auth/login and auth/logout | Session cookie and User tokenVersion check | Auth lifecycle | Fixed |
| Forgot and reset password | POST auth/forgot-password and auth/reset-password | AuthToken, User passwordHash and tokenVersion | Auth lifecycle | Working |
| Profile, basic info | PATCH auth/profile | User fullName, headline | API and live reload | Fixed |
| Profile, primary stack | PATCH auth/profile | User primaryStack, secondaryStacks, targetRole, experienceLevel | API and schema | Fixed |
| Profile, skills | GET skills/suggest and PATCH auth/profile | Canonical User skills | Ranked suggestions, aliases, validation, autosave | Fixed |
| Profile, experience | PATCH auth/profile | User experience | API | Fixed |
| Profile, projects | PATCH auth/profile | User projects | API | Fixed |
| Profile, education | PATCH auth/profile | User education | API | Fixed |
| Profile, links | PATCH auth/profile | User links | API and unsafe URL | Fixed |
| Profile, upload or replace | POST auth/profile/resume | User resumeBytes, resumeFile, resume | Parser, API isolation, live reload and browser retry | Working |
| Profile, remove | DELETE auth/profile/resume | Unsets all three resume fields | API and confirmation | Working |
| Profile, alert frequency | PUT notifications/preferences | NotificationPreference frequency only | API partial update | Fixed |
| Notification settings, Save Preferences | PUT notifications/preferences | NotificationPreference email, inApp, frequency, workModes, locations, categories, keywords, experienceTiers | API and live reload | Fixed |
| Push enable and disable | POST and DELETE notifications/subscribe | PushSubscription endpoint, keys, userId, isActive | API and conflicting owner | Fixed |
| Notifications and bell, read | PATCH notifications/:id/read | Notification readAt | API and ownership | Fixed |
| Notifications and bell, mark all | PATCH notifications/read-all | Notification readAt by user | API and isolation | Fixed |
| Digest unsubscribe | GET notifications/unsubscribe?token=... | NotificationPreference email | Signed link and invalid token | Working |
| Jobs, visit list | POST jobs/visited | User lastJobsVisitAt | API | Fixed |
| Job details, open | POST applications/view | Application viewedAt, status and history | API and browser | Fixed |
| Jobs and details, Save / Undo | POST applications/save | Application savedAt, status, statusHistory | API, concurrent and browser | Fixed |
| Jobs and details, Unsave / Undo | DELETE applications/save | Clears Application savedAt and preserves later stages | API and repeat | Fixed |
| Jobs and details, Apply | POST applications/apply-click | Application status, statusHistory, viewedAt | Server gate: resume, primary role, three skills; optional fields do not block | Fixed |
| Did you apply, yes or earlier / not yet / mark not applied | PATCH applications/:jobId | Application status, appliedAt, history. Close dismisses the session prompt only | API status transitions | Fixed |
| Tracker drag, Move to, quick status, Undo | PATCH applications/:jobId | Application status, savedAt, appliedAt, history | API, browser rollback, keyboard and live reload | Fixed |
| Tracker, Save Notes | PATCH applications/:jobId | Application notes | API and live reload | Fixed |
| Tracker, Remove / Undo | DELETE and PATCH applications/:jobId | Application record. Undo recreates current status and notes | API isolation | Fixed |
| Job details, Report broken | POST jobs/:id/report-broken | LinkReport userId, jobId, reason. Threshold triggers link check | API | Working |
| Admin link recheck | POST jobs/admin/links/:id/recheck | Job linkStatus, httpStatus, lastCheckedAt and checkFailures | API and role | Working |
| Admin sync and simulation | POST jobs/sync, jobs/simulate-import | SyncLock, SyncLog, ProviderState, Job, Notification and NotifiedJob | API and role | Fixed |
| Scheduled sync | POST jobs/sync/cron | Same sync records, signed with cron secret | API including bad secret | Fixed |
| Theme, Tracker hint, query and pending application dialog | localStorage, URL and sessionStorage | jobhund_theme, tracker-hint, q, jobhund_pending_apply | Search browser test, others manual | Working |

## Verification boundaries

The API matrix checks valid and invalid requests, authentication, injected collection failures, database snapshots and representative owner isolation. For shared job records it checks administrative authorization. Public account routes use credentials or single-use tokens. Logout clears a cookie and has no database write. No route accepts a student identifier as authority. The suite does not deliver real email or browser push messages. Browser tests start with an authenticated cookie. Real provider outages and real-device permissions need manual testing.

## Manual demo checklist

- [ ] Register a test account, resend verification, verify it, sign out, sign in, request a reset and sign in with the new password. Check the previous session expires.
- [ ] Edit each profile section independently, reload after each and confirm previously saved sections remain. Try an invalid link, then correct and retry.
- [ ] Upload, download and replace a resume. Reject a fake PDF. Verify the previous file survives. Sign in as a second student and check that the first file is unavailable.
- [ ] Save a job, refresh Tracker, move the card, refresh, save a note and refresh again. Try leaving with unsaved notes. Use Undo, Remove and Undo.
- [ ] Simulate an offline move. Verify rollback and retry online. Save and unsave an applied job and verify its stage stays intact.
- [ ] Remove each required item (resume, primary role, or skills) and try Apply. Complete the inline checklist, verify optional fields never block, apply, return from the posting and test both confirmation answers on separate attempts.
- [ ] Save alerts, refresh, change frequency in Profile and verify filters remain. Enable and disable push on a configured browser. Mark one and then all notifications read. Check the other student's unread count.
- [ ] Report a broken link twice. Confirm one report per student and job. Recheck from an admin account. Run simulation only in a development database.
- [ ] Toggle theme, dismiss the drag hint, search and refresh. Check all three persist.
