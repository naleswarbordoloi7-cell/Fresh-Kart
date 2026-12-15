const express = require('express');
const { ADMIN_CONFIG } = require('../config');
const {
  getAllOrders,
  getOrderById,
  updateOrder,
  updateOrderStatus,
  deleteOrder,
  getProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  getLocations,
  createLocation,
  updateLocation,
  deleteLocation,
  getSlots,
  createSlot,
  updateSlot,
  deleteSlot,
  getTestimonials,
  createTestimonial,
  updateTestimonial,
  deleteTestimonial,
  getStoreSettings,
  updateStoreSettings
} = require('../db');
const { syncOrderToGoogleSheet } = require('../google-sheets');
const {
  verifyOwner,
  verifyAdminPassword,
  createAdminSessionToken
} = require('../middleware/auth');
const { VALID_ORDER_STATUSES, getErrorStatusCode, buildOrderUpdates } = require('./helpers');

const router = express.Router();
const RESERVED_FLEXIBLE_FIELDS = new Set([
  'id', '_id', '__v', 'createdAt', 'updatedAt', '__proto__', 'constructor', 'prototype'
]);
const LOGIN_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_RATE_LIMIT_MAX_ATTEMPTS = 10;
const MAX_LOGIN_RATE_LIMIT_ENTRIES = 10000;
const loginAttempts = new Map();
const PRODUCT_NUMERIC_BOUNDS = {
  originalPrice: { min: 1, max: Infinity, message: 'originalPrice must be at least 1.' },
  discount: { min: 0, max: 95, message: 'discount must be between 0 and 95.' },
  stock: { min: 0, max: Infinity, message: 'stock must be at least 0.' }
};

function getClientIp(req) {
  if (typeof req.ip === 'string' && req.ip.trim()) {
    return req.ip.trim();
  }
  const forwarded = req.headers && req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function pruneExpiredLoginAttempts(now) {
  for (const [ip, entry] of loginAttempts.entries()) {
    if (now >= entry.resetAt) {
      loginAttempts.delete(ip);
    }
  }
}

function rateLimitAdminLogin(req, res, next) {
  const now = Date.now();
  pruneExpiredLoginAttempts(now);

  const clientIp = getClientIp(req);
  const existing = loginAttempts.get(clientIp);

  if (!existing || now >= existing.resetAt) {
    if (loginAttempts.size >= MAX_LOGIN_RATE_LIMIT_ENTRIES) {
      const oldestKey = loginAttempts.keys().next().value;
      if (oldestKey !== undefined) loginAttempts.delete(oldestKey);
    }
    loginAttempts.set(clientIp, {
      count: 1,
      resetAt: now + LOGIN_RATE_LIMIT_WINDOW_MS
    });
    return next();
  }

  if (existing.count >= LOGIN_RATE_LIMIT_MAX_ATTEMPTS) {
    res.set('Retry-After', String(Math.max(1, Math.ceil((existing.resetAt - now) / 1000))));
    return res.status(429).json({
      success: false,
      message: 'Too many login attempts. Please try again later.'
    });
  }

  existing.count += 1;
  return next();
}

function isSafeFlexibleValue(value) {
  if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return true;
  if (Array.isArray(value)) return value.every(isSafeFlexibleValue);
  if (typeof value !== 'object') return false;
  return Object.entries(value).every(([key, child]) =>
    key !== '__proto__' &&
    key !== 'constructor' &&
    key !== 'prototype' &&
    !key.startsWith('$') &&
    !key.includes('.') &&
    isSafeFlexibleValue(child)
  );
}

function getFlexibleFields(body, knownFields) {
  const fields = {};
  for (const [key, value] of Object.entries(body || {})) {
    if (knownFields.has(key) || RESERVED_FLEXIBLE_FIELDS.has(key)) continue;
    if (key.startsWith('$') || key.includes('.') || !isSafeFlexibleValue(value)) return null;
    fields[key] = value;
  }
  return fields;
}

function parseStrictBoolean(value) {
  if (typeof value === 'boolean') return value;
  if (value === 1 || value === 'true') return true;
  if (value === 0 || value === 'false') return false;
  return null;
}

// Admin Login
router.post('/login', rateLimitAdminLogin, (req, res) => {
  const body = req.body || {};
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const configuredPassword = process.env.ADMIN_PASSWORD || '';
  const sessionSecret = process.env.ADMIN_SESSION_SECRET || '';
  const isPlaceholder = value => /^<[^>]+>$/.test(value);

  if (!email || !password) {
    return res.status(400).json({ success: false, message: 'Owner Gmail and admin password are required.' });
  }
  if (Buffer.byteLength(configuredPassword) < 10 ||
      Buffer.byteLength(sessionSecret) < 32 ||
      isPlaceholder(configuredPassword) ||
      isPlaceholder(sessionSecret)) {
    return res.status(503).json({
      success: false,
      message: 'Admin password login is not configured securely on the server.'
    });
  }
  if (email !== ADMIN_CONFIG.allowedEmail || !verifyAdminPassword(password)) {
    return res.status(401).json({ success: false, message: 'Invalid owner Gmail or admin password.' });
  }

  loginAttempts.delete(getClientIp(req));
  res.json({
    success: true,
    token: createAdminSessionToken(email),
    email
  });
});

// ===================== ORDERS CRUD =====================
router.get('/orders', verifyOwner, async (req, res) => {
  try {
    const orders = await getAllOrders();
    res.json({ success: true, orders });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.get('/orders/:id', verifyOwner, async (req, res) => {
  try {
    const order = await getOrderById(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    res.json({ success: true, order });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.put('/orders/:id', verifyOwner, async (req, res) => {
  const { updates, error } = buildOrderUpdates(req.body);
  if (error) return res.status(400).json({ success: false, message: error });

  try {
    const updatedOrder = await updateOrder(req.params.id, updates);
    if (!updatedOrder) return res.status(404).json({ success: false, message: 'Order not found.' });
    const sheetSync = syncOrderToGoogleSheet(updatedOrder);
    if (process.env.VERCEL) await sheetSync;
    res.json({ success: true, order: updatedOrder });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err?.message || 'Failed to update order.' });
  }
});

router.patch('/orders/:id/status', verifyOwner, async (req, res) => {
  const { id } = req.params;
  const { status } = req.body || {};
  if (!VALID_ORDER_STATUSES.has(status)) {
    return res.status(400).json({ success: false, message: 'Invalid order status' });
  }

  try {
    const updatedOrder = await updateOrderStatus(id, status);
    if (!updatedOrder) return res.status(404).json({ success: false, message: 'Order not found' });
    const sheetSync = syncOrderToGoogleSheet(updatedOrder);
    if (process.env.VERCEL) await sheetSync;
    res.json({ success: true, order: updatedOrder });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err?.message || 'Failed to update order status.' });
  }
});

router.delete('/orders/:id', verifyOwner, async (req, res) => {
  try {
    const found = await deleteOrder(req.params.id);
    if (!found) return res.status(404).json({ success: false, message: 'Order not found.' });
    res.json({ success: true });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

// ===================== PRODUCTS CRUD =====================
router.get('/products', verifyOwner, async (req, res) => {
  try {
    const products = await getProducts({ activeOnly: false });
    res.json({ success: true, products });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.post('/products', verifyOwner, async (req, res) => {
  const body = req.body || {};
  const {
    name, category, unit, originalPrice, discount = 0, stock,
    description, image, active = true, bestSeller = false, todayOffer = false
  } = body;
  const additionalFields = getFlexibleFields(body, new Set([
    'name', 'category', 'unit', 'originalPrice', 'discount', 'stock', 'description', 'image',
    'active', 'bestSeller', 'todayOffer'
  ]));
  const parsedPrice = Number(originalPrice);
  const parsedDiscount = Number(discount);
  const parsedStock = Number(stock);

  if (!additionalFields) {
    return res.status(400).json({ success: false, message: 'Product contains an invalid custom field.' });
  }
  if (!name || !category || !unit || !Number.isFinite(parsedPrice) || parsedPrice < 1 || !Number.isFinite(parsedStock) || parsedStock < 0) {
    return res.status(400).json({ success: false, message: 'Valid name, category, unit, price, and stock are required' });
  }
  if (!Number.isFinite(parsedDiscount) || parsedDiscount < 0 || parsedDiscount > 95) {
    return res.status(400).json({ success: false, message: 'discount must be between 0 and 95.' });
  }

  try {
    const product = await createProduct({
      id: 'p-' + Date.now(),
      name: String(name).trim(),
      category: String(category).trim(),
      unit: String(unit).trim(),
      originalPrice: Math.round(parsedPrice),
      discount: Math.round(parsedDiscount),
      stock: Math.round(parsedStock),
      active: Boolean(active),
      bestSeller: Boolean(bestSeller),
      todayOffer: Boolean(todayOffer),
      description: typeof description === 'string' && description.trim() ? description.trim() : '',
      image: typeof image === 'string' ? image.trim() : '',
      ...additionalFields
    });
    res.status(201).json({ success: true, product });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.patch('/products/:id', verifyOwner, async (req, res) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
    ? req.body
    : {};
  const numericFields = new Set(['originalPrice', 'discount', 'stock']);
  const booleanFields = new Set(['active', 'bestSeller', 'todayOffer']);
  const stringFields = new Set(['name', 'category', 'unit', 'description', 'image']);
  const requiredStringFields = new Set(['name', 'category', 'unit', 'image']);
  const sanitized = {};

  for (const field of numericFields) {
    const rawValue = body[field];
    if (rawValue === undefined) continue;
    if (typeof rawValue === 'boolean' || rawValue === null || (typeof rawValue === 'string' && rawValue.trim() === '')) {
      return res.status(400).json({ success: false, message: `Invalid value for ${field}` });
    }
    const num = Number(rawValue);
    if (!Number.isFinite(num)) {
      return res.status(400).json({ success: false, message: `Invalid value for ${field}` });
    }
    const { min, max, message } = PRODUCT_NUMERIC_BOUNDS[field];
    if (num < min || num > max) {
      return res.status(400).json({ success: false, message });
    }
    sanitized[field] = Math.round(num);
  }

  for (const field of booleanFields) {
    const rawValue = body[field];
    if (rawValue === undefined) continue;
    const parsedBool = parseStrictBoolean(rawValue);
    if (parsedBool === null) {
      return res.status(400).json({ success: false, message: `Invalid value for ${field}` });
    }
    sanitized[field] = parsedBool;
  }

  for (const field of stringFields) {
    const rawValue = body[field];
    if (rawValue === undefined) continue;
    if (typeof rawValue !== 'string') {
      return res.status(400).json({ success: false, message: `Invalid value for ${field}` });
    }
    const trimmed = rawValue.trim();
    if (requiredStringFields.has(field) && !trimmed) {
      return res.status(400).json({ success: false, message: `Invalid value for ${field}` });
    }
    sanitized[field] = trimmed;
  }

  const additionalFields = getFlexibleFields(body, new Set([...numericFields, ...booleanFields, ...stringFields]));
  if (!additionalFields) {
    return res.status(400).json({ success: false, message: 'Product contains an invalid custom field.' });
  }
  Object.assign(sanitized, additionalFields);

  try {
    const result = await updateProduct(req.params.id, sanitized);
    if (result.empty) return res.status(400).json({ success: false, message: 'No valid fields' });
    if (!result.found) return res.status(404).json({ success: false, message: 'Product not found' });
    res.json({ success: true });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.delete('/products/:id', verifyOwner, async (req, res) => {
  try {
    const found = await deleteProduct(req.params.id);
    if (!found) return res.status(404).json({ success: false, message: 'Product not found' });
    res.json({ success: true });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

// ===================== CATEGORIES CRUD =====================
router.get('/categories', verifyOwner, async (req, res) => {
  try {
    const categories = await getCategories({ activeOnly: false });
    res.json({ success: true, categories });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.post('/categories', verifyOwner, async (req, res) => {
  try {
    const category = await createCategory(req.body || {});
    res.status(201).json({ success: true, category });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.patch('/categories/:id', verifyOwner, async (req, res) => {
  try {
    const result = await updateCategory(req.params.id, req.body || {});
    if (!result.found) return res.status(404).json({ success: false, message: 'Category not found.' });
    if (result.empty) return res.status(400).json({ success: false, message: 'No valid fields.' });
    res.json({ success: true, category: result.category });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.delete('/categories/:id', verifyOwner, async (req, res) => {
  try {
    const found = await deleteCategory(req.params.id);
    if (!found) return res.status(404).json({ success: false, message: 'Category not found.' });
    res.json({ success: true });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

// ===================== LOCATIONS CRUD =====================
router.get('/locations', verifyOwner, async (req, res) => {
  try {
    const locations = await getLocations({ activeOnly: false });
    res.json({ success: true, locations });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.post('/locations', verifyOwner, async (req, res) => {
  try {
    const location = await createLocation(req.body || {});
    res.status(201).json({ success: true, location });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.patch('/locations/:id', verifyOwner, async (req, res) => {
  try {
    const result = await updateLocation(req.params.id, req.body || {});
    if (result.empty) return res.status(400).json({ success: false, message: 'No valid fields.' });
    if (!result.found) return res.status(404).json({ success: false, message: 'Location not found.' });
    res.json({ success: true });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.delete('/locations/:id', verifyOwner, async (req, res) => {
  try {
    const found = await deleteLocation(req.params.id);
    if (!found) return res.status(404).json({ success: false, message: 'Location not found.' });
    res.json({ success: true });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

// ===================== SLOTS CRUD =====================
router.get('/slots', verifyOwner, async (req, res) => {
  try {
    const slots = await getSlots();
    res.json({ success: true, slots });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.post('/slots', verifyOwner, async (req, res) => {
  try {
    const slot = await createSlot(req.body || {});
    res.status(201).json({ success: true, slot });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.patch('/slots/:key', verifyOwner, async (req, res) => {
  const body = req.body || {};
  const { enabled, capacity, label, time, cutoffHour } = body;
  const additionalFields = getFlexibleFields(body, new Set(['enabled', 'capacity', 'label', 'time', 'cutoffHour']));
  if (!additionalFields) {
    return res.status(400).json({ success: false, message: 'Slot contains an invalid custom field.' });
  }
  if (enabled !== undefined && typeof enabled !== 'boolean') {
    return res.status(400).json({ success: false, message: 'Slot enabled must be a boolean.' });
  }
  if (capacity !== undefined) {
    const cap = Number(capacity);
    if (!Number.isFinite(cap) || cap < 1) {
      return res.status(400).json({ success: false, message: 'Capacity must be at least 1' });
    }
  }

  try {
    const found = await updateSlot(req.params.key, { ...additionalFields, enabled, capacity, label, time, cutoffHour });
    if (!found) return res.status(404).json({ success: false, message: 'Slot not found' });
    res.json({ success: true });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.delete('/slots/:key', verifyOwner, async (req, res) => {
  try {
    const found = await deleteSlot(req.params.key);
    if (!found) return res.status(404).json({ success: false, message: 'Slot not found.' });
    res.json({ success: true });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

// ===================== TESTIMONIALS CRUD =====================
router.get('/testimonials', verifyOwner, async (req, res) => {
  try {
    const testimonials = await getTestimonials({ activeOnly: false });
    res.json({ success: true, testimonials });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.post('/testimonials', verifyOwner, async (req, res) => {
  try {
    const testimonial = await createTestimonial(req.body || {});
    res.status(201).json({ success: true, testimonial });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.patch('/testimonials/:id', verifyOwner, async (req, res) => {
  try {
    const result = await updateTestimonial(req.params.id, req.body || {});
    if (result.empty) return res.status(400).json({ success: false, message: 'No valid fields.' });
    if (!result.found) return res.status(404).json({ success: false, message: 'Testimonial not found.' });
    res.json({ success: true });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.delete('/testimonials/:id', verifyOwner, async (req, res) => {
  try {
    const found = await deleteTestimonial(req.params.id);
    if (!found) return res.status(404).json({ success: false, message: 'Testimonial not found.' });
    res.json({ success: true });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

// ===================== STORE SETTINGS CRUD =====================
router.get('/settings', verifyOwner, async (req, res) => {
  try {
    const settings = await getStoreSettings();
    res.json({ success: true, settings });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

async function handleUpdateSettings(req, res) {
  try {
    const settings = await updateStoreSettings(req.body || {});
    res.json({ success: true, settings });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
}

router.put('/settings', verifyOwner, handleUpdateSettings);
router.patch('/settings', verifyOwner, handleUpdateSettings);

module.exports = router;
