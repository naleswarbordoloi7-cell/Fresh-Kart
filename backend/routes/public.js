const express = require('express');
const { isDatabaseReady, getBootstrapData, placeOrder, getOrdersByMobile } = require('../db');

const router = express.Router();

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
    res.status(201).json({ success: true, ...result });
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
