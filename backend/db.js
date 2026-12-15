const crypto = require('crypto');
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const { DEFAULT_PRODUCTS, DEFAULT_SLOTS } = require('./config');

let databaseInitialized = false;
let databaseReady = false;
let localProducts = null;
let localOrders = null;
let localSlots = null;
let localSlotBookings = null;
const localDataFile = path.join(__dirname, 'data', 'freshkart-data.json');

function mongoUriConfigured() {
  return Boolean((process.env.MONGO_URI || '').trim());
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function initializeLocalData() {
  let saved = null;
  try {
    if (fs.existsSync(localDataFile)) {
      saved = JSON.parse(fs.readFileSync(localDataFile, 'utf8'));
    }
  } catch (error) {
    console.warn('Could not read local fallback database:', error.message);
  }

  localProducts = saved?.products ? clone(saved.products) : clone(DEFAULT_PRODUCTS);
  localOrders = saved?.orders ? clone(saved.orders) : [];
  localSlots = saved?.slots ? clone(DEFAULT_SLOTS.reduce((result, slot) => {
    result[slot.key] = slot;
    return result;
  }, {})) : clone(DEFAULT_SLOTS.reduce((result, slot) => {
    result[slot.key] = slot;
    return result;
  }, {}));
  localSlotBookings = saved?.slotBookings ? clone(saved.slotBookings) : {};
  if (saved?.slots) localSlots = clone(saved.slots);
  databaseInitialized = true;
  databaseReady = true;
}

function saveLocalData() {
  try {
    fs.mkdirSync(path.dirname(localDataFile), { recursive: true });
    fs.writeFileSync(localDataFile, JSON.stringify({
      products: localProducts,
      orders: localOrders,
      slots: localSlots,
      slotBookings: localSlotBookings
    }, null, 2));
  } catch (error) {
    console.warn('Could not persist local fallback database:', error.message);
  }
}

mongoose.connection.on('connected', () => {
  if (databaseInitialized) databaseReady = true;
});
mongoose.connection.on('disconnected', () => {
  databaseReady = false;
});

const productSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  name: { type: String, required: true },
  category: { type: String, required: true },
  unit: { type: String, required: true },
  originalPrice: { type: Number, required: true },
  discount: { type: Number, default: 0 },
  rating: { type: Number, default: 4.8 },
  reviews: { type: Number, default: 10 },
  stock: { type: Number, default: 0 },
  active: { type: Boolean, default: true },
  bestSeller: { type: Boolean, default: false },
  todayOffer: { type: Boolean, default: false },
  description: String,
  image: String
}, {
  strict: false,
  versionKey: false,
  toJSON: {
    transform: (_, result) => {
      result.id = result._id;
      delete result._id;
      return result;
    }
  }
});

const orderItemSchema = new mongoose.Schema({
  id: { type: String, required: true },
  name: { type: String, required: true },
  unit: { type: String, required: true },
  qty: { type: Number, required: true },
  price: { type: Number, required: true }
}, { _id: false, strict: false });

const orderSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  customerName: { type: String, required: true },
  mobile: { type: String, required: true, index: true },
  area: { type: String, required: true },
  address: { type: String, required: true },
  deliveryDate: { type: String, required: true },
  slotKey: { type: String, required: true },
  slotLabel: { type: String, required: true },
  items: { type: [orderItemSchema], required: true },
  subtotal: { type: Number, required: true },
  deliveryFee: { type: Number, required: true },
  grandTotal: { type: Number, required: true },
  deliveryExpense: { type: Number, default: 0 },
  paymentMethod: { type: String, default: 'Cash on Delivery' },
  deliveryPerson: String,
  deliveryNotes: String,
  status: { type: String, default: 'Confirmed' },
  createdAt: { type: String, required: true },
  createdAtSort: { type: Date, required: true }
}, {
  strict: false,
  versionKey: false,
  toJSON: {
    transform: (_, result) => {
      result.id = result._id;
      delete result._id;
      delete result.createdAtSort;
      return result;
    }
  }
});

const slotSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  label: { type: String, required: true },
  time: { type: String, required: true },
  cutoffHour: { type: Number, required: true },
  capacity: { type: Number, required: true },
  enabled: { type: Boolean, default: true }
}, { strict: false, versionKey: false });

const slotBookingSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  count: { type: Number, default: 0 }
}, { versionKey: false });

const Product = mongoose.models.Product || mongoose.model('Product', productSchema);
const Order = mongoose.models.Order || mongoose.model('Order', orderSchema);
const Slot = mongoose.models.Slot || mongoose.model('Slot', slotSchema);
const SlotBooking = mongoose.models.SlotBooking || mongoose.model('SlotBooking', slotBookingSchema);

function sortProducts(products) {
  return products.sort((first, second) => {
    const firstSeed = /^p-(\d+)$/.exec(first.id || first._id);
    const secondSeed = /^p-(\d+)$/.exec(second.id || second._id);
    if (firstSeed && secondSeed) return Number(firstSeed[1]) - Number(secondSeed[1]);
    if (firstSeed) return -1;
    if (secondSeed) return 1;
    return String(first.id || first._id).localeCompare(String(second.id || second._id));
  });
}

async function initDatabase() {
  const mongoUri = (process.env.MONGO_URI || '').trim();
  if (!mongoUri) {
    initializeLocalData();
    console.log('MongoDB URI not configured; using local JSON fallback database.');
    return;
  }

  await mongoose.connect(mongoUri);

  if (await Product.countDocuments() === 0) {
    await Product.insertMany(DEFAULT_PRODUCTS.map(product => ({ ...product, _id: product.id })));
  }

  if (await Slot.countDocuments() === 0) {
    await Slot.insertMany(DEFAULT_SLOTS.map(slot => ({ ...slot, _id: slot.key })));
  }
  databaseInitialized = true;
  databaseReady = true;
}

function isDatabaseReady() {
  if (!mongoUriConfigured()) return databaseReady;
  return databaseReady && mongoose.connection.readyState === 1;
}

async function getBootstrapData() {
  if (!mongoUriConfigured()) {
    const slots = clone(localSlots || {});
    return {
      products: sortProducts(clone(localProducts || [])),
      slots,
      slotBookings: clone(localSlotBookings || {})
    };
  }
  const [products, slotRows, bookings] = await Promise.all([
    Product.find(),
    Slot.find(),
    Order.aggregate([
      { $match: { status: { $ne: 'Cancelled' } } },
      { $group: { _id: { deliveryDate: '$deliveryDate', slotKey: '$slotKey' }, count: { $sum: 1 } } }
    ])
  ]);
  const slots = {};
  for (const slot of slotRows) {
    slots[slot._id] = {
      key: slot._id,
      label: slot.label,
      time: slot.time,
      cutoffHour: slot.cutoffHour,
      capacity: slot.capacity,
      enabled: slot.enabled
    };
  }
  const slotBookings = {};
  for (const booking of bookings) {
    slotBookings[`${booking._id.deliveryDate}|${booking._id.slotKey}`] = booking.count;
  }
  return { products: sortProducts(products), slots, slotBookings };
}

async function placeOrder({ customerName, mobile, area, address, deliveryDate, slotKey, items }) {
  if (!mongoUriConfigured()) {
    const slot = localSlots[slotKey];
    if (!slot || !slot.enabled) throw new Error('Selected delivery slot is disabled or invalid.');

    const bookingKey = `${deliveryDate}|${slotKey}`;
    const nextBookingCount = (localSlotBookings[bookingKey] || 0) + 1;
    if (nextBookingCount > slot.capacity) throw new Error('Selected slot is full for this date.');

    let subtotal = 0;
    const verifiedItems = [];
    for (const item of items) {
      const qty = Number(item.qty);
      if (!Number.isInteger(qty) || qty <= 0) throw new Error('Invalid item quantity.');
      const product = localProducts.find(candidate => candidate.id === (item.id || item.productId));
      if (!product || !product.active) throw new Error('Product unavailable.');
      if (product.stock < qty) throw new Error(`Only ${product.stock} ${product.unit} left for ${product.name}.`);
      const unitPrice = Math.max(1, Math.round(product.originalPrice * (1 - (product.discount || 0) / 100)));
      subtotal += unitPrice * qty;
      verifiedItems.push({ id: product.id, name: product.name, unit: product.unit, qty, price: unitPrice });
      product.stock -= qty;
    }

    if (subtotal < 100) throw new Error('Minimum order amount is ₹100.');
    const deliveryFee = subtotal >= 200 ? 0 : 25;
    const grandTotal = subtotal + deliveryFee;
    const now = new Date();
    const order = {
      id: `FK-${now.getTime().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      customerName,
      mobile,
      area,
      address,
      deliveryDate,
      slotKey,
      slotLabel: `${slot.label} (${slot.time})`,
      items: verifiedItems,
      subtotal,
      deliveryFee,
      grandTotal,
      deliveryExpense: 0,
      paymentMethod: 'Cash on Delivery',
      status: 'Confirmed',
      createdAt: now.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
      createdAtSort: now.toISOString()
    };
    localSlotBookings[bookingKey] = nextBookingCount;
    localOrders.unshift(order);
    saveLocalData();
    return { order, products: sortProducts(clone(localProducts)) };
  }

  const session = await mongoose.startSession();
  let order;
  try {
    await session.withTransaction(async () => {
      const slot = await Slot.findById(slotKey).session(session);
      if (!slot || !slot.enabled) throw new Error('Selected delivery slot is disabled or invalid.');

      const bookingId = `${deliveryDate}|${slotKey}`;
      const booking = await SlotBooking.findOneAndUpdate(
        { _id: bookingId },
        { $inc: { count: 1 } },
        { new: true, upsert: true, session, setDefaultsOnInsert: true }
      );
      if (booking.count > slot.capacity) throw new Error('Selected slot is full for this date.');

      let subtotal = 0;
      const verifiedItems = [];
      for (const item of items) {
        const qty = Number(item.qty);
        if (!Number.isInteger(qty) || qty <= 0) throw new Error('Invalid item quantity.');

        const product = await Product.findById(item.id || item.productId).session(session);
        if (!product || !product.active) throw new Error('Product unavailable.');
        if (product.stock < qty) throw new Error(`Only ${product.stock} ${product.unit} left for ${product.name}.`);

        const unitPrice = Math.max(1, Math.round(product.originalPrice * (1 - (product.discount || 0) / 100)));
        subtotal += unitPrice * qty;
        verifiedItems.push({ id: product.id, name: product.name, unit: product.unit, qty, price: unitPrice });
        product.stock -= qty;
        await product.save({ session });
      }

      if (subtotal < 100) throw new Error('Minimum order amount is ₹100.');
      const deliveryFee = subtotal >= 200 ? 0 : 25;
      const grandTotal = subtotal + deliveryFee;
      const now = new Date();
      const orderId = `FK-${now.getTime().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const createdAt = now.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
      const slotLabel = `${slot.label} (${slot.time})`;
      [order] = await Order.create([{
        _id: orderId,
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
        deliveryExpense: 0,
        paymentMethod: 'Cash on Delivery',
        status: 'Confirmed',
        createdAt,
        createdAtSort: now
      }], { session });
    });
  } finally {
    await session.endSession();
  }

  const products = sortProducts(await Product.find());
  return { order, products };
}

async function getOrdersByMobile(mobile) {
  const cleanMobile = String(mobile || '').trim();
  if (!/^\d{10}$/.test(cleanMobile)) return [];
  if (!mongoUriConfigured()) {
    return localOrders
      .filter(order => order.mobile === cleanMobile)
      .sort((first, second) => String(second.createdAtSort).localeCompare(String(first.createdAtSort)))
      .map(order => clone(order));
  }
  return Order.find({ mobile: cleanMobile }).sort({ createdAtSort: -1 });
}

async function getAllOrders() {
  if (!mongoUriConfigured()) {
    return localOrders
      .slice()
      .sort((first, second) => String(second.createdAtSort).localeCompare(String(first.createdAtSort)))
      .map(order => clone(order));
  }
  return Order.find().sort({ createdAtSort: -1 });
}

async function updateOrder(id, fields) {
  if (!mongoUriConfigured()) {
    const order = localOrders.find(candidate => candidate.id === id);
    if (!order) return null;

    const nextStatus = fields.status || order.status;
    if (nextStatus === 'Cancelled' && order.status !== 'Cancelled') {
      for (const item of order.items) {
        const product = localProducts.find(candidate => candidate.id === item.id);
        if (product) product.stock += item.qty;
      }
      const bookingKey = `${order.deliveryDate}|${order.slotKey}`;
      localSlotBookings[bookingKey] = Math.max(0, (localSlotBookings[bookingKey] || 0) - 1);
    } else if (order.status === 'Cancelled' && nextStatus !== 'Cancelled') {
      for (const item of order.items) {
        const product = localProducts.find(candidate => candidate.id === item.id);
        if (product) product.stock = Math.max(0, product.stock - item.qty);
      }
      const bookingKey = `${order.deliveryDate}|${order.slotKey}`;
      localSlotBookings[bookingKey] = (localSlotBookings[bookingKey] || 0) + 1;
    }

    Object.assign(order, fields);
    saveLocalData();
    return clone(order);
  }

  const session = await mongoose.startSession();
  let updatedOrder = null;
  try {
    await session.withTransaction(async () => {
      const order = await Order.findById(id).session(session);
      if (!order) return;

      const nextStatus = fields.status || order.status;
      if (nextStatus === 'Cancelled' && order.status !== 'Cancelled') {
        for (const item of order.items) {
          await Product.updateOne({ _id: item.id }, { $inc: { stock: item.qty } }, { session });
        }
        await SlotBooking.updateOne(
          { _id: `${order.deliveryDate}|${order.slotKey}`, count: { $gt: 0 } },
          { $inc: { count: -1 } },
          { session }
        );
      } else if (order.status === 'Cancelled' && nextStatus !== 'Cancelled') {
        for (const item of order.items) {
          const product = await Product.findById(item.id).session(session);
          if (product) {
            product.stock = Math.max(0, product.stock - item.qty);
            await product.save({ session });
          }
        }
        await SlotBooking.findOneAndUpdate(
          { _id: `${order.deliveryDate}|${order.slotKey}` },
          { $inc: { count: 1 } },
          { new: true, upsert: true, session, setDefaultsOnInsert: true }
        );
      }

      Object.assign(order, fields);
      await order.save({ session });
      updatedOrder = order;
    });
  } finally {
    await session.endSession();
  }
  return updatedOrder;
}

async function updateOrderStatus(id, status) {
  return updateOrder(id, { status });
}

async function createProduct(fields) {
  if (!mongoUriConfigured()) {
    const product = {
      ...fields,
      id: fields.id,
      active: true,
      bestSeller: true,
      todayOffer: true
    };
    delete product._id;
    localProducts.push(product);
    saveLocalData();
    return clone(product);
  }

  const { id, ...productFields } = fields;
  const product = await Product.create({
    ...productFields,
    _id: id,
    active: true,
    bestSeller: true,
    todayOffer: true
  });
  return product;
}

async function updateProduct(id, fields) {
  const reservedFields = new Set(['id', '_id', '__v', 'createdAt', 'updatedAt']);
  const updates = {};
  for (const [field, value] of Object.entries(fields)) {
    if (reservedFields.has(field) || field.startsWith('$') || field.includes('.')) continue;
    updates[field] = value;
  }
  if (!Object.keys(updates).length) return { empty: true, found: false };
  if (!mongoUriConfigured()) {
    const product = localProducts.find(candidate => candidate.id === id);
    if (!product) return { empty: false, found: false };
    Object.assign(product, updates);
    saveLocalData();
    return { empty: false, found: true };
  }
  const result = await Product.updateOne({ _id: id }, { $set: updates });
  return { empty: false, found: result.matchedCount > 0 };
}

async function deleteProduct(id) {
  if (!mongoUriConfigured()) {
    const index = localProducts.findIndex(candidate => candidate.id === id);
    if (index === -1) return false;
    localProducts.splice(index, 1);
    saveLocalData();
    return true;
  }
  const result = await Product.deleteOne({ _id: id });
  return result.deletedCount > 0;
}

async function updateSlot(key, fields) {
  const reservedFields = new Set(['id', '_id', '__v', 'createdAt', 'updatedAt']);
  const updates = {};
  for (const [field, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    if (reservedFields.has(field) || field.startsWith('$') || field.includes('.')) continue;
    if (field === 'enabled') updates[field] = Boolean(value);
    else if (field === 'capacity') updates[field] = Number(value);
    else updates[field] = value;
  }
  if (!Object.keys(updates).length) return false;
  if (!mongoUriConfigured()) {
    if (!localSlots[key]) return false;
    Object.assign(localSlots[key], updates);
    if (updates.enabled !== undefined) localSlots[key].enabled = Boolean(updates.enabled);
    if (updates.capacity !== undefined) localSlots[key].capacity = Number(updates.capacity);
    saveLocalData();
    return true;
  }
  const result = await Slot.updateOne({ _id: key }, { $set: updates });
  return result.matchedCount > 0;
}

module.exports = {
  initDatabase,
  isDatabaseReady,
  getBootstrapData,
  placeOrder,
  getOrdersByMobile,
  getAllOrders,
  updateOrder,
  updateOrderStatus,
  createProduct,
  updateProduct,
  deleteProduct,
  updateSlot
};
