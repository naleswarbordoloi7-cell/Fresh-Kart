const express = require('express');
const { db, formatProduct, formatOrder } = require('../db');

const router = express.Router();

// Health Check
router.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'Fresh Kart Ranchi API' });
});

// 1. Initial Bootstrap Data (Products + Slots + Orders)
router.get('/bootstrap', (req, res) => {
  const products = db.prepare('SELECT * FROM products').all().map(formatProduct);
  const slotRows = db.prepare('SELECT * FROM slots').all();
  const slots = {};
  slotRows.forEach(s => {
    slots[s.key] = { ...s, enabled: Boolean(s.enabled) };
  });
  const orders = db.prepare('SELECT * FROM orders ORDER BY rowid DESC').all().map(formatOrder);
  res.json({ success: true, products, slots, orders });
});

// 3. Place New Order (Atomic Stock Deduction + Slot Capacity Validation)
router.post('/orders', (req, res) => {
  const { customerName, mobile, area, address, deliveryDate, slotKey, items } = req.body;

  if (!customerName || !mobile || !area || !address || !deliveryDate || !slotKey || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ success: false, message: 'All order fields and items are required.' });
  }

  try {
    const placeOrderTx = db.transaction(() => {
      const slot = db.prepare('SELECT * FROM slots WHERE key = ?').get(slotKey);
      if (!slot || !slot.enabled) {
        throw new Error('Selected delivery slot is disabled or invalid.');
      }

      const bookedCount = db.prepare(`
        SELECT COUNT(*) AS cnt FROM orders
        WHERE deliveryDate = ? AND slotKey = ? AND status != 'Cancelled'
      `).get(deliveryDate, slotKey).cnt;

      if (bookedCount >= slot.capacity) {
        throw new Error('Selected slot is full for this date.');
      }

      let subtotal = 0;
      const verifiedItems = [];

      for (const item of items) {
        const qty = Number(item.qty);
        if (!Number.isInteger(qty) || qty <= 0) {
          throw new Error('Invalid item quantity.');
        }

        const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(item.id || item.productId);
        if (!prod || !prod.active) {
          throw new Error('Product not available.');
        }
        if (prod.stock < qty) {
          throw new Error(`Insufficient stock for ${prod.name}. Only ${prod.stock} left.`);
        }

        const unitPrice = Math.max(1, Math.round(prod.originalPrice * (1 - (prod.discount || 0) / 100)));
        subtotal += unitPrice * qty;

        verifiedItems.push({
          id: prod.id,
          name: prod.name,
          unit: prod.unit,
          qty,
          price: unitPrice
        });

        db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?').run(qty, prod.id);
      }

      if (subtotal < 100) {
        throw new Error('Minimum order amount is ₹100.');
      }

      const deliveryFee = subtotal >= 200 ? 0 : 25;
      const grandTotal = subtotal + deliveryFee;
      const orderId = 'FK-' + String(Math.floor(100000 + Math.random() * 900000));
      const slotLabel = `${slot.label} (${slot.time})`;
      const createdAt = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

      db.prepare(`
        INSERT INTO orders (id, customerName, mobile, area, address, deliveryDate, slotKey, slotLabel, itemsJson, subtotal, deliveryFee, grandTotal, status, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Confirmed', ?)
      `).run(orderId, customerName, mobile, area, address, deliveryDate, slotKey, slotLabel, JSON.stringify(verifiedItems), subtotal, deliveryFee, grandTotal, createdAt);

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

    const newOrder = placeOrderTx();
    const updatedProducts = db.prepare('SELECT * FROM products').all().map(formatProduct);
    res.status(201).json({ success: true, order: newOrder, products: updatedProducts });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// 4. Customer Orders Lookup by Mobile
router.get('/orders', (req, res) => {
  const mobile = (req.query.mobile || '').trim();
  const rows = mobile
    ? db.prepare('SELECT * FROM orders WHERE mobile = ? ORDER BY rowid DESC').all(mobile)
    : db.prepare('SELECT * FROM orders ORDER BY rowid DESC').all();
  res.json({ success: true, orders: rows.map(formatOrder) });
});

module.exports = router;
