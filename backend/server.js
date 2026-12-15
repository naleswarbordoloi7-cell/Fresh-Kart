require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const mongoose = require('mongoose');

const { PORT, HOST } = require('./config');
const { initDatabase, isDatabaseReady } = require('./db');
const publicRoutes = require('./routes/public');
const adminRoutes = require('./routes/admin');

const app = express();
app.set('trust proxy', 1);

const isPlaceholderSecret = value =>
  !value || /^<[^>]+>$/.test(value);

const adminPassword = (process.env.ADMIN_PASSWORD || '').trim();
const adminSessionSecret = (process.env.ADMIN_SESSION_SECRET || '').trim();

if (isPlaceholderSecret(adminPassword) || Buffer.byteLength(adminPassword) < 10) {
  console.error('ADMIN_PASSWORD is missing or too short. Secure admin login is disabled.');
}
if (isPlaceholderSecret(adminSessionSecret) || Buffer.byteLength(adminSessionSecret) < 32) {
  console.error('ADMIN_SESSION_SECRET is missing or too short. Secure admin login is disabled.');
}

const rawCorsOrigin = (process.env.CORS_ORIGIN || '').trim();
const allowedOrigins = rawCorsOrigin
  ? rawCorsOrigin.split(',').map(origin => origin.trim()).filter(Boolean)
  : [];

const corsOptions = allowedOrigins.length > 0 && !allowedOrigins.includes('*')
  ? {
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      }
    }
  : undefined;

app.use(cors(corsOptions));
app.use(express.json({ limit: '2mb' }));

// Disable caching on API routes so every device always sees live database state
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
});

app.use('/api', async (req, res, next) => {
  if (!isDatabaseReady() && (process.env.MONGO_URI || '').trim()) {
    try {
      await initDatabase();
    } catch (err) {
      console.error('Database initialization failed:', err.message);
    }
  }
  if (req.path === '/health' || req.path === '/admin/login' || isDatabaseReady()) return next();
  return res.status(503).json({ success: false, message: 'Database is temporarily unavailable. Please retry shortly.' });
});

// API Routes
app.use('/api', publicRoutes);
app.use('/api/admin', adminRoutes);

// Static Frontend Assets (served by Vercel CDN when deployed on Vercel)
if (!process.env.VERCEL) {
  const frontendDir = path.join(__dirname, '..', 'frontend');
  app.get('/favicon.ico', (req, res) => res.status(204).end());
  app.use('/css', express.static(path.join(frontendDir, 'css')));
  app.use('/js', express.static(path.join(frontendDir, 'js')));
  app.get('/', (req, res) => {
    res.sendFile(path.join(frontendDir, 'index.html'));
  });
}

app.use((err, req, res, next) => {
  console.error('Unhandled Express error:', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ success: false, message: 'Internal server error.' });
});

const isStandaloneServer = require.main === module && !process.env.VERCEL;
const RETRY_DELAY_MS = 5000;
let retryTimer = null;
let server;

function scheduleDatabaseReconnect() {
  if (!isStandaloneServer || retryTimer || !(process.env.MONGO_URI || '').trim()) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    connectDatabase();
  }, RETRY_DELAY_MS);
  retryTimer.unref();
}

mongoose.connection.on('connected', () => {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  console.log('MongoDB Atlas connected');
});
mongoose.connection.on('disconnected', () => {
  console.warn('MongoDB Atlas disconnected; waiting for reconnection');
  scheduleDatabaseReconnect();
});
mongoose.connection.on('error', (err) => {
  console.error('MongoDB connection error:', err.message);
});

async function connectDatabase() {
  try {
    await initDatabase();
  } catch (err) {
    console.error(`MongoDB initialization failed; retrying in ${RETRY_DELAY_MS / 1000}s:`, err.message);
    scheduleDatabaseReconnect();
  }
}

function handleFatalProcessError(source, error) {
  console.error(`${source}; shutting down for clean restart:`, error);
  if (!server || !server.listening) {
    process.exit(1);
    return;
  }

  const forceExitTimer = setTimeout(() => process.exit(1), 10000);
  server.close(() => {
    clearTimeout(forceExitTimer);
    process.exit(1);
  });
}

if (isStandaloneServer) {
  process.on('uncaughtException', error => handleFatalProcessError('Uncaught exception', error));
  process.on('unhandledRejection', reason => {
    const error = reason instanceof Error ? reason : new Error(String(reason));
    handleFatalProcessError('Unhandled promise rejection', error);
  });

  server = app.listen(PORT, HOST, () => {
    console.log(`Fresh Kart Server running at http://localhost:${PORT}`);
    connectDatabase();
  });
}

module.exports = app;
