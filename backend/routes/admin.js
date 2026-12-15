const express = require('express');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const { ADMIN_CONFIG } = require('../config');
const {
  updateOrderStatus,
  getAllOrders,
  createProduct,
  updateProduct,
  deleteProduct,
  updateSlot,
  storeAdminOtp,
  consumeAdminOtp,
  clearAdminOtp
} = require('../db');
const { verifyOwner } = require('../middleware/auth');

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

const transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 587,
  secure: false,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});

// 2A. Admin: Send a one-time OTP to the owner Gmail address
router.post('/send-otp', async (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  if (email !== ADMIN_CONFIG.allowedEmail) {
    return res.status(403).json({
      success: false,
      message: 'Access Denied: Only Freshkartranchi@gmail.com (Owner Gmail) can receive Admin OTP.'
    });
  }

  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    return res.status(500).json({
      success: false,
      message: 'Gmail SMTP is not configured on the server (EMAIL_USER / EMAIL_PASS are required).'
    });
  }

  const otp = crypto.randomInt(100000, 1000000).toString();
  try {
    await storeAdminOtp(email, otp);
    await transporter.sendMail({
      from: `"Fresh Kart Admin" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: 'Fresh Kart Admin Login OTP',
      text: `Your Fresh Kart Admin OTP is ${otp}. It is valid for 5 minutes.`,
      html: `<h2>Your Fresh Kart Admin OTP is: <b>${otp}</b></h2><p>Valid for 5 minutes.</p>`
    });
    res.json({
      success: true,
      message: 'A new unique OTP has been sent to Freshkartranchi@gmail.com. Check your Gmail inbox.'
    });
  } catch (err) {
    await clearAdminOtp(email, otp);
    console.error('Admin OTP send error:', err);
    res.status(500).json({ success: false, message: 'Failed to send OTP. Check Gmail SMTP settings.' });
  }
});

// 2B. Admin: Verify the one-time OTP and issue a session token
router.post('/verify-otp', async (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const otp = (req.body.otp || '').trim();

  if (email !== ADMIN_CONFIG.allowedEmail) {
    return res.status(403).json({
      success: false,
      message: 'Access Denied: Only Freshkartranchi@gmail.com can access Admin Panel.'
    });
  }

  if (!/^\d{6}$/.test(otp)) {
    return res.status(400).json({ success: false, message: 'Please enter the valid OTP received in your Gmail.' });
  }

  try {
    const accessToken = await consumeAdminOtp(email, otp);
    if (!accessToken) {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired OTP. Please request a new OTP.'
      });
    }

    res.json({
      success: true,
      accessToken,
      email
    });
  } catch (err) {
    console.error('Admin OTP verification error:', err);
    res.status(500).json({ success: false, message: 'Unable to verify OTP. Please try again.' });
  }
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
    const found = await updateOrderStatus(id, status);
    if (!found) return res.status(404).json({ success: false, message: 'Order not found' });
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
