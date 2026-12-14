const Database = require('better-sqlite3');
const path = require('path');
const { DEFAULT_PRODUCTS, DEFAULT_SLOTS } = require('./config');

const dbPath = path.join(__dirname, '..', 'freshkart.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    unit TEXT NOT NULL,
    originalPrice REAL NOT NULL,
    discount REAL DEFAULT 0,
    rating REAL DEFAULT 4.8,
    reviews INTEGER DEFAULT 10,
    stock INTEGER DEFAULT 0,
    active INTEGER DEFAULT 1,
    bestSeller INTEGER DEFAULT 0,
    todayOffer INTEGER DEFAULT 0,
    description TEXT,
    image TEXT
  );

  CREATE TABLE IF NOT EXISTS slots (
    key TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    time TEXT NOT NULL,
    cutoffHour INTEGER NOT NULL,
    capacity INTEGER NOT NULL,
    enabled INTEGER DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    customerName TEXT NOT NULL,
    mobile TEXT NOT NULL,
    area TEXT NOT NULL,
    address TEXT NOT NULL,
    deliveryDate TEXT NOT NULL,
    slotKey TEXT NOT NULL,
    slotLabel TEXT NOT NULL,
    itemsJson TEXT NOT NULL,
    subtotal REAL NOT NULL,
    deliveryFee REAL NOT NULL,
    grandTotal REAL NOT NULL,
    status TEXT DEFAULT 'Confirmed',
    createdAt TEXT NOT NULL
  );
`);

function seedDatabase() {
  const productCount = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;
  if (productCount === 0) {
    const insertProd = db.prepare(`
      INSERT INTO products (id, name, category, unit, originalPrice, discount, rating, reviews, stock, active, bestSeller, todayOffer, description, image)
      VALUES (@id, @name, @category, @unit, @originalPrice, @discount, @rating, @reviews, @stock, @active, @bestSeller, @todayOffer, @description, @image)
    `);
    const insertMany = db.transaction((items) => {
      for (const item of items) insertProd.run(item);
    });
    insertMany(DEFAULT_PRODUCTS);
  }

  const slotCount = db.prepare('SELECT COUNT(*) AS count FROM slots').get().count;
  if (slotCount === 0) {
    const insertSlot = db.prepare(`
      INSERT INTO slots (key, label, time, cutoffHour, capacity, enabled)
      VALUES (@key, @label, @time, @cutoffHour, @capacity, @enabled)
    `);
    for (const slot of DEFAULT_SLOTS) {
      insertSlot.run(slot);
    }
  }
}

seedDatabase();

function formatProduct(row) {
  if (!row) return null;
  return {
    ...row,
    active: Boolean(row.active),
    bestSeller: Boolean(row.bestSeller),
    todayOffer: Boolean(row.todayOffer)
  };
}

function formatOrder(row) {
  if (!row) return null;
  return {
    ...row,
    items: JSON.parse(row.itemsJson || '[]')
  };
}

module.exports = {
  db,
  formatProduct,
  formatOrder
};
