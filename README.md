# Fresh Kart

## Vercel Full-Stack Deployment (Frontend + Serverless Backend)

1. Import this repository in Vercel.
2. Leave **Framework Preset** on `Other`.
3. Set **Root Directory** to the repository root (`.` or leave it blank); it must be a directory, not `index.html`.
4. Leave **Build Command** blank. `vercel.json` serves `frontend/` as the static output directory and routes `/api/:path*` to the Express serverless entrypoint at `api/index.js`.
5. In Vercel **Project Settings → Environment Variables**, add:
   - `MONGO_URI`: MongoDB Atlas driver URI for the `freshkart` database (URL-encode special characters in the database password).
   - `ADMIN_PASSWORD`: unique owner password, at least 10 characters (16+ recommended).
   - `ADMIN_SESSION_SECRET`: random secret with at least 32 bytes (generate locally with `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"`).
   - `ADMIN_EMAIL` *(optional)*: defaults to `freshkartranchi@gmail.com`.
   - `GOOGLE_SHEET_WEBHOOK_URL` *(optional)*: private Google Apps Script web-app deployment URL.
   - `CORS_ORIGIN` *(optional)*: comma-separated allowed origins if needed externally.
6. In **MongoDB Atlas → Network Access**, allow access from Vercel serverless functions (e.g. `0.0.0.0/0`), otherwise API calls will fail with `503 Database is temporarily unavailable`.
7. Deploy. Both the frontend and `/api/*` backend run on the same Vercel domain with zero CORS configuration needed.

## Admin Login & Environment Variables

Do not add real passwords or secrets to `.env.example`, GitHub, or frontend files. Configure these environment variables in Vercel (or locally in `.env`):

- `MONGO_URI`: MongoDB Atlas driver URI for the `freshkart` database.
- `ADMIN_PASSWORD`: unique owner password, at least 10 characters (16+ recommended). There is deliberately no built-in default password in production.
- `ADMIN_SESSION_SECRET`: random secret of at least 32 bytes; changing it invalidates existing admin sessions.
- `GOOGLE_SHEET_WEBHOOK_URL`: optional private Google Apps Script web-app deployment URL. Leave empty to disable Sheets sync.
- `CORS_ORIGIN`: optional comma-separated allowed origins when restricting CORS.

The API disables caching on all `/api` responses. MongoDB is the source of truth for products, categories, locations, testimonials, store settings, stock, orders, and delivery slots; the frontend does not persist catalog/store records in local storage. If Atlas is unavailable, `/api/health` reports `db: "disconnected"` and database operations return `503` instead of displaying stale or dummy data.

Admin login accepts the owner email (case-insensitive) and `ADMIN_PASSWORD`. It returns a signed token that expires after eight hours. Login and protected data operations require `ADMIN_PASSWORD` and `ADMIN_SESSION_SECRET` to be configured.

## Google Sheets order sync

1. Open a Google Sheet and select **Extensions → Apps Script**.
2. Paste the contents of [`backend/google-apps-script/Code.gs`](backend/google-apps-script/Code.gs) and save.
3. In Apps Script, choose **Deploy → New deployment → Web app**, execute as your account, and allow access to anyone. Keep the resulting URL private; it grants write access to this sheet.
4. Set that deployment URL as `GOOGLE_SHEET_WEBHOOK_URL` on Render and redeploy.

New orders and admin order/status updates are posted asynchronously. A webhook timeout or error is logged and does not undo or fail the MongoDB order operation. The script upserts by order ID in the `Orders` tab and maintains a formula-driven `Monthly Summary`. Revenue and delivery/operational expenses include delivered orders only; net profit is revenue minus those expenses.

