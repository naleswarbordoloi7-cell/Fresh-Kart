# Fresh-Kart 
when any problem occurs 

## Vercel Deployment

1. Import this repository in Vercel.
2. Leave Framework Preset on "Other".
3. Keep the root directory as the repository root.
4. Use `/` as the output directory for static files.
5. Deploy. Vercel serves `index.html` and proxies `/api/*` to the Render backend through `vercel.json`.

No frontend environment variables are required. The backend API URL is configured by the rewrite in `vercel.json`.

