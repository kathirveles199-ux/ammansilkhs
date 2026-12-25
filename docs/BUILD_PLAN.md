# Private Video Portal — Build and Operating Plan

## 1. Business requirement

A temporary video portal for one administrator and no more than three active viewers. The portal is available for a maximum of 93 days from its configured start date. The administrator controls video access and needs evidence of which parts of each video each viewer played.

This is a separate tool. It must not reuse TOWEL PRO factory logins, people records or production tables.

## 2. Roles and permissions

### Administrator
- Uploads a video and gives it a title and optional description.
- Creates, deactivates and reactivates viewer accounts.
- Assigns each video to any subset of the active viewers.
- Sees video processing status.
- Reviews per-viewer and per-video playback reports.
- Exports a CSV before the retention window ends.
- Deletes an individual video.

### Viewer
- Signs in with an individual email and password.
- Sees only assigned videos that are ready.
- Plays and resumes assigned videos.
- Cannot list or request another viewer's videos or reports.

The API enforces role checks and video assignments. Hiding a screen or button in React is not considered access control.

## 3. Core workflows

### Video upload
1. Administrator enters a title, optional description and selects a video.
2. Server requests a one-time Cloudflare Stream direct-upload URL.
3. The direct-upload request marks the video as requiring signed URLs and restricts allowed playback origins before the file is uploaded.
4. Browser uploads the file directly to Stream; the Cloudflare API token never reaches the browser.
5. Server confirms private settings and records the video as processing.
6. The admin refreshes the library; the API checks Stream readiness and marks the video ready.

The current basic direct-upload flow supports up to 200 MB. Use TUS for larger or interruption-prone uploads.

### Viewer access
1. Administrator creates up to three active accounts.
2. Administrator selects which viewers can watch each ready video.
3. Viewer signs in.
4. Viewer library endpoint returns only assigned, ready videos.
5. When a viewer presses Play, the API checks the assignment and status again, creates a one-hour signed token and opens a new playback session.
6. The raw Cloudflare video UID is not exposed as a public playback URL.

### Playback and tracking
- Cloudflare Stream's player SDK is loaded inside the video page.
- The client reports play, pause, seeking, seeked, ended and visibility events.
- A heartbeat is sent every 10 seconds while the player page is open.
- The API checks the previous server-side session state before recording a watched interval.
- A seek jump is not counted as watched time. Intervals only count when media-time movement is plausible for the elapsed wall time and playback rate.
- Reports merge overlapping intervals. Replaying an already watched section increases total tracked playback but does not increase unique coverage.

## 4. Reporting definitions

| Metric | Definition |
|---|---|
| Unique watched time | Union of confirmed watched intervals; overlaps are merged |
| Total tracked time | Sum of confirmed interval lengths, including repeated playback |
| Completion | Unique watched time divided by the video's encoded duration |
| Sessions | Number of playback sessions opened by that viewer |
| Last activity | Timestamp of the latest recorded player event |
| Watched timeline | Merged intervals displayed against the full video duration |

The timeline has approximately 10-second sampling granularity. Browser telemetry can be interrupted by network loss, browser closure, sleep or SDK failure. It is useful viewing evidence, not forensic proof of attention or identity at the screen.

## 5. Security controls

- Passwords are hashed with scrypt and a per-password random salt.
- Login sessions use random tokens stored only as SHA-256 hashes in PostgreSQL.
- Session cookies are HttpOnly, SameSite=Strict and Secure in production.
- Mutating API calls require the configured application Origin when an Origin header is supplied.
- Admin-only endpoints enforce roles on the server.
- Viewer video listing and signed-token creation both enforce video assignment.
- Cloudflare Stream videos require signed URLs from the moment the upload URL is created.
- Stream API credentials remain on the server.
- API responses use no-store caching and baseline security headers.
- Watermark overlays show the signed-in viewer's name and email while the video is displayed. This is a deterrent, not copy protection.

## 6. Temporary lifecycle and deletion

Configure both `APP_STARTED_AT` and `APP_EXPIRES_AT`. The server refuses a configured expiry more than 93 days after the start.

At the expiry timestamp:
- Viewer login and viewing stop.
- Administrator can still sign in and export reports during `CLEANUP_GRACE_DAYS` (default: 7).
- Administrative changes are disabled.

After the grace period:
- Cloudflare Stream video assets are deleted.
- Viewer accounts, access assignments, sessions, playback events and watch intervals are deleted from PostgreSQL.
- Cleanup runs hourly in the web process and can also be invoked with `npm run cleanup`.

A daily host-level scheduled command is recommended. If Cloudflare deletion fails for a video, the database is retained so cleanup can be retried rather than losing the UID needed for deletion.

## 7. Environment variables

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `APP_ORIGIN` | Exact public web origin, without a trailing slash |
| `APP_STARTED_AT` | ISO-8601 deployment start timestamp |
| `APP_EXPIRES_AT` | ISO-8601 expiry, at most 93 days after start |
| `CLEANUP_GRACE_DAYS` | Admin report-export window after expiry |
| `SECURE_COOKIES` | Must be `true` on HTTPS production |
| `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` | One-time administrator bootstrap |
| `CF_ACCOUNT_ID` | Cloudflare account identifier |
| `CF_API_TOKEN` | Server-only token with Stream Read and Stream Write permissions |
| `CF_CUSTOMER_CODE` | Cloudflare Stream customer code |
| `MAX_UPLOAD_DURATION_SECONDS` | Maximum permitted duration per upload |
| `MAX_UPLOAD_BYTES` | Client-side file-size ceiling for the basic upload flow |

Keep `server/.env` out of Git. Remove the bootstrap password from the deployment environment after the administrator is created.

## 8. Deployment checklist

- [ ] Create PostgreSQL database.
- [ ] Create Cloudflare API token with Stream Read and Stream Write permissions.
- [ ] Confirm Cloudflare Stream is enabled and identify account ID and customer code.
- [ ] Set launch and expiry timestamps.
- [ ] Deploy Node service and set environment variables.
- [ ] Run migrations and create administrator.
- [ ] Build frontend and verify the app is served from the same origin as the API.
- [ ] Point the chosen subdomain (for example `watch.towelpro.co.in`) to the Node service.
- [ ] Verify viewer login, wrong-account denial, unassigned-video denial and deactivation.
- [ ] Upload a private test video and verify the raw UID is not playable without a signed token.
- [ ] Test playback, pause, resume, seek detection, unique watched coverage and CSV export.
- [ ] Verify viewer access is blocked at expiry and the data purge runs after the grace period.
- [ ] Confirm scheduled cleanup is configured on the hosting provider.
