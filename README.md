# Private Video Portal

A small, temporary, access-controlled video portal for a client who needs to share videos with three named viewers and review what each person actually played.

This repository is separate from the TOWEL PRO factory application. The intended public URL can be configured as a subdomain such as `https://watch.towelpro.co.in`; the server and database must be deployed separately from GitHub Pages.

## Scope

- One administrator account.
- Maximum of three active viewer accounts.
- Administrator uploads and organises videos.
- Each video can be assigned to selected viewers.
- Viewers sign in using individual accounts and only see assigned videos.
- Private Cloudflare Stream playback using signed tokens.
- Playback heartbeats, play/pause events and seek detection.
- Per-viewer, per-video unique watched coverage, replays, sessions and last activity.
- CSV report export.
- Viewer access closes at the configured expiry timestamp (maximum 93 days after the configured start).
- Administrator can export reports during a short grace period; then the cleanup job deletes Stream videos and portal records.

## Technology

- React 19 + Vite 8 frontend.
- Node.js 22+ + Fastify 5 API.
- PostgreSQL database.
- Cloudflare Stream for video upload, encoding and private delivery.

## Local development

1. Install Node.js 22.12 or later and PostgreSQL (or create a managed PostgreSQL database).
2. Copy `server/.env.example` to `server/.env`.
3. Set `DATABASE_URL`, `APP_STARTED_AT`, `APP_EXPIRES_AT`, `ADMIN_EMAIL`, `ADMIN_NAME`, and `ADMIN_PASSWORD`.
4. For local development, use `APP_ORIGIN=http://localhost:5173` and `SECURE_COOKIES=false`.
5. Add Cloudflare Stream credentials before testing upload/playback:
   - `CF_ACCOUNT_ID`
   - `CF_API_TOKEN` with Stream Read and Stream Write permissions
   - `CF_CUSTOMER_CODE`
6. Run `npm install`.
7. Run `npm run db:migrate`.
8. Run `npm run admin:create` once to create the administrator.
9. Start the API with `npm run server`.
10. In a second terminal, start the frontend with `npm run dev` and open `http://localhost:5173`.

For a production-style local check, run `npm run build` and then `npm run server`; Fastify serves the built frontend and API from the same origin.

## Deployment notes

GitHub Pages can host static files only. This portal needs a persistent Node.js service and a PostgreSQL database because authentication, permissions, signed playback tokens, viewing events and cleanup must be enforced server-side.

Deploy the repository to a Node-capable host, connect a managed PostgreSQL database, set the production environment variables, then point the chosen subdomain (for example `watch.towelpro.co.in`) to the host using the DNS instructions from that provider. Set `APP_ORIGIN` to the exact HTTPS origin and `SECURE_COOKIES=true`.

Run these deployment commands in order:

```bash
npm install
npm run db:migrate
npm run admin:create
npm run build
npm run server
```

Use a host that keeps the Node process running. The server checks expiry hourly. Also schedule `npm run cleanup` daily with the hosting provider's scheduler so cleanup still runs if the web service is sleeping or restarting.

## Important limits

- The first upload flow uses Cloudflare Stream's basic direct upload endpoint, which supports files up to 200 MB. Files above that need a resumable TUS upload flow.
- Watched sections are inferred from server-received playback heartbeats and seek events. The reporting granularity is approximately 10 seconds; it is not proof that a person was looking at the screen.
- A visible viewer watermark discourages casual sharing, but browsers cannot prevent external screen recording.
- Do not put Cloudflare API credentials or database credentials in frontend code or GitHub Pages environment variables.
- Set the actual launch and expiry dates before deployment. Do not use the example dates without checking the real project window.

See [docs/BUILD_PLAN.md](docs/BUILD_PLAN.md) for the implementation and operating detail.
