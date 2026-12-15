const crypto = require('crypto');
const mongoose = require('mongoose');
const { getTodayISTDateString, isSlotPastCutoff } = require('./config');

let databaseInitialized = false;
let databaseReady = false;
let connectPromise = null;
let bookingsReconciled = false;

function createHttpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

mongoose.connection.on('connected', () => {
  if (databaseInitialized) databaseReady = true;
});
mongoose.connection.on('disconnected', () => {
  databaseReady = false;
  bookingsReconciled = false;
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
  key: { type: String },
  label: { type: String, required: true },
  time: { type: String, required: true },
  cutoffHour: { type: Number, required: true },
  capacity: { type: Number, required: true },
  enabled: { type: Boolean, default: true }
}, {
  strict: false,
  versionKey: false,
  toJSON: {
    transform: (_, result) => {
      result.key = result.key || result._id;
      result.id = result._id;
      delete result._id;
      return result;
    }
  }
});

const slotBookingSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  count: { type: Number, default: 0 }
}, { versionKey: false });

const categorySchema = new mongoose.Schema({
  _id: { type: String, required: true },
  name: { type: String, required: true },
  image: { type: String, default: '' },
  bg: { type: String, default: 'from-emerald-50 to-lime-50' },
  sortOrder: { type: Number, default: 0 },
  active: { type: Boolean, default: true }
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

const locationSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  name: { type: String, required: true },
  pin: { type: String, required: true },
  city: { type: String, default: 'Ranchi' },
  note: { type: String, default: '' },
  active: { type: Boolean, default: true }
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

const testimonialSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  name: { type: String, required: true },
  area: { type: String, required: true },
  rating: { type: Number, default: 5 },
  quote: { type: String, required: true },
  active: { type: Boolean, default: true }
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

const storeSettingSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  brandName: { type: String, required: true },
  subBrand: { type: String, default: '' },
  city: { type: String, default: '' },
  phoneDisplay: { type: String, default: '' },
  whatsappDigits: { type: String, default: '' },
  supportEmail: { type: String, default: '' },
  minOrderAmount: { type: Number, required: true },
  freeDeliveryThreshold: { type: Number, required: true },
  deliveryFee: { type: Number, required: true },
  heroBadge: { type: String, default: '' },
  heroTitle: { type: String, default: '' },
  heroSubtitle: { type: String, default: '' },
  heroImage: { type: String, default: '' },
  promoBadge: { type: String, default: '' },
  promoTitle: { type: String, default: '' },
  promoSubtitle: { type: String, default: '' },
  promoCategory: { type: String, default: '' }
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

const Product = mongoose.models.Product || mongoose.model('Product', productSchema);
const Order = mongoose.models.Order || mongoose.model('Order', orderSchema);
const Slot = mongoose.models.Slot || mongoose.model('Slot', slotSchema);
const SlotBooking = mongoose.models.SlotBooking || mongoose.model('SlotBooking', slotBookingSchema);
const Category = mongoose.models.Category || mongoose.model('Category', categorySchema);
const Location = mongoose.models.Location || mongoose.model('Location', locationSchema);
const Testimonial = mongoose.models.Testimonial || mongoose.model('Testimonial', testimonialSchema);
const StoreSetting = mongoose.models.StoreSetting || mongoose.model('StoreSetting', storeSettingSchema);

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

function isValidCalendarDate(dateString) {
  if (typeof dateString !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
    return false;
  }
  const [year, month, day] = dateString.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function validateAndNormalizeOrderInput({ customerName, mobile, area, address, deliveryDate, slotKey, items }) {
  const cleanName = typeof customerName === 'string' ? customerName.trim() : '';
  const cleanMobile = typeof mobile === 'string' ? mobile.trim() : '';
  const cleanArea = typeof area === 'string' ? area.trim() : '';
  const cleanAddress = typeof address === 'string' ? address.trim() : '';
  const cleanDate = typeof deliveryDate === 'string' ? deliveryDate.trim() : '';
  const cleanSlotKey = typeof slotKey === 'string' ? slotKey.trim() : '';

  if (!cleanName || !cleanArea || !cleanAddress || !cleanSlotKey) {
    throw createHttpError('All order fields and items are required.', 400);
  }
  if (!/^\d{10}$/.test(cleanMobile)) {
    throw createHttpError('Valid 10-digit mobile number is required.', 400);
  }
  if (!isValidCalendarDate(cleanDate)) {
    throw createHttpError('Valid delivery date in YYYY-MM-DD format is required.', 400);
  }
  if (cleanDate < getTodayISTDateString()) {
    throw createHttpError('Delivery date cannot be in the past.', 400);
  }
  if (!Array.isArray(items) || items.length === 0) {
    throw createHttpError('Order must contain at least one item.', 400);
  }

  for (const item of items) {
    if (!item || typeof item !== 'object') {
      throw createHttpError('Invalid order item.', 400);
    }
    const productId = typeof (item.id || item.productId) === 'string' ? (item.id || item.productId).trim() : '';
    const qty = Number(item.qty);
    if (!productId || !Number.isInteger(qty) || qty <= 0) {
      throw createHttpError('Invalid item quantity.', 400);
    }
  }

  return {
    customerName: cleanName,
    mobile: cleanMobile,
    area: cleanArea,
    address: cleanAddress,
    deliveryDate: cleanDate,
    slotKey: cleanSlotKey,
    items
  };
}

function assertSlotBookableForDate(slot, deliveryDate) {
  if (!slot) {
    throw createHttpError('Selected delivery slot is invalid.', 400);
  }
  if (!Boolean(slot.enabled)) {
    throw createHttpError('Selected delivery slot is disabled.', 409);
  }
  if (isSlotPastCutoff(deliveryDate, slot.cutoffHour)) {
    throw createHttpError('Selected delivery slot cutoff has passed for today.', 400);
  }
}

function buildVerifiedOrderItem(product, qty) {
  if (!product || !Boolean(product.active)) {
    throw createHttpError('Product unavailable.', 409);
  }
  if (product.stock < qty) {
    throw createHttpError(`Only ${product.stock} ${product.unit} left for ${product.name}.`, 409);
  }
  const unitPrice = Math.max(1, Math.round(product.originalPrice * (1 - (product.discount || 0) / 100)));
  return {
    item: { id: product.id || product._id, name: product.name, unit: product.unit, qty, price: unitPrice },
    lineTotal: unitPrice * qty
  };
}

function aggregateOrderItemQuantities(items) {
  const aggregated = new Map();
  for (const entry of items) {
    const productId = String(entry.id || entry.productId).trim();
    const qty = Number(entry.qty);
    aggregated.set(productId, (aggregated.get(productId) || 0) + qty);
  }
  return aggregated;
}

function sanitizeUpdates(fields, allowedFields = null) {
  const reservedFields = new Set(['id', '_id', '__v', 'createdAt', 'updatedAt', '__proto__', 'constructor', 'prototype']);
  const updates = {};
  for (const [field, value] of Object.entries(fields || {})) {
    if (value === undefined) continue;
    if (reservedFields.has(field) || field.startsWith('$') || field.includes('.')) continue;
    if (allowedFields && !allowedFields.has(field)) continue;
    updates[field] = value;
  }
  return updates;
}

function isAreaServiceable(rawArea, activeLocations) {
  if (!Array.isArray(activeLocations) || activeLocations.length === 0) return true;
  const val = String(rawArea || '').trim().toLowerCase();
  if (!val || val.includes('outside delivery zone')) return false;
  return activeLocations.some(loc =>
    val.includes(String(loc.name || '').toLowerCase()) ||
    val.includes(String(loc.pin || '').toLowerCase())
  );
}

async function reconcileSlotBookings() {
  const activeCounts = await Order.aggregate([
    { $match: { status: { $ne: 'Cancelled' } } },
    { $group: { _id: { deliveryDate: '$deliveryDate', slotKey: '$slotKey' }, count: { $sum: 1 } } }
  ]);
  const activeIds = [];
  for (const entry of activeCounts) {
    const bookingId = `${entry._id.deliveryDate}|${entry._id.slotKey}`;
    activeIds.push(bookingId);
    await SlotBooking.updateOne(
      { _id: bookingId },
      { $set: { count: entry.count } },
      { upsert: true }
    );
  }
  await SlotBooking.deleteMany(
    activeIds.length > 0 ? { _id: { $nin: activeIds } } : {}
  );
}

async function initDatabase() {
  const mongoUri = (process.env.MONGO_URI || '').trim();
  if (!mongoUri) {
    databaseReady = false;
    throw new Error('MONGO_URI is not configured. Database connection is required.');
  }

  if (databaseReady && mongoose.connection.readyState === 1) {
    return;
  }

  if (connectPromise) {
    return connectPromise;
  }

  connectPromise = (async () => {
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(mongoUri, {
        serverSelectionTimeoutMS: 8000
      });
    }
    if (!bookingsReconciled) {
      await reconcileSlotBookings();
      bookingsReconciled = true;
    }

    databaseInitialized = true;
    databaseReady = true;
  })().finally(() => {
    connectPromise = null;
  });

  return connectPromise;
}

function isDatabaseReady() {
  return databaseReady && mongoose.connection.readyState === 1;
}

async function getBootstrapData() {
  const [products, categoryRows, locationRows, slotRows, bookings, testimonialRows, settingsDoc] = await Promise.all([
    Product.find(),
    Category.find().sort({ sortOrder: 1, name: 1 }),
    Location.find().sort({ name: 1 }),
    Slot.find(),
    SlotBooking.find(),
    Testimonial.find(),
    StoreSetting.findById('default')
  ]);

  const slots = {};
  for (const slot of slotRows) {
    const key = slot.key || slot._id;
    slots[key] = {
      key,
      label: slot.label,
      time: slot.time,
      cutoffHour: slot.cutoffHour,
      capacity: slot.capacity,
      enabled: Boolean(slot.enabled)
    };
  }

  const slotBookings = {};
  for (const booking of bookings) {
    if (booking.count > 0) {
      slotBookings[booking._id] = booking.count;
    }
  }

  return {
    products: sortProducts(products),
    categories: categoryRows,
    locations: locationRows,
    slots,
    slotBookings,
    testimonials: testimonialRows,
    settings: settingsDoc ? settingsDoc.toJSON() : null
  };
}

async function getProducts({ activeOnly = false } = {}) {
  const query = activeOnly ? { active: true } : {};
  return sortProducts(await Product.find(query));
}

async function createProduct(fields) {
  const { id, ...productFields } = fields;
  const product = await Product.create({
    active: true,
    bestSeller: false,
    todayOffer: false,
    ...productFields,
    _id: id
  });
  return product;
}

async function updateProduct(id, fields) {
  const updates = sanitizeUpdates(fields);
  if (!Object.keys(updates).length) return { empty: true, found: false };
  const result = await Product.updateOne({ _id: id }, { $set: updates });
  return { empty: false, found: result.matchedCount > 0 };
}

async function deleteProduct(id) {
  const result = await Product.deleteOne({ _id: id });
  return result.deletedCount > 0;
}

async function getCategories({ activeOnly = false } = {}) {
  const query = activeOnly ? { active: true } : {};
  return Category.find(query).sort({ sortOrder: 1, name: 1 });
}

async function createCategory(fields) {
  const cleanName = typeof fields.name === 'string' ? fields.name.trim() : '';
  if (!cleanName) throw createHttpError('Category name is required.', 400);

  const existing = await Category.findOne({ name: new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
  if (existing) throw createHttpError('A category with this name already exists.', 409);

  const id = fields.id || `cat-${Date.now()}`;
  return Category.create({
    _id: id,
    name: cleanName,
    image: typeof fields.image === 'string' ? fields.image.trim() : '',
    bg: typeof fields.bg === 'string' && fields.bg.trim() ? fields.bg.trim() : 'from-emerald-50 to-lime-50',
    sortOrder: Number.isFinite(Number(fields.sortOrder)) ? Math.round(Number(fields.sortOrder)) : 0,
    active: fields.active !== undefined ? Boolean(fields.active) : true
  });
}

async function updateCategory(id, fields) {
  const existing = await Category.findById(id);
  if (!existing) return { empty: false, found: false };

  const updates = sanitizeUpdates(fields);
  if (updates.name !== undefined) {
    const cleanName = typeof updates.name === 'string' ? updates.name.trim() : '';
    if (!cleanName) throw createHttpError('Category name cannot be empty.', 400);
    const duplicate = await Category.findOne({
      _id: { $ne: id },
      name: new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
    });
    if (duplicate) throw createHttpError('A category with this name already exists.', 409);
    updates.name = cleanName;
  }
  if (updates.sortOrder !== undefined) updates.sortOrder = Math.round(Number(updates.sortOrder));
  if (updates.active !== undefined) updates.active = Boolean(updates.active);
  if (updates.image !== undefined) updates.image = String(updates.image).trim();
  if (updates.bg !== undefined) updates.bg = String(updates.bg).trim();

  if (!Object.keys(updates).length) return { empty: true, found: true };

  const oldName = existing.name;
  await Category.updateOne({ _id: id }, { $set: updates });
  if (updates.name && updates.name !== oldName) {
    await Product.updateMany({ category: oldName }, { $set: { category: updates.name } });
  }
  return { empty: false, found: true, category: await Category.findById(id) };
}

async function deleteCategory(id) {
  const result = await Category.deleteOne({ _id: id });
  return result.deletedCount > 0;
}

async function getLocations({ activeOnly = false } = {}) {
  const query = activeOnly ? { active: true } : {};
  return Location.find(query).sort({ name: 1 });
}

async function createLocation(fields) {
  const name = typeof fields.name === 'string' ? fields.name.trim() : '';
  const pin = typeof fields.pin === 'string' ? fields.pin.trim() : '';
  if (!name) throw createHttpError('Location name is required.', 400);
  if (!/^\d{6}$/.test(pin)) throw createHttpError('Valid 6-digit PIN code is required.', 400);

  const id = fields.id || `loc-${Date.now()}`;
  return Location.create({
    _id: id,
    name,
    pin,
    city: typeof fields.city === 'string' && fields.city.trim() ? fields.city.trim() : 'Ranchi',
    note: typeof fields.note === 'string' ? fields.note.trim() : '',
    active: fields.active !== undefined ? Boolean(fields.active) : true
  });
}

async function updateLocation(id, fields) {
  const updates = sanitizeUpdates(fields);
  if (updates.name !== undefined) {
    const name = typeof updates.name === 'string' ? updates.name.trim() : '';
    if (!name) throw createHttpError('Location name cannot be empty.', 400);
    updates.name = name;
  }
  if (updates.pin !== undefined) {
    const pin = typeof updates.pin === 'string' ? updates.pin.trim() : '';
    if (!/^\d{6}$/.test(pin)) throw createHttpError('Valid 6-digit PIN code is required.', 400);
    updates.pin = pin;
  }
  if (updates.city !== undefined) updates.city = String(updates.city).trim();
  if (updates.note !== undefined) updates.note = String(updates.note).trim();
  if (updates.active !== undefined) updates.active = Boolean(updates.active);

  if (!Object.keys(updates).length) return { empty: true, found: false };
  const result = await Location.updateOne({ _id: id }, { $set: updates });
  return { empty: false, found: result.matchedCount > 0 };
}

async function deleteLocation(id) {
  const result = await Location.deleteOne({ _id: id });
  return result.deletedCount > 0;
}

async function getSlots() {
  return Slot.find();
}

async function createSlot(fields) {
  const key = typeof fields.key === 'string' ? fields.key.trim().toLowerCase() : '';
  const label = typeof fields.label === 'string' ? fields.label.trim() : '';
  const time = typeof fields.time === 'string' ? fields.time.trim() : '';
  const cutoffHour = Number(fields.cutoffHour);
  const capacity = Number(fields.capacity);

  if (!/^[a-z0-9-]+$/.test(key)) throw createHttpError('Slot key must contain lowercase letters, numbers, or hyphens.', 400);
  if (!label || !time) throw createHttpError('Slot label and time are required.', 400);
  if (!Number.isInteger(cutoffHour) || cutoffHour < 0 || cutoffHour > 23) {
    throw createHttpError('cutoffHour must be an integer between 0 and 23.', 400);
  }
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw createHttpError('Capacity must be at least 1.', 400);
  }

  const existing = await Slot.findById(key);
  if (existing) throw createHttpError('A delivery slot with this key already exists.', 409);

  return Slot.create({
    _id: key,
    key,
    label,
    time,
    cutoffHour,
    capacity,
    enabled: fields.enabled !== undefined ? Boolean(fields.enabled) : true
  });
}

async function updateSlot(key, fields) {
  const updates = sanitizeUpdates(fields);
  if (updates.enabled !== undefined) updates.enabled = Boolean(updates.enabled);
  if (updates.capacity !== undefined) {
    const cap = Number(updates.capacity);
    if (!Number.isFinite(cap) || cap < 1) throw createHttpError('Capacity must be at least 1.', 400);
    updates.capacity = Math.round(cap);
  }
  if (updates.cutoffHour !== undefined) {
    const ch = Number(updates.cutoffHour);
    if (!Number.isInteger(ch) || ch < 0 || ch > 23) {
      throw createHttpError('cutoffHour must be an integer between 0 and 23.', 400);
    }
    updates.cutoffHour = ch;
  }
  if (updates.label !== undefined) {
    const label = typeof updates.label === 'string' ? updates.label.trim() : '';
    if (!label) throw createHttpError('Slot label cannot be empty.', 400);
    updates.label = label;
  }
  if (updates.time !== undefined) {
    const time = typeof updates.time === 'string' ? updates.time.trim() : '';
    if (!time) throw createHttpError('Slot time cannot be empty.', 400);
    updates.time = time;
  }

  if (!Object.keys(updates).length) return false;
  const result = await Slot.updateOne({ _id: key }, { $set: updates });
  return result.matchedCount > 0;
}

async function deleteSlot(key) {
  const result = await Slot.deleteOne({ _id: key });
  return result.deletedCount > 0;
}

async function getTestimonials({ activeOnly = false } = {}) {
  const query = activeOnly ? { active: true } : {};
  return Testimonial.find(query);
}

async function createTestimonial(fields) {
  const name = typeof fields.name === 'string' ? fields.name.trim() : '';
  const area = typeof fields.area === 'string' ? fields.area.trim() : '';
  const quote = typeof fields.quote === 'string' ? fields.quote.trim() : '';
  const rating = fields.rating !== undefined ? Number(fields.rating) : 5;

  if (!name || !area || !quote) throw createHttpError('Name, area, and quote are required.', 400);
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    throw createHttpError('Rating must be between 1 and 5.', 400);
  }

  return Testimonial.create({
    _id: fields.id || `test-${Date.now()}`,
    name,
    area,
    quote,
    rating: Math.round(rating),
    active: fields.active !== undefined ? Boolean(fields.active) : true
  });
}

async function updateTestimonial(id, fields) {
  const updates = sanitizeUpdates(fields);
  if (updates.name !== undefined) {
    const v = typeof updates.name === 'string' ? updates.name.trim() : '';
    if (!v) throw createHttpError('Name cannot be empty.', 400);
    updates.name = v;
  }
  if (updates.area !== undefined) {
    const v = typeof updates.area === 'string' ? updates.area.trim() : '';
    if (!v) throw createHttpError('Area cannot be empty.', 400);
    updates.area = v;
  }
  if (updates.quote !== undefined) {
    const v = typeof updates.quote === 'string' ? updates.quote.trim() : '';
    if (!v) throw createHttpError('Quote cannot be empty.', 400);
    updates.quote = v;
  }
  if (updates.rating !== undefined) {
    const r = Number(updates.rating);
    if (!Number.isFinite(r) || r < 1 || r > 5) throw createHttpError('Rating must be between 1 and 5.', 400);
    updates.rating = Math.round(r);
  }
  if (updates.active !== undefined) updates.active = Boolean(updates.active);

  if (!Object.keys(updates).length) return { empty: true, found: false };
  const result = await Testimonial.updateOne({ _id: id }, { $set: updates });
  return { empty: false, found: result.matchedCount > 0 };
}

async function deleteTestimonial(id) {
  const result = await Testimonial.deleteOne({ _id: id });
  return result.deletedCount > 0;
}

async function getStoreSettings() {
  return StoreSetting.findById('default');
}

async function updateStoreSettings(fields) {
  const allowed = new Set([
    'brandName', 'subBrand', 'city', 'phoneDisplay', 'whatsappDigits', 'supportEmail',
    'minOrderAmount', 'freeDeliveryThreshold', 'deliveryFee',
    'heroBadge', 'heroTitle', 'heroSubtitle', 'heroImage',
    'promoBadge', 'promoTitle', 'promoSubtitle', 'promoCategory'
  ]);
  const updates = sanitizeUpdates(fields, allowed);
  const numericFields = new Set(['minOrderAmount', 'freeDeliveryThreshold', 'deliveryFee']);

  for (const [key, val] of Object.entries(updates)) {
    if (numericFields.has(key)) {
      const num = Number(val);
      if (!Number.isFinite(num) || num < 0) {
        throw createHttpError(`${key} must be a non-negative number.`, 400);
      }
      updates[key] = Math.round(num);
    } else {
      if (typeof val !== 'string') throw createHttpError(`Invalid value for ${key}.`, 400);
      updates[key] = val.trim();
    }
  }

  if (updates.brandName !== undefined && !updates.brandName) {
    throw createHttpError('brandName cannot be empty.', 400);
  }

  if (!Object.keys(updates).length) {
    throw createHttpError('At least one valid setting field is required.', 400);
  }

  return StoreSetting.findOneAndUpdate(
    { _id: 'default' },
    { $set: updates },
    { new: true, upsert: true }
  );
}

async function placeOrder(rawInput) {
  const { customerName, mobile, area, address, deliveryDate, slotKey, items } = validateAndNormalizeOrderInput(rawInput);

  const session = await mongoose.startSession();
  let order;
  try {
    await session.withTransaction(async () => {
      const slot = await Slot.findById(slotKey).session(session);
      const settings = await StoreSetting.findById('default').session(session);
      const activeLocations = await Location.find({ active: true }).session(session);

      assertSlotBookableForDate(slot, deliveryDate);

      if (!settings) {
        throw createHttpError('Store settings are not configured on the server.', 503);
      }
      if (!isAreaServiceable(area, activeLocations)) {
        throw createHttpError('Delivery is unavailable for the selected area or PIN code.', 400);
      }

      const bookingId = `${deliveryDate}|${slotKey}`;
      const booking = await SlotBooking.findOneAndUpdate(
        { _id: bookingId },
        { $inc: { count: 1 } },
        { new: true, upsert: true, session, setDefaultsOnInsert: true }
      );
      if (booking.count > slot.capacity) {
        throw createHttpError('Selected slot is full for this date.', 409);
      }

      const aggregatedQty = aggregateOrderItemQuantities(items);
      let subtotal = 0;
      const verifiedItems = [];

      for (const [productId, totalQty] of aggregatedQty.entries()) {
        const product = await Product.findById(productId).session(session);
        const { item: verifiedItem, lineTotal } = buildVerifiedOrderItem(product, totalQty);
        subtotal += lineTotal;
        verifiedItems.push(verifiedItem);
        product.stock -= totalQty;
        await product.save({ session });
      }

      const minOrder = Number(settings.minOrderAmount ?? 100);
      const freeThreshold = Number(settings.freeDeliveryThreshold ?? 200);
      const standardFee = Number(settings.deliveryFee ?? 25);

      if (subtotal < minOrder) {
        throw createHttpError(`Minimum order amount is ₹${minOrder}.`, 400);
      }
      const deliveryFee = subtotal >= freeThreshold ? 0 : standardFee;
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
  return Order.find({ mobile: cleanMobile }).sort({ createdAtSort: -1 });
}

async function getAllOrders() {
  return Order.find().sort({ createdAtSort: -1 });
}

async function getOrderById(id) {
  return Order.findById(id);
}

async function updateOrder(id, fields) {
  const session = await mongoose.startSession();
  let updatedOrder = null;
  try {
    await session.withTransaction(async () => {
      const order = await Order.findById(id).session(session);
      if (!order) return;

      const nextStatus = fields.status || order.status;
      if (nextStatus === 'Cancelled' && order.status !== 'Cancelled') {
        const aggregatedRestore = aggregateOrderItemQuantities(order.items || []);
        for (const [productId, restoreQty] of aggregatedRestore.entries()) {
          await Product.updateOne({ _id: productId }, { $inc: { stock: restoreQty } }, { session });
        }
        await SlotBooking.updateOne(
          { _id: `${order.deliveryDate}|${order.slotKey}`, count: { $gt: 0 } },
          { $inc: { count: -1 } },
          { session }
        );
      } else if (order.status === 'Cancelled' && nextStatus !== 'Cancelled') {
        const slot = await Slot.findById(order.slotKey).session(session);
        if (!slot || !Boolean(slot.enabled)) {
          throw createHttpError('Delivery slot is disabled or unavailable for this order.', 409);
        }
        const booking = await SlotBooking.findOneAndUpdate(
          { _id: `${order.deliveryDate}|${order.slotKey}` },
          { $inc: { count: 1 } },
          { new: true, upsert: true, session, setDefaultsOnInsert: true }
        );
        if (booking.count > slot.capacity) {
          throw createHttpError('Selected slot is full for this date.', 409);
        }

        const aggregatedQty = aggregateOrderItemQuantities(order.items || []);
        for (const [productId, requiredQty] of aggregatedQty.entries()) {
          const product = await Product.findById(productId).session(session);
          if (!product || !Boolean(product.active)) {
            throw createHttpError('One or more items in this order are no longer available.', 409);
          }
          if (product.stock < requiredQty) {
            throw createHttpError(`Insufficient stock to reactivate order (${product.name}: ${product.stock} left, ${requiredQty} needed).`, 409);
          }
          product.stock -= requiredQty;
          await product.save({ session });
        }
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

async function deleteOrder(id) {
  const session = await mongoose.startSession();
  let deleted = false;
  try {
    await session.withTransaction(async () => {
      const order = await Order.findById(id).session(session);
      if (!order) return;

      if (order.status !== 'Cancelled') {
        const aggregatedRestore = aggregateOrderItemQuantities(order.items || []);
        for (const [productId, restoreQty] of aggregatedRestore.entries()) {
          await Product.updateOne({ _id: productId }, { $inc: { stock: restoreQty } }, { session });
        }
        await SlotBooking.updateOne(
          { _id: `${order.deliveryDate}|${order.slotKey}`, count: { $gt: 0 } },
          { $inc: { count: -1 } },
          { session }
        );
      }

      const res = await Order.deleteOne({ _id: id }, { session });
      deleted = res.deletedCount > 0;
    });
  } finally {
    await session.endSession();
  }
  return deleted;
}

module.exports = {
  models: {
    Product,
    Order,
    Slot,
    SlotBooking,
    Category,
    Location,
    Testimonial,
    StoreSetting
  },
  initDatabase,
  isDatabaseReady,
  getBootstrapData,
  getProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  getLocations,
  createLocation,
  updateLocation,
  deleteLocation,
  getSlots,
  createSlot,
  updateSlot,
  deleteSlot,
  getTestimonials,
  createTestimonial,
  updateTestimonial,
  deleteTestimonial,
  getStoreSettings,
  updateStoreSettings,
  placeOrder,
  getOrdersByMobile,
  getAllOrders,
  getOrderById,
  updateOrder,
  updateOrderStatus,
  deleteOrder
};
