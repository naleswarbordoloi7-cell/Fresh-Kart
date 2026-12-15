const app = require('../backend/server');

function normalizeVercelRequestUrl(req) {
  const parsed = new URL(req.url || '/api', 'http://localhost');
  const forwardedPath = parsed.searchParams.get('__fk_path');
  parsed.searchParams.delete('__fk_path');

  const pathname = (
    parsed.pathname === '/api/index.js' ||
    parsed.pathname === '/api/index' ||
    parsed.pathname === '/api'
  )
    ? `/api${forwardedPath ? `/${String(forwardedPath).replace(/^\/+/, '')}` : ''}`
    : parsed.pathname;

  const query = parsed.searchParams.toString();
  req.url = query ? `${pathname}?${query}` : pathname;
}

module.exports = (req, res) => {
  normalizeVercelRequestUrl(req);
  return app(req, res);
};
