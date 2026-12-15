const express = require('express');
const { ADMIN_CONFIG } = require('../config');
const {
  updateOrderStatus,
  getAllOrders,
  createProduct,
  updateProduct,
  deleteProduct,
  updateSlot
} = require('../db');
const { syncOrderToGoogleSheet } = require('../google-sheets');
const {
  verifyOwner,
  verifyAdminPassword,
  createAdminSessionToken
} = require('../middleware/auth');

const router = express.Router();
const VALID_ORDER_STATUSES = new Set(['Confirmed', 'Packed', 'Out for Delivery', 'Delivered', 'Cancelled']);
const RESERVED_FLEXIBLE_FIELDS = new Set([
  'id', '_id', '__v', 'createdAt', 'updatedAt', '__proto__', 'constructor', 'prototype'
]);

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

router.post('/login', (req, res) => {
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

  res.json({
    success: true,
    token: createAdminSessionToken(email),
    email
  });
});

// 4B. Admin: Fetch All Customer Orders (Owner Authenticated Only)
router.get('/orders', verifyOwner, async (req, res) => {
  try {
    const orders = await getAllOrders();
    res.json({ success: true, orders });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 5. Admin: Update Order Status (Cancelling restores stock automatically)
router.patch('/orders/:id/status', verifyOwner, async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  if (!VALID_ORDER_STATUSES.has(status)) {
    return res.status(400).json({ success: false, message: 'Invalid order status' });
  }

  try {
    const updatedOrder = await updateOrderStatus(id, status);
    if (!updatedOrder) return res.status(404).json({ success: false, message: 'Order not found' });
    syncOrderToGoogleSheet(updatedOrder);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// 6. Admin: Add New Product
router.post('/products', verifyOwner, async (req, res) => {
  const body = req.body || {};
  const { name, category, unit, originalPrice, discount = 15, stock, description, image } = body;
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
  if (!name || !category || !unit || !Number.isFinite(parsedPrice) || parsedPrice <= 0 || !Number.isFinite(parsedStock) || parsedStock < 0) {
    return res.status(400).json({ success: false, message: 'Valid name, category, unit, price, and stock are required' });
  }

  try {
    const product = await createProduct({
      id: 'p-' + Date.now(),
      name: String(name).trim(),
      category: String(category).trim(),
      unit: String(unit).trim(),
      originalPrice: Math.round(parsedPrice),
      discount: Number.isFinite(parsedDiscount) ? Math.min(95, Math.max(0, Math.round(parsedDiscount))) : 15,
      stock: Math.round(parsedStock),
      description: description || `Fresh ${name} from Sah Fruits for Ranchi delivery.`,
      image: image || 'https://images.unsplash.com/photo-1610832958506-aa56368176cf?auto=format&fit=crop&w=1000&q=92',
      ...additionalFields
    });
    res.status(201).json({ success: true, product });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 7. Admin: Update Product Price / Discount / Stock / Image
router.patch('/products/:id', verifyOwner, async (req, res) => {
  const body = req.body || {};
  const allowedFields = ['originalPrice', 'discount', 'stock', 'active', 'bestSeller', 'todayOffer'];
  const sanitized = {};

  for (const field of allowedFields) {
    if (body[field] !== undefined) {
      if (typeof body[field] === 'boolean') {
        sanitized[field] = body[field];
      } else {
        const num = Number(body[field]);
        if (!Number.isFinite(num)) {
          return res.status(400).json({ success: false, message: `Invalid value for ${field}` });
        }
        sanitized[field] = num;
      }
    }
  }

  if (body.image !== undefined) {
    const imgVal = typeof body.image === 'string' ? body.image.trim() : '';
    if (!imgVal) {
      return res.status(400).json({ success: false, message: 'Invalid value for image' });
    }
    sanitized.image = imgVal;
  }

  const additionalFields = getFlexibleFields(body, new Set([...allowedFields, 'image']));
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
    res.status(500).json({ success: false, message: err.message });
  }
});

// 8. Admin: Delete Product
router.delete('/products/:id', verifyOwner, async (req, res) => {
  try {
    const found = await deleteProduct(req.params.id);
    if (!found) return res.status(404).json({ success: false, message: 'Product not found' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 9. Admin: Update Delivery Slot Config
router.patch('/slots/:key', verifyOwner, async (req, res) => {
  const body = req.body || {};
  const { enabled, capacity } = body;
  const additionalFields = getFlexibleFields(body, new Set(['enabled', 'capacity']));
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
    const found = await updateSlot(req.params.key, { ...additionalFields, enabled, capacity });
    if (!found) return res.status(404).json({ success: false, message: 'Slot not found' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
