const express = require('express');
const cors = require('cors');
const path = require('path');

const { PORT, HOST } = require('./backend/config');
require('./backend/db');
const publicRoutes = require('./backend/routes/public');
const adminRoutes = require('./backend/routes/admin');

const app = express();

app.use(cors());
app.use(express.json());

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

app.listen(PORT, HOST, () => {
  console.log(`Fresh Kart Backend & App running at http://localhost:${PORT}`);
});
