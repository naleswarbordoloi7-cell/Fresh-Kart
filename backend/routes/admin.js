const express = require('express');
const { ADMIN_CONFIG } = require('../config');
const { db, formatProduct } = require('../db');
const { verifyOwner } = require('../middleware/auth');

const router = express.Router();
const VALID_ORDER_STATUSES = new Set(['Confirmed', 'Packed', 'Out for Delivery', 'Delivered', 'Cancelled']);

// 2. Admin Owner Login Verification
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

// 5. Admin: Update Order Status (Cancelling restores stock automatically)
router.patch('/orders/:id/status', verifyOwner, (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  if (!VALID_ORDER_STATUSES.has(status)) {
    return res.status(400).json({ success: false, message: 'Invalid order status' });
  }

  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

  const updateTx = db.transaction(() => {
    if (status === 'Cancelled' && order.status !== 'Cancelled') {
      const items = JSON.parse(order.itemsJson || '[]');
      for (const it of items) {
        db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(it.qty, it.id);
      }
    }
    db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, id);
  });

  updateTx();
  res.json({ success: true });
});

// 6. Admin: Add New Product
router.post('/products', verifyOwner, (req, res) => {
  const { name, category, unit, originalPrice, discount = 15, stock, description, image } = req.body;
  const parsedPrice = Number(originalPrice);
  const parsedDiscount = Number(discount);
  const parsedStock = Number(stock);

  if (!name || !category || !unit || !Number.isFinite(parsedPrice) || parsedPrice <= 0 || !Number.isFinite(parsedStock) || parsedStock < 0) {
    return res.status(400).json({ success: false, message: 'Valid name, category, unit, price, and stock are required' });
  }

  const id = 'p-' + Date.now();
  db.prepare(`
    INSERT INTO products (id, name, category, unit, originalPrice, discount, rating, reviews, stock, active, bestSeller, todayOffer, description, image)
    VALUES (?, ?, ?, ?, ?, ?, 4.8, 10, ?, 1, 1, 1, ?, ?)
  `).run(
    id,
    String(name).trim(),
    String(category).trim(),
    String(unit).trim(),
    Math.round(parsedPrice),
    Number.isFinite(parsedDiscount) ? Math.min(95, Math.max(0, Math.round(parsedDiscount))) : 15,
    Math.round(parsedStock),
    description || `Fresh ${name} for Ranchi delivery.`,
    image || 'https://images.unsplash.com/photo-1610832958506-aa56368176cf?auto=format&fit=crop&w=1000&q=92'
  );

  const product = formatProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(id));
  res.status(201).json({ success: true, product });
});

// 7. Admin: Update Product Price / Discount / Stock
router.patch('/products/:id', verifyOwner, (req, res) => {
  const { id } = req.params;
  const allowedFields = ['originalPrice', 'discount', 'stock', 'active', 'bestSeller', 'todayOffer'];
  const updates = [];
  const values = [];

  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      updates.push(`${field} = ?`);
      if (typeof req.body[field] === 'boolean') {
        values.push(req.body[field] ? 1 : 0);
      } else {
        const num = Number(req.body[field]);
        if (!Number.isFinite(num)) {
          return res.status(400).json({ success: false, message: `Invalid value for ${field}` });
        }
        values.push(num);
      }
    }
  }

  if (updates.length === 0) return res.status(400).json({ success: false, message: 'No valid fields' });
  values.push(id);
  const info = db.prepare(`UPDATE products SET ${updates.join(', ')} WHERE id = ?`).run(...values);
  if (info.changes === 0) return res.status(404).json({ success: false, message: 'Product not found' });
  res.json({ success: true });
});

// 8. Admin: Delete Product
router.delete('/products/:id', verifyOwner, (req, res) => {
  const info = db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ success: false, message: 'Product not found' });
  res.json({ success: true });
});

// 9. Admin: Update Delivery Slot Config
router.patch('/slots/:key', verifyOwner, (req, res) => {
  const { key } = req.params;
  const { enabled, capacity } = req.body;

  if (enabled !== undefined) {
    db.prepare('UPDATE slots SET enabled = ? WHERE key = ?').run(enabled ? 1 : 0, key);
  }
  if (capacity !== undefined) {
    const cap = Number(capacity);
    if (!Number.isFinite(cap) || cap < 1) {
      return res.status(400).json({ success: false, message: 'Capacity must be at least 1' });
    }
    db.prepare('UPDATE slots SET capacity = ? WHERE key = ?').run(Math.round(cap), key);
  }
  res.json({ success: true });
});

module.exports = router;
