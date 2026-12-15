# Fresh Kart

## Vercel Deployment

1. Import this repository in Vercel.
2. Leave Framework Preset on "Other".
3. Set Root Directory to the repository root (`.` or leave it blank); it must be a directory, not `index.html`.
4. Leave Build Command blank. The static output directory is `frontend`, configured in `vercel.json`.
5. Deploy. Vercel serves `frontend/index.html` and proxies `/api/:path*` to `https://fresh-kart-barj.onrender.com/api/:path*` through `vercel.json` (update that destination URL if deploying your own Render backend).

No frontend environment variables are required. The backend API URL is configured by the rewrite in `vercel.json`.

## Render Admin Login

Set these environment variables in the Render service, then restart the service:

- `ADMIN_PASSWORD`: a unique password with at least 10 characters
- `ADMIN_SESSION_SECRET`: a random secret with at least 32 characters

Generate a session secret locally with:

```sh
node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
```

Use the Render dashboard's Environment tab. Do not add real passwords or secrets to `.env.example`, GitHub, or frontend files.

## Render Environment

Configure these variables on the Render backend service (not in Vercel):

- `MONGO_URI`: MongoDB Atlas driver URI for the `freshkart` database. URL-encode special characters in the database password and configure Atlas Network Access for the Render service.
- `ADMIN_PASSWORD`: unique owner password, at least 10 characters (16+ recommended). There is deliberately no built-in default password in production.
- `ADMIN_SESSION_SECRET`: generate a random secret with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. It must be at least 32 bytes; changing it invalidates existing admin sessions.
- `GOOGLE_SHEET_WEBHOOK_URL`: optional private Google Apps Script web-app deployment URL. Leave empty to disable Sheets sync.
- `CORS_ORIGIN`: optional comma-separated allowed origins when restricting CORS (e.g. `https://your-frontend.vercel.app`).

The API disables caching on all `/api` responses. MongoDB is the source of truth for products, stock, orders, and delivery slots; the frontend does not persist these records in local storage. If Atlas is unavailable, the health endpoint reports the disconnected state and database operations return `503` instead of displaying stale data. Mongoose reconnects after transient disconnects; fatal process errors are logged and the process exits for Render to restart.

Admin login accepts the owner email (case-insensitive) and `ADMIN_PASSWORD`. It returns a signed token that expires after eight hours. Login and protected data operations require the Render environment variables to be configured; do not use a hard-coded password fallback.

## Google Sheets order sync

1. Open a Google Sheet and select **Extensions → Apps Script**.
2. Paste the contents of [`backend/google-apps-script/Code.gs`](backend/google-apps-script/Code.gs) and save.
3. In Apps Script, choose **Deploy → New deployment → Web app**, execute as your account, and allow access to anyone. Keep the resulting URL private; it grants write access to this sheet.
4. Set that deployment URL as `GOOGLE_SHEET_WEBHOOK_URL` on Render and redeploy.

New orders and admin order/status updates are posted asynchronously. A webhook timeout or error is logged and does not undo or fail the MongoDB order operation. The script upserts by order ID in the `Orders` tab and maintains a formula-driven `Monthly Summary`. Revenue and delivery/operational expenses include delivered orders only; net profit is revenue minus those expenses.

