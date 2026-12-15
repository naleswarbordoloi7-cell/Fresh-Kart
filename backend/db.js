const crypto = require('crypto');
const mongoose = require('mongoose');
const { DEFAULT_PRODUCTS, DEFAULT_SLOTS } = require('./config');

let databaseInitialized = false;
let databaseReady = false;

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

const adminAuthSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  otpHash: String,
  otpExpiresAt: Date,
  accessTokenHash: String,
  sessionExpiresAt: Date
}, { versionKey: false });

const Product = mongoose.models.Product || mongoose.model('Product', productSchema);
const Order = mongoose.models.Order || mongoose.model('Order', orderSchema);
const Slot = mongoose.models.Slot || mongoose.model('Slot', slotSchema);
const SlotBooking = mongoose.models.SlotBooking || mongoose.model('SlotBooking', slotBookingSchema);
const AdminAuth = mongoose.models.AdminAuth || mongoose.model('AdminAuth', adminAuthSchema);

function hashValue(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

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
    throw new Error('MONGO_URI is required to connect to MongoDB Atlas.');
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
  return databaseReady && mongoose.connection.readyState === 1;
}

async function getBootstrapData() {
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
  return Order.find({ mobile: cleanMobile }).sort({ createdAtSort: -1 });
}

async function getAllOrders() {
  return Order.find().sort({ createdAtSort: -1 });
}

async function updateOrderStatus(id, status) {
  const session = await mongoose.startSession();
  let found = false;
  try {
    await session.withTransaction(async () => {
      const order = await Order.findById(id).session(session);
      if (!order) return;

      if (status === 'Cancelled' && order.status !== 'Cancelled') {
        for (const item of order.items) {
          await Product.updateOne({ _id: item.id }, { $inc: { stock: item.qty } }, { session });
        }
        await SlotBooking.updateOne(
          { _id: `${order.deliveryDate}|${order.slotKey}`, count: { $gt: 0 } },
          { $inc: { count: -1 } },
          { session }
        );
      } else if (order.status === 'Cancelled' && status !== 'Cancelled') {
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

      order.status = status;
      await order.save({ session });
      found = true;
    });
  } finally {
    await session.endSession();
  }
  return found;
}

async function createProduct(fields) {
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
  const result = await Product.updateOne({ _id: id }, { $set: updates });
  return { empty: false, found: result.matchedCount > 0 };
}

async function deleteProduct(id) {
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
  const result = await Slot.updateOne({ _id: key }, { $set: updates });
  return result.matchedCount > 0;
}

async function storeAdminOtp(email, otp) {
  await AdminAuth.findOneAndUpdate(
    { _id: email },
    {
      $set: { otpHash: hashValue(otp), otpExpiresAt: new Date(Date.now() + 5 * 60 * 1000) },
    },
    { upsert: true, new: true }
  );
}

async function consumeAdminOtp(email, otp) {
  const accessToken = crypto.randomBytes(32).toString('hex');
  const authRecord = await AdminAuth.findOneAndUpdate(
    { _id: email, otpHash: hashValue(otp), otpExpiresAt: { $gt: new Date() } },
    {
      $set: {
        accessTokenHash: hashValue(accessToken),
        sessionExpiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000)
      },
      $unset: { otpHash: '', otpExpiresAt: '' }
    },
    { new: true }
  );
  return authRecord ? accessToken : null;
}

async function clearAdminOtp(email, otp) {
  await AdminAuth.updateOne(
    { _id: email, otpHash: hashValue(otp) },
    { $unset: { otpHash: '', otpExpiresAt: '' } }
  );
}

async function verifyAdminSession(email, accessToken) {
  const record = await AdminAuth.exists({
    _id: email,
    accessTokenHash: hashValue(accessToken),
    sessionExpiresAt: { $gt: new Date() }
  });
  return Boolean(record);
}

module.exports = {
  initDatabase,
  isDatabaseReady,
  getBootstrapData,
  placeOrder,
  getOrdersByMobile,
  getAllOrders,
  updateOrderStatus,
  createProduct,
  updateProduct,
  deleteProduct,
  updateSlot,
  storeAdminOtp,
  consumeAdminOtp,
  clearAdminOtp,
  verifyAdminSession
};
