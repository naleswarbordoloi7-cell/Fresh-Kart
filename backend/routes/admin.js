const express = require('express');
const { ADMIN_CONFIG } = require('../config');
const { supabase, isSupabaseAuthConfigured } = require('../supabase');
const { updateOrderStatus, getAllOrders, createProduct, updateProduct, deleteProduct, updateSlot } = require('../db');
const { verifyOwner } = require('../middleware/auth');

const router = express.Router();
const VALID_ORDER_STATUSES = new Set(['Confirmed', 'Packed', 'Out for Delivery', 'Delivered', 'Cancelled']);

// 2A. Admin: Send Fresh One-Time OTP to Owner Gmail via Supabase
router.post('/send-otp', async (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  if (email !== ADMIN_CONFIG.allowedEmail) {
    return res.status(403).json({
      success: false,
      message: 'Access Denied: Only Freshkartranchi@gmail.com (Owner Gmail) can receive Admin OTP.'
    });
  }

  if (!isSupabaseAuthConfigured()) {
    return res.status(500).json({
      success: false,
      message: 'Supabase Auth is not configured on the server (.env missing NEXT_PUBLIC_SUPABASE_URL / KEY).'
    });
  }

  try {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: true
      }
    });

    if (error) {
      const status = error.status === 429 ? 429 : 400;
      return res.status(status).json({ success: false, message: error.message });
    }

    res.json({
      success: true,
      message: 'A new unique OTP has been sent to Freshkartranchi@gmail.com. Check your Gmail inbox.'
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to send OTP' });
  }
});

// 2B. Admin: Verify Supabase Email OTP & Issue Session Token
router.post('/verify-otp', async (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const otp = (req.body.otp || '').trim();

  if (email !== ADMIN_CONFIG.allowedEmail) {
    return res.status(403).json({
      success: false,
      message: 'Access Denied: Only Freshkartranchi@gmail.com can access Admin Panel.'
    });
  }

  if (!otp || otp.length < 6) {
    return res.status(400).json({ success: false, message: 'Please enter the valid OTP received in your Gmail.' });
  }

  if (!isSupabaseAuthConfigured()) {
    return res.status(500).json({ success: false, message: 'Supabase Auth is not configured on the server.' });
  }

  try {
    let result = await supabase.auth.verifyOtp({
      email,
      token: otp,
      type: 'email'
    });

    if (result.error) {
      const signupRetry = await supabase.auth.verifyOtp({
        email,
        token: otp,
        type: 'signup'
      });
      if (!signupRetry.error) {
        result = signupRetry;
      }
    }

    if (result.error || !result.data?.session?.access_token) {
      return res.status(401).json({
        success: false,
        message: result.error?.message || 'Invalid or expired OTP. Please request a new OTP.'
      });
    }

    res.json({
      success: true,
      accessToken: result.data.session.access_token,
      email: result.data.user?.email || email
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'OTP verification failed' });
  }
});

// 2C. Legacy PIN Login Verification (kept for backward compatibility)
router.post('/login', (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const pin = (req.body.pin || '').trim();

  if (email !== ADMIN_CONFIG.allowedEmail) {
    return res.status(403).json({ success: false, message: 'Only Freshkartranchi@gmail.com can access Admin Panel.' });
  }
  if (pin !== ADMIN_CONFIG.ownerPin) {
    return res.status(401).json({ success: false, message: 'Invalid Owner PIN.' });
  }
  res.json({ success: true, message: 'Owner verified successfully' });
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
  const { name, category, unit, originalPrice, discount = 15, stock, description, image } = req.body;
  const parsedPrice = Number(originalPrice);
  const parsedDiscount = Number(discount);
  const parsedStock = Number(stock);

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
      image: image || 'https://images.unsplash.com/photo-1610832958506-aa56368176cf?auto=format&fit=crop&w=1000&q=92'
    });
    res.status(201).json({ success: true, product });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 7. Admin: Update Product Price / Discount / Stock / Image
router.patch('/products/:id', verifyOwner, async (req, res) => {
  const allowedFields = ['originalPrice', 'discount', 'stock', 'active', 'bestSeller', 'todayOffer'];
  const sanitized = {};

  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      if (typeof req.body[field] === 'boolean') {
        sanitized[field] = req.body[field];
      } else {
        const num = Number(req.body[field]);
        if (!Number.isFinite(num)) {
          return res.status(400).json({ success: false, message: `Invalid value for ${field}` });
        }
        sanitized[field] = num;
      }
    }
  }

  if (req.body.image !== undefined) {
    const imgVal = typeof req.body.image === 'string' ? req.body.image.trim() : '';
    if (!imgVal) {
      return res.status(400).json({ success: false, message: 'Invalid value for image' });
    }
    sanitized.image = imgVal;
  }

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
  const { enabled, capacity } = req.body;
  if (capacity !== undefined) {
    const cap = Number(capacity);
    if (!Number.isFinite(cap) || cap < 1) {
      return res.status(400).json({ success: false, message: 'Capacity must be at least 1' });
    }
  }

  try {
    const found = await updateSlot(req.params.key, { enabled, capacity });
    if (!found) return res.status(404).json({ success: false, message: 'Slot not found' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
