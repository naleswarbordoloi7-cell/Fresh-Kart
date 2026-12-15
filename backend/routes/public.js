const express = require('express');
const {
  isDatabaseReady,
  getBootstrapData,
  placeOrder,
  getOrdersByMobile,
  updateOrder
} = require('../db');
const { verifyOwner } = require('../middleware/auth');
const { syncOrderToGoogleSheet } = require('../google-sheets');

const router = express.Router();
const VALID_ORDER_STATUSES = new Set(['Confirmed', 'Packed', 'Out for Delivery', 'Delivered', 'Cancelled']);
const ORDER_UPDATE_FIELDS = new Set([
  'status',
  'deliveryExpense',
  'paymentMethod',
  'deliveryPerson',
  'deliveryNotes',
  'slotLabel',
  'area',
  'address'
]);

// Health Check
router.get('/health', (req, res) => {
  const databaseReady = isDatabaseReady();
  res.json({
    status: databaseReady ? 'ok' : 'degraded',
    service: 'Fresh Kart Ranchi API',
    db: databaseReady ? 'connected' : 'disconnected'
  });
});

// 1. Initial Bootstrap Data (Products + Slots + Orders)
router.get('/bootstrap', async (req, res) => {
  try {
    const data = await getBootstrapData();
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 3. Place New Order (Atomic Stock Deduction + Slot Capacity Validation)
router.post('/orders', async (req, res) => {
  const { customerName, mobile, area, address, deliveryDate, slotKey, items } = req.body;

  if (!customerName || !mobile || !area || !address || !deliveryDate || !slotKey || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ success: false, message: 'All order fields and items are required.' });
  }

  try {
    const result = await placeOrder({ customerName, mobile, area, address, deliveryDate, slotKey, items });
    syncOrderToGoogleSheet(result.order);
    res.status(201).json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

router.put('/orders/:id', verifyOwner, async (req, res) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
    ? req.body
    : {};
  const updates = {};

  for (const [field, value] of Object.entries(body)) {
    if (!ORDER_UPDATE_FIELDS.has(field)) {
      return res.status(400).json({ success: false, message: `Unsupported order field: ${field}` });
    }

    if (field === 'status') {
      if (!VALID_ORDER_STATUSES.has(value)) {
        return res.status(400).json({ success: false, message: 'Invalid order status.' });
      }
      updates.status = value;
    } else if (field === 'deliveryExpense') {
      const expense = Number(value);
      if (!Number.isFinite(expense) || expense < 0) {
        return res.status(400).json({ success: false, message: 'Delivery expense must be a non-negative number.' });
      }
      updates.deliveryExpense = expense;
    } else {
      if (typeof value !== 'string' || value.length > 1000) {
        return res.status(400).json({ success: false, message: `Invalid value for ${field}.` });
      }
      updates[field] = value.trim();
    }
  }

  if (!Object.keys(updates).length) {
    return res.status(400).json({ success: false, message: 'At least one valid order field is required.' });
  }

  try {
    const updatedOrder = await updateOrder(req.params.id, updates);
    if (!updatedOrder) return res.status(404).json({ success: false, message: 'Order not found.' });
    syncOrderToGoogleSheet(updatedOrder);
    res.json({ success: true, order: updatedOrder });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// 4. Customer Orders Lookup by Mobile (strictly requires 10-digit mobile number)
router.get('/orders', async (req, res) => {
  const mobile = (req.query.mobile || '').trim();
  if (!/^\d{10}$/.test(mobile)) {
    return res.status(400).json({
      success: false,
      message: 'Valid 10-digit mobile number is required to view orders.',
      orders: []
    });
  }

  try {
    const orders = await getOrdersByMobile(mobile);
    res.json({ success: true, orders });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
