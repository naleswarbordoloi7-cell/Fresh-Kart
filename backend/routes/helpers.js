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

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function getErrorStatusCode(err) {
  if (err && Number.isInteger(err.statusCode) && err.statusCode >= 400 && err.statusCode < 600) {
    return err.statusCode;
  }
  if (err && (err.name === 'ValidationError' || err.name === 'CastError')) {
    return 400;
  }
  return 500;
}

function buildOrderUpdates(body) {
  const safeBody = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const updates = {};

  for (const [field, value] of Object.entries(safeBody)) {
    if (!ORDER_UPDATE_FIELDS.has(field)) {
      return { error: `Unsupported order field: ${field}` };
    }
    if (field === 'status') {
      if (!VALID_ORDER_STATUSES.has(value)) {
        return { error: 'Invalid order status.' };
      }
      updates.status = value;
    } else if (field === 'deliveryExpense') {
      const expense = Number(value);
      if (!Number.isFinite(expense) || expense < 0) {
        return { error: 'Delivery expense must be a non-negative number.' };
      }
      updates.deliveryExpense = expense;
    } else {
      if (typeof value !== 'string' || value.length > 1000) {
        return { error: `Invalid value for ${field}.` };
      }
      updates[field] = value.trim();
    }
  }

  if (!Object.keys(updates).length) {
    return { error: 'At least one valid order field is required.' };
  }
  return { updates };
}

module.exports = {
  VALID_ORDER_STATUSES,
  isNonEmptyString,
  getErrorStatusCode,
  buildOrderUpdates
};
