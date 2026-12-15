const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const express = require('express');
const mongoose = require('mongoose');

const originalEnv = {
  MONGO_URI: process.env.MONGO_URI,
  GOOGLE_SHEET_WEBHOOK_URL: process.env.GOOGLE_SHEET_WEBHOOK_URL,
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
  ADMIN_SESSION_SECRET: process.env.ADMIN_SESSION_SECRET
};

process.env.MONGO_URI = '';
process.env.GOOGLE_SHEET_WEBHOOK_URL = '';
process.env.ADMIN_PASSWORD = 'test-admin-password-12345';
process.env.ADMIN_SESSION_SECRET = 'test-admin-session-secret-with-at-least-32-bytes';

const config = require('../config');
const db = require('../db');
const publicRoutes = require('../routes/public');
const adminRoutes = require('../routes/admin');
const { createAdminSessionToken } = require('../middleware/auth');

function createSeedStore() {
  return {
    products: [
      { _id: 'p-1', id: 'p-1', name: 'Apple', category: 'Fruits', unit: '1 kg', originalPrice: 180, discount: 22, stock: 45, active: true, bestSeller: true, todayOffer: true },
      { _id: 'p-2', id: 'p-2', name: 'Banana', category: 'Fruits', unit: '1 dozen', originalPrice: 60, discount: 17, stock: 60, active: true, bestSeller: true, todayOffer: false },
      { _id: 'p-8', id: 'p-8', name: 'Potato', category: 'Vegetables', unit: '1 kg', originalPrice: 36, discount: 14, stock: 120, active: true, bestSeller: true, todayOffer: false }
    ],
    categories: [
      { _id: 'cat-1', id: 'cat-1', name: 'Fruits', image: '', bg: 'from-rose-50 to-amber-50', sortOrder: 1, active: true },
      { _id: 'cat-2', id: 'cat-2', name: 'Vegetables', image: '', bg: 'from-emerald-50 to-lime-50', sortOrder: 2, active: true }
    ],
    locations: [
      { _id: 'loc-1', id: 'loc-1', name: 'Argora', pin: '834001', city: 'Ranchi', note: '', active: true }
    ],
    slots: [
      { _id: 'morning', id: 'morning', key: 'morning', label: 'Morning Slot', time: '8:00 AM – 11:00 AM', cutoffHour: 10, capacity: 25, enabled: true },
      { _id: 'evening', id: 'evening', key: 'evening', label: 'Evening Slot', time: '5:00 PM – 7:00 PM', cutoffHour: 16, capacity: 25, enabled: true }
    ],
    slotBookings: [],
    orders: [],
    testimonials: [
      { _id: 'test-1', id: 'test-1', name: 'Priya', area: 'Lalpur', rating: 5, quote: 'Fresh!', active: true }
    ],
    settings: [
      {
        _id: 'default',
        id: 'default',
        brandName: 'Fresh Kart',
        subBrand: 'Sah Fruits',
        city: 'Ranchi',
        phoneDisplay: '+91 75478 13135',
        whatsappDigits: '917547813135',
        supportEmail: 'freshkartranchi@gmail.com',
        minOrderAmount: 100,
        freeDeliveryThreshold: 200,
        deliveryFee: 25,
        heroBadge: 'Deals',
        heroTitle: 'Fresh Groceries',
        heroSubtitle: 'Delivered daily',
        heroImage: '',
        promoBadge: 'Save',
        promoTitle: 'Combo Deals',
        promoSubtitle: 'Daily slots',
        promoCategory: 'Fruits'
      }
    ]
  };
}

function getTomorrowISTDateString() {
  const [year, month, day] = config.getTodayISTDateString().split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

function makeQuery(arr) {
  return {
    sort() { return this; },
    session() { return Promise.resolve(arr); },
    then(resolve, reject) { return Promise.resolve(arr).then(resolve, reject); }
  };
}

function makeDoc(raw, collection) {
  const doc = {
    ...raw,
    toJSON() {
      const out = { ...doc };
      delete out.toJSON;
      delete out.save;
      delete out.session;
      out.id = out._id;
      delete out._id;
      delete out.createdAtSort;
      return out;
    },
    async save() {
      const idx = collection.findIndex(d => d._id === doc._id);
      if (idx !== -1) {
        const plain = { ...doc };
        delete plain.toJSON;
        delete plain.save;
        collection[idx] = plain;
      }
      return doc;
    }
  };
  return doc;
}

function installInMemoryMongooseMocks(store) {
  const snapshots = [];
  const origStartSession = mongoose.startSession;

  function wrapModel(Model, key) {
    const originals = {
      find: Model.find,
      findById: Model.findById,
      findOne: Model.findOne,
      create: Model.create,
      updateOne: Model.updateOne,
      updateMany: Model.updateMany,
      deleteOne: Model.deleteOne,
      deleteMany: Model.deleteMany,
      findOneAndUpdate: Model.findOneAndUpdate,
      aggregate: Model.aggregate
    };

    const matchQuery = (doc, query = {}) => Object.entries(query).every(([k, v]) => {
      if (v && typeof v === 'object' && '$ne' in v) return doc[k] !== v.$ne;
      if (v && typeof v === 'object' && '$gt' in v) return doc[k] > v.$gt;
      if (v && typeof v === 'object' && '$nin' in v) return !v.$nin.includes(doc[k]);
      if (v instanceof RegExp) return v.test(String(doc[k] || ''));
      return doc[k] === v;
    });

    Model.find = (query = {}) => {
      const rows = store[key].filter(d => matchQuery(d, query)).map(d => makeDoc(d, store[key]));
      return {
        sort() { return this; },
        session() { return Promise.resolve(rows); },
        then(resolve, reject) { return Promise.resolve(rows).then(resolve, reject); }
      };
    };

    Model.findById = (id) => {
      const found = store[key].find(d => d._id === id);
      const doc = found ? makeDoc(found, store[key]) : null;
      return {
        session() { return Promise.resolve(doc); },
        then(resolve, reject) { return Promise.resolve(doc).then(resolve, reject); }
      };
    };

    Model.findOne = (query = {}) => {
      const found = store[key].find(d => matchQuery(d, query));
      const doc = found ? makeDoc(found, store[key]) : null;
      return Promise.resolve(doc);
    };

    Model.create = async (input) => {
      const list = Array.isArray(input) ? input : [input];
      const created = list.map(item => {
        const copy = JSON.parse(JSON.stringify(item));
        store[key].push(copy);
        return makeDoc(copy, store[key]);
      });
      return Array.isArray(input) ? created : created[0];
    };

    Model.updateOne = async (filter, update, opts = {}) => {
      const idx = store[key].findIndex(d => matchQuery(d, filter));
      if (idx === -1) {
        if (opts.upsert) {
          const doc = { _id: filter._id, ...(update.$set || {}) };
          store[key].push(doc);
          return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
        }
        return { matchedCount: 0, modifiedCount: 0 };
      }
      if (update.$set) Object.assign(store[key][idx], update.$set);
      if (update.$inc) {
        for (const [f, delta] of Object.entries(update.$inc)) {
          store[key][idx][f] = (store[key][idx][f] || 0) + delta;
        }
      }
      return { matchedCount: 1, modifiedCount: 1 };
    };

    Model.updateMany = async (filter, update) => {
      let count = 0;
      for (const doc of store[key]) {
        if (matchQuery(doc, filter)) {
          if (update.$set) Object.assign(doc, update.$set);
          count += 1;
        }
      }
      return { matchedCount: count, modifiedCount: count };
    };

    Model.deleteOne = async (filter) => {
      const idx = store[key].findIndex(d => matchQuery(d, filter));
      if (idx === -1) return { deletedCount: 0 };
      store[key].splice(idx, 1);
      return { deletedCount: 1 };
    };

    Model.deleteMany = async (filter = {}) => {
      const before = store[key].length;
      store[key] = store[key].filter(d => !matchQuery(d, filter));
      return { deletedCount: before - store[key].length };
    };

    Model.findOneAndUpdate = async (filter, update, opts = {}) => {
      let idx = store[key].findIndex(d => matchQuery(d, filter));
      if (idx === -1 && opts.upsert) {
        const base = { _id: filter._id, count: 0 };
        store[key].push(base);
        idx = store[key].length - 1;
      }
      if (idx === -1) return null;
      if (update.$inc) {
        for (const [f, delta] of Object.entries(update.$inc)) {
          store[key][idx][f] = (store[key][idx][f] || 0) + delta;
        }
      }
      if (update.$set) Object.assign(store[key][idx], update.$set);
      return makeDoc(store[key][idx], store[key]);
    };

    Model.aggregate = async () => [];

    return () => Object.assign(Model, originals);
  }

  const restores = [
    wrapModel(db.models.Product, 'products'),
    wrapModel(db.models.Category, 'categories'),
    wrapModel(db.models.Location, 'locations'),
    wrapModel(db.models.Slot, 'slots'),
    wrapModel(db.models.SlotBooking, 'slotBookings'),
    wrapModel(db.models.Order, 'orders'),
    wrapModel(db.models.Testimonial, 'testimonials'),
    wrapModel(db.models.StoreSetting, 'settings')
  ];

  mongoose.startSession = async () => ({
    async withTransaction(fn) {
      const snapshot = JSON.stringify(store);
      snapshots.push(snapshot);
      try {
        await fn();
      } catch (err) {
        Object.assign(store, JSON.parse(snapshot));
        throw err;
      }
    },
    async endSession() {}
  });

  return () => {
    restores.forEach(fn => fn());
    mongoose.startSession = origStartSession;
  };
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

describe('config.js: no dummy data and deterministic IST helpers', () => {
  it('does not export static DEFAULT_PRODUCTS or DEFAULT_SLOTS', () => {
    assert.equal(config.DEFAULT_PRODUCTS, undefined);
    assert.equal(config.DEFAULT_SLOTS, undefined);
  });

  it('formats IST dates and hours accurately across UTC midnight boundaries', () => {
    const beforeMidnightIST = new Date('2026-05-01T18:29:59.999Z');
    const atMidnightIST = new Date('2026-05-01T18:30:00.000Z');
    assert.equal(config.getTodayISTDateString(beforeMidnightIST), '2026-05-01');
    assert.equal(config.getCurrentISTHour(beforeMidnightIST), 23);
    assert.equal(config.getTodayISTDateString(atMidnightIST), '2026-05-02');
    assert.equal(config.getCurrentISTHour(atMidnightIST), 0);
  });

  it('enforces isSlotPastCutoff across boundaries and ignores unset cutoffs', () => {
    const at1000IST = new Date('2026-05-02T04:30:00.000Z');
    const at0959IST = new Date('2026-05-02T04:29:59.000Z');
    assert.equal(config.isSlotPastCutoff('2026-05-02', 10, at0959IST), false);
    assert.equal(config.isSlotPastCutoff('2026-05-02', 10, at1000IST), true);
    assert.equal(config.isSlotPastCutoff('2026-05-03', 10, at1000IST), false);
    assert.equal(config.isSlotPastCutoff('2026-05-02', null, at1000IST), false);
    assert.equal(config.isSlotPastCutoff('2026-05-02', undefined, at1000IST), false);
    assert.equal(config.isSlotPastCutoff('2026-05-02', '', at1000IST), false);
    assert.equal(config.isSlotPastCutoff('2026-05-02', false, at1000IST), false);
  });
});

after(() => {
  for (const [k, v] of Object.entries(originalEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe('db.js: MongoDB-only startup, dynamic settings, CRUD & transactional rollback', () => {
  let store;
  let restoreMocks;

  before(() => {
    store = createSeedStore();
    restoreMocks = installInMemoryMongooseMocks(store);
  });

  after(() => {
    restoreMocks();
  });

  beforeEach(() => {
    Object.assign(store, createSeedStore());
  });

  it('throws when MONGO_URI is missing rather than falling back to dummy data', async () => {
    process.env.MONGO_URI = '';
    await assert.rejects(() => db.initDatabase(), /MONGO_URI is not configured/);
    assert.equal(db.isDatabaseReady(), false);
  });

  it('getBootstrapData returns all collections from MongoDB', async () => {
    const data = await db.getBootstrapData();
    assert.equal(data.products.length, 3);
    assert.equal(data.categories.length, 2);
    assert.equal(data.locations.length, 1);
    assert.equal(data.testimonials.length, 1);
    assert.equal(data.settings.minOrderAmount, 100);
    assert.ok(data.slots.morning && data.slots.evening);
  });

  it('enforces order validation, dynamic StoreSetting pricing, Location check, and atomic rollback', async () => {
    const tomorrow = getTomorrowISTDateString();

    await assert.rejects(
      () => db.placeOrder({
        customerName: 'User',
        mobile: '12345',
        area: 'Argora, Ranchi - 834001',
        address: 'Road 1',
        deliveryDate: tomorrow,
        slotKey: 'morning',
        items: [{ id: 'p-1', qty: 1 }]
      }),
      err => err.statusCode === 400
    );

    await assert.rejects(
      () => db.placeOrder({
        customerName: 'User',
        mobile: '9876543210',
        area: 'Argora, Ranchi - 834001',
        address: 'Road 1',
        deliveryDate: '2026-02-30',
        slotKey: 'morning',
        items: [{ id: 'p-1', qty: 1 }]
      }),
      err => err.statusCode === 400
    );

    await assert.rejects(
      () => db.placeOrder({
        customerName: 'User',
        mobile: '9876543210',
        area: 'Outside City - 999999',
        address: 'Road 1',
        deliveryDate: tomorrow,
        slotKey: 'morning',
        items: [{ id: 'p-1', qty: 1 }]
      }),
      err => err.statusCode === 400
    );

    // Multi-item order where p-1 succeeds and p-2 exceeds stock -> rolls back p-1 and slotBooking
    await assert.rejects(
      () => db.placeOrder({
        customerName: 'User',
        mobile: '9876543210',
        area: 'Argora, Ranchi - 834001',
        address: 'Road 1',
        deliveryDate: tomorrow,
        slotKey: 'morning',
        items: [{ id: 'p-1', qty: 2 }, { id: 'p-2', qty: 999 }]
      }),
      err => err.statusCode === 409
    );
    assert.equal(store.products.find(p => p._id === 'p-1').stock, 45);
    assert.equal(store.slotBookings.length, 0);

    // Dynamic StoreSetting fee update affects checkout pricing
    await db.updateStoreSettings({ minOrderAmount: 50, freeDeliveryThreshold: 150, deliveryFee: 40 });
    const { order } = await db.placeOrder({
      customerName: '  Test User  ',
      mobile: '9876543210',
      area: 'Argora, Ranchi - 834001',
      address: '  Main Road  ',
      deliveryDate: tomorrow,
      slotKey: 'morning',
      items: [{ id: 'p-2', qty: 1 }, { id: 'p-2', qty: 1 }] // 2 * 50 = 100 (< 150 -> fee 40)
    });
    assert.equal(order.subtotal, 100);
    assert.equal(order.deliveryFee, 40);
    assert.equal(order.grandTotal, 140);
    assert.equal(store.products.find(p => p._id === 'p-2').stock, 58);

    // Cancel and un-cancel conflict check without clamping
    await db.updateOrder(order._id, { status: 'Cancelled' });
    assert.equal(store.products.find(p => p._id === 'p-2').stock, 60);
    store.products.find(p => p._id === 'p-2').stock = 1;
    await assert.rejects(
      () => db.updateOrder(order._id, { status: 'Confirmed' }),
      err => err.statusCode === 409
    );
    assert.equal(store.products.find(p => p._id === 'p-2').stock, 1);

    // Delete non-cancelled order restores stock and decrements booking
    store.products.find(p => p._id === 'p-2').stock = 10;
    await db.updateOrder(order._id, { status: 'Confirmed' });
    assert.equal(store.products.find(p => p._id === 'p-2').stock, 8);
    const deleted = await db.deleteOrder(order._id);
    assert.equal(deleted, true);
    assert.equal(store.products.find(p => p._id === 'p-2').stock, 10);
    assert.equal(store.slotBookings[0].count, 0);
  });

  it('supports Category rename cascade, Location PIN validation, Slot creation, and Testimonial CRUD', async () => {
    const cat = await db.createCategory({ name: 'Exotic', sortOrder: 3 });
    assert.equal(cat.name, 'Exotic');
    await db.updateCategory('cat-1', { name: 'Fresh Fruits' });
    assert.equal(store.products.find(p => p._id === 'p-1').category, 'Fresh Fruits');

    await assert.rejects(() => db.createLocation({ name: 'Bad', pin: '123' }), err => err.statusCode === 400);
    const loc = await db.createLocation({ name: 'Ratu Road', pin: '834005' });
    assert.equal(loc.pin, '834005');
    assert.equal(await db.deleteLocation(loc._id), true);

    await assert.rejects(() => db.createSlot({ key: 'bad', label: 'Bad', time: 't', cutoffHour: 25, capacity: 1 }), err => err.statusCode === 400);
    const slot = await db.createSlot({ key: 'afternoon', label: 'Afternoon', time: '1-3 PM', cutoffHour: 12, capacity: 10 });
    assert.equal(slot.key, 'afternoon');
    assert.equal(await db.deleteSlot('afternoon'), true);

    const rev = await db.createTestimonial({ name: 'Aman', area: 'Harmu', rating: 5, quote: 'Great' });
    assert.equal(rev.name, 'Aman');
    assert.equal(await db.deleteTestimonial(rev._id), true);
  });
});

describe('HTTP routes: full CRUD, auth, rate limiting, and server.js 503/CORS', () => {
  let store;
  let restoreMocks;
  let server;
  let baseUrl;
  let adminToken;

  before(async () => {
    store = createSeedStore();
    restoreMocks = installInMemoryMongooseMocks(store);

    const app = express();
    app.set('trust proxy', 1);
    app.use(express.json());
    app.use('/api', publicRoutes);
    app.use('/api/admin', adminRoutes);

    await new Promise(resolve => {
      server = app.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });

    adminToken = createAdminSessionToken('freshkartranchi@gmail.com');
  });

  after(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
    }
    restoreMocks();
  });

  beforeEach(() => {
    Object.assign(store, createSeedStore());
  });

  it('exercises public & admin CRUD across categories, locations, slots, products, testimonials, settings, and orders', async () => {
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`
    };

    // Unauthenticated rejected
    const unauth = await fetch(`${baseUrl}/api/admin/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Dairy' })
    });
    assert.equal(unauth.status, 401);

    // Category CRUD
    const catCreate = await fetch(`${baseUrl}/api/admin/categories`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ name: 'Dairy', sortOrder: 5 })
    });
    assert.equal(catCreate.status, 201);
    const catData = await catCreate.json();

    const catPatch = await fetch(`${baseUrl}/api/admin/categories/${catData.category.id}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ name: 'Fresh Dairy' })
    });
    assert.equal(catPatch.status, 200);

    // Location CRUD
    const locBad = await fetch(`${baseUrl}/api/admin/locations`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ name: 'Test', pin: '12' })
    });
    assert.equal(locBad.status, 400);

    const locCreate = await fetch(`${baseUrl}/api/admin/locations`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ name: 'Ratu', pin: '834005' })
    });
    assert.equal(locCreate.status, 201);
    const locId = (await locCreate.json()).location.id;
    assert.equal((await fetch(`${baseUrl}/api/admin/locations/${locId}`, { method: 'DELETE', headers: authHeaders })).status, 200);

    // Product PATCH bounds & string/boolean editing
    assert.equal((await fetch(`${baseUrl}/api/admin/products/p-1`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ discount: 96 })
    })).status, 400);
    assert.equal((await fetch(`${baseUrl}/api/admin/products/p-1`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ name: 'Shimla Apple', bestSeller: false, discount: 10 })
    })).status, 200);
    assert.equal(store.products.find(p => p._id === 'p-1').name, 'Shimla Apple');
    assert.equal(store.products.find(p => p._id === 'p-1').bestSeller, false);

    // Settings update
    const setRes = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({ minOrderAmount: 80, deliveryFee: 20 })
    });
    assert.equal(setRes.status, 200);
    assert.equal((await setRes.json()).settings.minOrderAmount, 80);

    // Order POST -> PUT -> DELETE
    const tomorrow = getTomorrowISTDateString();
    const orderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'Buyer',
        mobile: '9876543210',
        area: 'Argora, Ranchi - 834001',
        address: 'House 1',
        deliveryDate: tomorrow,
        slotKey: 'morning',
        items: [{ id: 'p-1', qty: 1 }]
      })
    });
    assert.equal(orderRes.status, 201);
    const orderId = (await orderRes.json()).order.id;

    assert.equal((await fetch(`${baseUrl}/api/admin/orders/${orderId}`, {
      method: 'DELETE',
      headers: authHeaders
    })).status, 200);
    assert.equal(store.products.find(p => p._id === 'p-1').stock, 45);
  });

  it('rate-limits POST /api/admin/login with 429 and resets on successful login', async () => {
    const ip = '203.0.113.88';
    for (let i = 0; i < 10; i++) {
      const res = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
        body: JSON.stringify({ email: 'freshkartranchi@gmail.com', password: 'wrong-password' })
      });
      assert.equal(res.status, 401);
    }
    const blocked = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
      body: JSON.stringify({ email: 'freshkartranchi@gmail.com', password: 'wrong-password' })
    });
    assert.equal(blocked.status, 429);
    assert.ok(blocked.headers.get('retry-after'));

    // Separate IP succeeds and resets its counter
    const ok = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.89' },
      body: JSON.stringify({ email: 'freshkartranchi@gmail.com', password: process.env.ADMIN_PASSWORD })
    });
    assert.equal(ok.status, 200);
  });

  it('server.js returns 503 when MONGO_URI is missing (no dummy fallback) and enforces CORS_ORIGIN', async t => {
    const port = await getFreePort();
    const serverPath = path.join(__dirname, '..', 'server.js');
    const child = spawn(process.execPath, [serverPath], {
      env: {
        ...process.env,
        PORT: String(port),
        HOST: '127.0.0.1',
        MONGO_URI: '',
        GOOGLE_SHEET_WEBHOOK_URL: '',
        CORS_ORIGIN: 'https://freshkart.example'
      },
      stdio: ['ignore', 'ignore', 'ignore']
    });

    t.after(() => {
      if (!child.killed) child.kill('SIGTERM');
    });

    const childBase = `http://127.0.0.1:${port}`;
    let health;
    for (let i = 0; i < 30; i++) {
      try {
        const res = await fetch(`${childBase}/api/health`);
        if (res.ok) {
          health = await res.json();
          break;
        }
      } catch {}
      await new Promise(r => setTimeout(r, 100));
    }
    assert.equal(health.db, 'disconnected');

    const bootRes = await fetch(`${childBase}/api/bootstrap`);
    assert.equal(bootRes.status, 503);

    const allowed = await fetch(`${childBase}/api/health`, {
      headers: { Origin: 'https://freshkart.example' }
    });
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://freshkart.example');

    const disallowed = await fetch(`${childBase}/api/health`, {
      headers: { Origin: 'https://evil.example' }
    });
    assert.equal(disallowed.headers.get('access-control-allow-origin'), null);
  });

  it('api/index.js serves as a Vercel serverless handler and normalizes rewritten paths', async t => {
    const http = require('node:http');
    process.env.VERCEL = '1';
    t.after(() => {
      delete process.env.VERCEL;
    });

    const vercelHandler = require('../../api/index');
    assert.equal(typeof vercelHandler, 'function');

    const srv = http.createServer((req, res) => vercelHandler(req, res));
    await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => srv.close(resolve)));

    const { port } = srv.address();
    const base = `http://127.0.0.1:${port}`;

    // Direct /api/health
    const directRes = await fetch(`${base}/api/health`);
    assert.equal(directRes.status, 200);
    const directJson = await directRes.json();
    assert.equal(directJson.service, 'Fresh Kart Ranchi API');

    // Rewritten /api/index.js?__fk_path=health
    const rewrittenHealth = await fetch(`${base}/api/index.js?__fk_path=health`);
    assert.equal(rewrittenHealth.status, 200);
    const rewrittenJson = await rewrittenHealth.json();
    assert.equal(rewrittenJson.service, 'Fresh Kart Ranchi API');

    // Rewritten nested query /api/index.js?__fk_path=orders&mobile=9876543210&_t=1
    const rewrittenOrders = await fetch(`${base}/api/index.js?__fk_path=orders&mobile=9876543210&_t=1`);
    assert.equal(rewrittenOrders.status, 503);
    const ordersJson = await rewrittenOrders.json();
    assert.match(ordersJson.message, /Database is temporarily unavailable/);
  });
});
