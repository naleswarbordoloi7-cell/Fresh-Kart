const express = require('express');
const {
  isDatabaseReady,
  getBootstrapData,
  getProducts,
  getCategories,
  getLocations,
  getSlots,
  getTestimonials,
  getStoreSettings,
  placeOrder,
  getOrdersByMobile,
  updateOrder
} = require('../db');
const { verifyOwner } = require('../middleware/auth');
const { syncOrderToGoogleSheet } = require('../google-sheets');
const { isNonEmptyString, getErrorStatusCode, buildOrderUpdates } = require('./helpers');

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

// Initial Bootstrap Data (All Storefront Collections from DB)
router.get('/bootstrap', async (req, res) => {
  try {
    const data = await getBootstrapData();
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

// Public Read Endpoints
router.get('/products', async (req, res) => {
  try {
    let products = await getProducts({ activeOnly: true });
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    if (category && category !== 'All') {
      products = products.filter(p => p.category === category);
    }
    res.json({ success: true, products });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.get('/categories', async (req, res) => {
  try {
    const categories = await getCategories({ activeOnly: true });
    res.json({ success: true, categories });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.get('/locations', async (req, res) => {
  try {
    const locations = await getLocations({ activeOnly: true });
    res.json({ success: true, locations });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.get('/slots', async (req, res) => {
  try {
    const slots = await getSlots();
    res.json({ success: true, slots });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.get('/testimonials', async (req, res) => {
  try {
    const testimonials = await getTestimonials({ activeOnly: true });
    res.json({ success: true, testimonials });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

router.get('/settings', async (req, res) => {
  try {
    const settings = await getStoreSettings();
    res.json({ success: true, settings });
  } catch (err) {
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

// Place New Order (Atomic Stock Deduction + Slot Capacity Validation)
router.post('/orders', async (req, res) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
    ? req.body
    : {};
  const { customerName, mobile, area, address, deliveryDate, slotKey, items } = body;

  if (
    !isNonEmptyString(customerName) ||
    !isNonEmptyString(mobile) ||
    !isNonEmptyString(area) ||
    !isNonEmptyString(address) ||
    !isNonEmptyString(deliveryDate) ||
    !isNonEmptyString(slotKey) ||
    !Array.isArray(items) ||
    items.length === 0
  ) {
    return res.status(400).json({ success: false, message: 'All order fields and items are required.' });
  }

  try {
    const result = await placeOrder({
      customerName: customerName.trim(),
      mobile: mobile.trim(),
      area: area.trim(),
      address: address.trim(),
      deliveryDate: deliveryDate.trim(),
      slotKey: slotKey.trim(),
      items
    });
    const sheetSync = syncOrderToGoogleSheet(result.order);
    if (process.env.VERCEL) await sheetSync;
    res.status(201).json({ success: true, ...result });
  } catch (err) {
    const status = getErrorStatusCode(err);
    res.status(status).json({ success: false, message: err?.message || 'Failed to place order.' });
  }
});

// Owner Order Update Alias (kept for backwards compatibility)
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

// Customer Orders Lookup by Mobile (strictly requires 10-digit mobile number)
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
    res.status(getErrorStatusCode(err)).json({ success: false, message: err.message });
  }
});

module.exports = router;
