const path = require('path');
const { DEFAULT_PRODUCTS, DEFAULT_SLOTS } = require('./config');

const rawDbUrl = (process.env.DATABASE_URL || '').trim();
const USE_POSTGRES = Boolean(
  rawDbUrl &&
  !rawDbUrl.includes('[YOUR-') &&
  !rawDbUrl.includes('[PASSWORD]') &&
  !rawDbUrl.includes('[PROJECT-REF]')
);
let pool = null;
let sqliteDb = null;

if (USE_POSTGRES) {
  const { Pool } = require('pg');
  pool = new Pool({
    connectionString: rawDbUrl,
    ssl: { rejectUnauthorized: false }
  });
} else {
  const Database = require('better-sqlite3');
  sqliteDb = new Database(path.join(__dirname, '..', 'freshkart.db'));
  sqliteDb.pragma('journal_mode = WAL');
}

function mapPgProduct(r) {
  if (!r) return null;
  return {
    id: r.id,
    name: r.name,
    category: r.category,
    unit: r.unit,
    originalPrice: Number(r.original_price),
    discount: Number(r.discount),
    rating: Number(r.rating),
    reviews: Number(r.reviews),
    stock: Number(r.stock),
    active: Boolean(r.active),
    bestSeller: Boolean(r.best_seller),
    todayOffer: Boolean(r.today_offer),
    description: r.description,
    image: r.image
  };
}

function mapPgOrder(r) {
  if (!r) return null;
  return {
    id: r.id,
    customerName: r.customer_name,
    mobile: r.mobile,
    area: r.area,
    address: r.address,
    deliveryDate: r.delivery_date,
    slotKey: r.slot_key,
    slotLabel: r.slot_label,
    items: r.items_json || [],
    subtotal: Number(r.subtotal),
    deliveryFee: Number(r.delivery_fee),
    grandTotal: Number(r.grand_total),
    status: r.status,
    createdAt: r.created_at
  };
}

function mapSqliteProduct(row) {
  if (!row) return null;
  return {
    ...row,
    active: Boolean(row.active),
    bestSeller: Boolean(row.bestSeller),
    todayOffer: Boolean(row.todayOffer)
  };
}

function mapSqliteOrder(row) {
  if (!row) return null;
  return {
    ...row,
    items: JSON.parse(row.itemsJson || '[]')
  };
}

async function initDatabase() {
  if (USE_POSTGRES) {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        unit TEXT NOT NULL,
        original_price NUMERIC NOT NULL,
        discount NUMERIC DEFAULT 0,
        rating NUMERIC DEFAULT 4.8,
        reviews INTEGER DEFAULT 10,
        stock INTEGER DEFAULT 0,
        active BOOLEAN DEFAULT TRUE,
        best_seller BOOLEAN DEFAULT FALSE,
        today_offer BOOLEAN DEFAULT FALSE,
        description TEXT,
        image TEXT
      );

      CREATE TABLE IF NOT EXISTS slots (
        key TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        time TEXT NOT NULL,
        cutoff_hour INTEGER NOT NULL,
        capacity INTEGER NOT NULL,
        enabled BOOLEAN DEFAULT TRUE
      );

      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        customer_name TEXT NOT NULL,
        mobile TEXT NOT NULL,
        area TEXT NOT NULL,
        address TEXT NOT NULL,
        delivery_date TEXT NOT NULL,
        slot_key TEXT NOT NULL,
        slot_label TEXT NOT NULL,
        items_json JSONB NOT NULL,
        subtotal NUMERIC NOT NULL,
        delivery_fee NUMERIC NOT NULL,
        grand_total NUMERIC NOT NULL,
        status TEXT DEFAULT 'Confirmed',
        created_at TEXT NOT NULL
      );

      ALTER TABLE orders ADD COLUMN IF NOT EXISTS seq BIGSERIAL;
    `);

    const { rows: prodCount } = await pool.query('SELECT COUNT(*)::int AS count FROM products');
    if (prodCount[0].count === 0) {
      for (const p of DEFAULT_PRODUCTS) {
        await pool.query(
          `INSERT INTO products (id, name, category, unit, original_price, discount, rating, reviews, stock, active, best_seller, today_offer, description, image)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
          [p.id, p.name, p.category, p.unit, p.originalPrice, p.discount, p.rating, p.reviews, p.stock, Boolean(p.active), Boolean(p.bestSeller), Boolean(p.todayOffer), p.description, p.image]
        );
      }
    }

    const { rows: slotCount } = await pool.query('SELECT COUNT(*)::int AS count FROM slots');
    if (slotCount[0].count === 0) {
      for (const s of DEFAULT_SLOTS) {
        await pool.query(
          `INSERT INTO slots (key, label, time, cutoff_hour, capacity, enabled) VALUES ($1,$2,$3,$4,$5,$6)`,
          [s.key, s.label, s.time, s.cutoffHour, s.capacity, Boolean(s.enabled)]
        );
      }
    }
    return;
  }

  // SQLite local fallback
  sqliteDb.exec(`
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

  const productCount = sqliteDb.prepare('SELECT COUNT(*) AS count FROM products').get().count;
  if (productCount === 0) {
    const insertProd = sqliteDb.prepare(`
      INSERT INTO products (id, name, category, unit, originalPrice, discount, rating, reviews, stock, active, bestSeller, todayOffer, description, image)
      VALUES (@id, @name, @category, @unit, @originalPrice, @discount, @rating, @reviews, @stock, @active, @bestSeller, @todayOffer, @description, @image)
    `);
    const insertMany = sqliteDb.transaction((items) => {
      for (const item of items) insertProd.run(item);
    });
    insertMany(DEFAULT_PRODUCTS);
  }

  const slotCount = sqliteDb.prepare('SELECT COUNT(*) AS count FROM slots').get().count;
  if (slotCount === 0) {
    const insertSlot = sqliteDb.prepare(`
      INSERT INTO slots (key, label, time, cutoffHour, capacity, enabled)
      VALUES (@key, @label, @time, @cutoffHour, @capacity, @enabled)
    `);
    for (const slot of DEFAULT_SLOTS) {
      insertSlot.run(slot);
    }
  }
}

async function getBootstrapData() {
  if (USE_POSTGRES) {
    const prodRes = await pool.query(`
      SELECT * FROM products
      ORDER BY CASE WHEN id ~ '^p-[0-9]+$' THEN substring(id from 3)::bigint ELSE 9999999999999 END ASC, id ASC
    `);
    const slotRes = await pool.query('SELECT * FROM slots');
    const bookingRes = await pool.query(`
      SELECT delivery_date, slot_key, COUNT(*)::int AS cnt
      FROM orders
      WHERE status != 'Cancelled'
      GROUP BY delivery_date, slot_key
    `);
    const slots = {};
    slotRes.rows.forEach(s => {
      slots[s.key] = {
        key: s.key,
        label: s.label,
        time: s.time,
        cutoffHour: Number(s.cutoff_hour),
        capacity: Number(s.capacity),
        enabled: Boolean(s.enabled)
      };
    });
    const slotBookings = {};
    bookingRes.rows.forEach(b => {
      slotBookings[`${b.delivery_date}|${b.slot_key}`] = b.cnt;
    });
    return {
      products: prodRes.rows.map(mapPgProduct),
      slots,
      slotBookings
    };
  }

  const products = sqliteDb.prepare('SELECT * FROM products').all().map(mapSqliteProduct);
  const slotRows = sqliteDb.prepare('SELECT * FROM slots').all();
  const slots = {};
  slotRows.forEach(s => {
    slots[s.key] = { ...s, enabled: Boolean(s.enabled) };
  });
  const bookingRows = sqliteDb.prepare(`
    SELECT deliveryDate, slotKey, COUNT(*) AS cnt
    FROM orders
    WHERE status != 'Cancelled'
    GROUP BY deliveryDate, slotKey
  `).all();
  const slotBookings = {};
  bookingRows.forEach(b => {
    slotBookings[`${b.deliveryDate}|${b.slotKey}`] = b.cnt;
  });
  return { products, slots, slotBookings };
}

async function placeOrder({ customerName, mobile, area, address, deliveryDate, slotKey, items }) {
  if (USE_POSTGRES) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const slotRes = await client.query('SELECT * FROM slots WHERE key = $1', [slotKey]);
      const slot = slotRes.rows[0];
      if (!slot || !slot.enabled) throw new Error('Selected delivery slot is disabled or invalid.');

      const capRes = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM orders WHERE delivery_date = $1 AND slot_key = $2 AND status != 'Cancelled'`,
        [deliveryDate, slotKey]
      );
      if (capRes.rows[0].cnt >= slot.capacity) throw new Error('Selected slot is full for this date.');

      let subtotal = 0;
      const verifiedItems = [];

      for (const item of items) {
        const qty = Number(item.qty);
        if (!Number.isInteger(qty) || qty <= 0) throw new Error('Invalid item quantity.');

        const prodRes = await client.query('SELECT * FROM products WHERE id = $1 FOR UPDATE', [item.id || item.productId]);
        const prod = prodRes.rows[0];
        if (!prod || !prod.active) throw new Error('Product unavailable.');
        if (prod.stock < qty) throw new Error(`Only ${prod.stock} ${prod.unit} left for ${prod.name}.`);

        const unitPrice = Math.max(1, Math.round(Number(prod.original_price) * (1 - Number(prod.discount || 0) / 100)));
        subtotal += unitPrice * qty;
        verifiedItems.push({ id: prod.id, name: prod.name, unit: prod.unit, qty, price: unitPrice });

        await client.query('UPDATE products SET stock = stock - $1 WHERE id = $2', [qty, prod.id]);
      }

      if (subtotal < 100) throw new Error('Minimum order amount is ₹100.');
      const deliveryFee = subtotal >= 200 ? 0 : 25;
      const grandTotal = subtotal + deliveryFee;
      const orderId = 'FK-' + String(Math.floor(100000 + Math.random() * 900000));
      const slotLabel = `${slot.label} (${slot.time})`;
      const createdAt = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

      await client.query(
        `INSERT INTO orders (id, customer_name, mobile, area, address, delivery_date, slot_key, slot_label, items_json, subtotal, delivery_fee, grand_total, status, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,'Confirmed',$13)`,
        [orderId, customerName, mobile, area, address, deliveryDate, slotKey, slotLabel, JSON.stringify(verifiedItems), subtotal, deliveryFee, grandTotal, createdAt]
      );

      await client.query('COMMIT');
      const allProds = await pool.query('SELECT * FROM products ORDER BY id');
      return {
        order: {
          id: orderId,
          customerName,
          mobile,
          area,
          address,
          deliveryDate,
          slotKey,
          slotLabel,
          items: verifiedItems,
          subtotal,
          deliveryFee,
          grandTotal,
          status: 'Confirmed',
          createdAt
        },
        products: allProds.rows.map(mapPgProduct)
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  // SQLite local fallback
  const placeOrderTx = sqliteDb.transaction(() => {
    const slot = sqliteDb.prepare('SELECT * FROM slots WHERE key = ?').get(slotKey);
    if (!slot || !slot.enabled) throw new Error('Selected delivery slot is disabled or invalid.');

    const bookedCount = sqliteDb.prepare(
      `SELECT COUNT(*) AS cnt FROM orders WHERE deliveryDate = ? AND slotKey = ? AND status != 'Cancelled'`
    ).get(deliveryDate, slotKey).cnt;
    if (bookedCount >= slot.capacity) throw new Error('Selected slot is full for this date.');

    let subtotal = 0;
    const verifiedItems = [];

    for (const item of items) {
      const qty = Number(item.qty);
      if (!Number.isInteger(qty) || qty <= 0) throw new Error('Invalid item quantity.');

      const prod = sqliteDb.prepare('SELECT * FROM products WHERE id = ?').get(item.id || item.productId);
      if (!prod || !prod.active) throw new Error('Product unavailable.');
      if (prod.stock < qty) throw new Error(`Only ${prod.stock} ${prod.unit} left for ${prod.name}.`);

      const unitPrice = Math.max(1, Math.round(prod.originalPrice * (1 - (prod.discount || 0) / 100)));
      subtotal += unitPrice * qty;
      verifiedItems.push({ id: prod.id, name: prod.name, unit: prod.unit, qty, price: unitPrice });

      sqliteDb.prepare('UPDATE products SET stock = stock - ? WHERE id = ?').run(qty, prod.id);
    }

    if (subtotal < 100) throw new Error('Minimum order amount is ₹100.');
    const deliveryFee = subtotal >= 200 ? 0 : 25;
    const grandTotal = subtotal + deliveryFee;
    const orderId = 'FK-' + String(Math.floor(100000 + Math.random() * 900000));
    const slotLabel = `${slot.label} (${slot.time})`;
    const createdAt = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

    sqliteDb.prepare(
      `INSERT INTO orders (id, customerName, mobile, area, address, deliveryDate, slotKey, slotLabel, itemsJson, subtotal, deliveryFee, grandTotal, status, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Confirmed', ?)`
    ).run(orderId, customerName, mobile, area, address, deliveryDate, slotKey, slotLabel, JSON.stringify(verifiedItems), subtotal, deliveryFee, grandTotal, createdAt);

    return {
      id: orderId,
      customerName,
      mobile,
      area,
      address,
      deliveryDate,
      slotKey,
      slotLabel,
      items: verifiedItems,
      subtotal,
      deliveryFee,
      grandTotal,
      status: 'Confirmed',
      createdAt
    };
  });

  const order = placeOrderTx();
  const products = sqliteDb.prepare('SELECT * FROM products').all().map(mapSqliteProduct);
  return { order, products };
}

async function getOrdersByMobile(mobile) {
  const cleanMobile = String(mobile || '').trim();
  if (!/^\d{10}$/.test(cleanMobile)) return [];

  if (USE_POSTGRES) {
    const result = await pool.query('SELECT * FROM orders WHERE mobile = $1 ORDER BY seq DESC', [cleanMobile]);
    return result.rows.map(mapPgOrder);
  }

  const rows = sqliteDb.prepare('SELECT * FROM orders WHERE mobile = ? ORDER BY rowid DESC').all(cleanMobile);
  return rows.map(mapSqliteOrder);
}

async function getAllOrders() {
  if (USE_POSTGRES) {
    const result = await pool.query('SELECT * FROM orders ORDER BY seq DESC');
    return result.rows.map(mapPgOrder);
  }

  const rows = sqliteDb.prepare('SELECT * FROM orders ORDER BY rowid DESC').all();
  return rows.map(mapSqliteOrder);
}

async function updateOrderStatus(id, status) {
  if (USE_POSTGRES) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const orderRes = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [id]);
      const order = orderRes.rows[0];
      if (!order) return false;
      if (status === 'Cancelled' && order.status !== 'Cancelled') {
        for (const it of order.items_json || []) {
          await client.query('UPDATE products SET stock = stock + $1 WHERE id = $2', [it.qty, it.id]);
        }
      } else if (order.status === 'Cancelled' && status !== 'Cancelled') {
        for (const it of order.items_json || []) {
          await client.query('UPDATE products SET stock = GREATEST(0, stock - $1) WHERE id = $2', [it.qty, it.id]);
        }
      }
      await client.query('UPDATE orders SET status = $1 WHERE id = $2', [status, id]);
      await client.query('COMMIT');
      return true;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  const order = sqliteDb.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!order) return false;
  const updateTx = sqliteDb.transaction(() => {
    if (status === 'Cancelled' && order.status !== 'Cancelled') {
      const items = JSON.parse(order.itemsJson || '[]');
      for (const it of items) {
        sqliteDb.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(it.qty, it.id);
      }
    } else if (order.status === 'Cancelled' && status !== 'Cancelled') {
      const items = JSON.parse(order.itemsJson || '[]');
      for (const it of items) {
        sqliteDb.prepare('UPDATE products SET stock = MAX(0, stock - ?) WHERE id = ?').run(it.qty, it.id);
      }
    }
    sqliteDb.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, id);
  });
  updateTx();
  return true;
}

async function createProduct({ id, name, category, unit, originalPrice, discount, stock, description, image }) {
  if (USE_POSTGRES) {
    const result = await pool.query(
      `INSERT INTO products (id, name, category, unit, original_price, discount, stock, active, best_seller, today_offer, description, image)
       VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE,TRUE,TRUE,$8,$9) RETURNING *`,
      [id, name, category, unit, originalPrice, discount, stock, description, image]
    );
    return mapPgProduct(result.rows[0]);
  }

  sqliteDb.prepare(
    `INSERT INTO products (id, name, category, unit, originalPrice, discount, rating, reviews, stock, active, bestSeller, todayOffer, description, image)
     VALUES (?, ?, ?, ?, ?, ?, 4.8, 10, ?, 1, 1, 1, ?, ?)`
  ).run(id, name, category, unit, originalPrice, discount, stock, description, image);
  return mapSqliteProduct(sqliteDb.prepare('SELECT * FROM products WHERE id = ?').get(id));
}

async function updateProduct(id, fields) {
  if (USE_POSTGRES) {
    const columnMap = {
      originalPrice: 'original_price',
      discount: 'discount',
      stock: 'stock',
      active: 'active',
      bestSeller: 'best_seller',
      todayOffer: 'today_offer',
      image: 'image'
    };
    const updates = [];
    const values = [];
    let idx = 1;
    for (const [jsKey, dbCol] of Object.entries(columnMap)) {
      if (fields[jsKey] !== undefined) {
        updates.push(`${dbCol} = $${idx++}`);
        values.push(fields[jsKey]);
      }
    }
    if (!updates.length) return { empty: true, found: false };
    values.push(id);
    const result = await pool.query(`UPDATE products SET ${updates.join(', ')} WHERE id = $${idx}`, values);
    return { empty: false, found: result.rowCount > 0 };
  }

  const allowedFields = ['originalPrice', 'discount', 'stock', 'active', 'bestSeller', 'todayOffer', 'image'];
  const updates = [];
  const values = [];
  for (const field of allowedFields) {
    if (fields[field] !== undefined) {
      updates.push(`${field} = ?`);
      values.push(typeof fields[field] === 'boolean' ? (fields[field] ? 1 : 0) : fields[field]);
    }
  }
  if (!updates.length) return { empty: true, found: false };
  values.push(id);
  const info = sqliteDb.prepare(`UPDATE products SET ${updates.join(', ')} WHERE id = ?`).run(...values);
  return { empty: false, found: info.changes > 0 };
}

async function deleteProduct(id) {
  if (USE_POSTGRES) {
    const result = await pool.query('DELETE FROM products WHERE id = $1', [id]);
    return result.rowCount > 0;
  }
  const info = sqliteDb.prepare('DELETE FROM products WHERE id = ?').run(id);
  return info.changes > 0;
}

async function updateSlot(key, { enabled, capacity }) {
  if (USE_POSTGRES) {
    let found = false;
    if (enabled !== undefined) {
      const r = await pool.query('UPDATE slots SET enabled = $1 WHERE key = $2', [Boolean(enabled), key]);
      found = found || r.rowCount > 0;
    }
    if (capacity !== undefined) {
      const r = await pool.query('UPDATE slots SET capacity = $1 WHERE key = $2', [Number(capacity), key]);
      found = found || r.rowCount > 0;
    }
    return found;
  }

  let found = false;
  if (enabled !== undefined) {
    const info = sqliteDb.prepare('UPDATE slots SET enabled = ? WHERE key = ?').run(enabled ? 1 : 0, key);
    found = found || info.changes > 0;
  }
  if (capacity !== undefined) {
    const info = sqliteDb.prepare('UPDATE slots SET capacity = ? WHERE key = ?').run(Number(capacity), key);
    found = found || info.changes > 0;
  }
  return found;
}

module.exports = {
  USE_POSTGRES,
  initDatabase,
  getBootstrapData,
  placeOrder,
  getOrdersByMobile,
  getAllOrders,
  updateOrderStatus,
  createProduct,
  updateProduct,
  deleteProduct,
  updateSlot
};
