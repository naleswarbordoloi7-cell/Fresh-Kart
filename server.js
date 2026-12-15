require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const mongoose = require('mongoose');

const { PORT, HOST } = require('./backend/config');
const { initDatabase, isDatabaseReady } = require('./backend/db');
const publicRoutes = require('./backend/routes/public');
const adminRoutes = require('./backend/routes/admin');

const app = express();

app.use(cors());
app.use(express.json({ limit: '2mb' }));

// Disable caching on API routes so every device always sees live database state
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
});

app.use('/api', (req, res, next) => {
  if (req.path === '/health' || req.path === '/admin/login' || isDatabaseReady()) return next();
  res.status(503).json({ success: false, message: 'Database is temporarily unavailable. Please retry shortly.' });
});

// API Routes
app.use('/api', publicRoutes);
app.use('/api/admin', adminRoutes);

// Static Frontend Assets (index.html, /css, /js)
app.get('/favicon.ico', (req, res) => res.status(204).end());
app.use('/css', express.static(path.join(__dirname, 'css')));
app.use('/js', express.static(path.join(__dirname, 'js')));
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

const RETRY_DELAY_MS = 5000;
let retryTimer = null;

mongoose.connection.on('connected', () => {
  console.log('MongoDB Atlas connected');
});
mongoose.connection.on('disconnected', () => {
  console.warn('MongoDB Atlas disconnected; waiting for reconnection');
});
mongoose.connection.on('error', (err) => {
  console.error('MongoDB connection error:', err.message);
});

async function connectDatabase() {
  if (!(process.env.MONGO_URI || '').trim()) {
    console.error('MongoDB initialization skipped: MONGO_URI is not configured.');
    return;
  }

  try {
    await initDatabase();
  } catch (err) {
    console.error(`MongoDB initialization failed; retrying in ${RETRY_DELAY_MS / 1000}s:`, err.message);
    if (!retryTimer) {
      retryTimer = setTimeout(() => {
        retryTimer = null;
        connectDatabase();
      }, RETRY_DELAY_MS);
      retryTimer.unref();
    }
  }
}

app.listen(PORT, HOST, () => {
  console.log(`Fresh Kart Server running at http://localhost:${PORT}`);
  connectDatabase();
});
