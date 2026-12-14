require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const { PORT, HOST } = require('./backend/config');
const { USE_POSTGRES, initDatabase } = require('./backend/db');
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

initDatabase()
  .then(() => {
    app.listen(PORT, HOST, () => {
      const mode = USE_POSTGRES ? 'Supabase PostgreSQL' : 'Local SQLite';
      console.log(`Fresh Kart Server (${mode}) running at http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Database startup error:', err);
    process.exit(1);
  });
