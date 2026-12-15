# Fresh-Kart 
when any problem occurs 

## Vercel Deployment

1. Import this repository in Vercel.
2. Leave Framework Preset on "Other".
3. Set Root Directory to the repository root (`.` or leave it blank); it must be a directory, not `index.html`.
4. Leave Build Command blank. The static output directory is the repository root (`.`), configured in `vercel.json`.
5. Deploy. Vercel serves `index.html` and proxies `/api/*` to the Render backend through `vercel.json`.

No frontend environment variables are required. The backend API URL is configured by the rewrite in `vercel.json`.

## Backend Environment

Set `MONGO_URI`, `ADMIN_PASSWORD`, and `ADMIN_SESSION_SECRET` in the backend host's environment (for example, Render). `MONGO_URI` should be the MongoDB Atlas driver URI for the `freshkart` database; URL-encode any special characters in the database password. Use a unique admin password with at least 10 characters (16+ is recommended). Generate the separate session secret with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Configure Atlas Network Access to allow the backend host's outbound IP addresses.

The HTTP server remains available while Atlas is unreachable; `/api/health` reports the database state, and data APIs return `503` until MongoDB is ready. The backend retries an initial connection failure and uses MongoDB as the source of truth for products and delivery slots; clients do not display cached product or slot data when the backend is offline. Product and slot documents accept additional JSON fields while their core fields and order calculations remain validated by the application.

Admin password login does not require MongoDB, but all admin data changes still require the database. Login sessions are signed and expire after eight hours. Keep both admin secrets out of Git; rotating `ADMIN_SESSION_SECRET` invalidates existing sessions. Admin users must sign in again after this password-login update.

