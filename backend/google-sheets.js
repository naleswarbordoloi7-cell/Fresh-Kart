function buildGoogleSheetOrderPayload(order) {
  const dateValue = order.createdAtSort || order.createdAt || order.deliveryDate;
  const date = dateValue instanceof Date ? dateValue : new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Order has no valid date for Google Sheets sync.');
  }

  const items = Array.isArray(order.items) ? order.items : [];
  return {
    action: 'upsert_order',
    orderId: String(order.id || order._id || ''),
    date: date.toISOString(),
    customerName: String(order.customerName || ''),
    phone: String(order.mobile || order.phone || ''),
    address: [order.address, order.area].filter(Boolean).join(', '),
    itemsSummary: items.map(item =>
      `${item.name || item.id || 'Item'}${item.unit ? ` (${item.unit})` : ''} x ${Number(item.qty) || 0}`
    ).join(', '),
    totalAmount: Number(order.grandTotal ?? order.totalAmount ?? 0),
    deliveryExpense: Number(order.deliveryExpense ?? 0),
    paymentMethod: String(order.paymentMethod || 'Cash on Delivery'),
    deliverySlot: String(order.slotLabel || order.slotKey || ''),
    status: String(order.status || 'Confirmed')
  };
}

function startGoogleSheetSync(order) {
  const webhookUrl = (process.env.GOOGLE_SHEET_WEBHOOK_URL || '').trim();
  if (!webhookUrl) return Promise.resolve();

  let url;
  let payload;
  try {
    url = new URL(webhookUrl);
    if (url.protocol !== 'https:') {
      throw new Error('Google Sheets webhook URL must use HTTPS.');
    }
    payload = buildGoogleSheetOrderPayload(order);
    if (!payload.orderId) throw new Error('Order has no ID for Google Sheets sync.');
  } catch (err) {
    console.warn('Google Sheets order sync skipped:', err.message);
    return Promise.resolve();
  }

  return postOrderToGoogleSheet(url, payload);
}

function syncOrderToGoogleSheet(order) {
  const syncPromise = startGoogleSheetSync(order);
  return process.env.VERCEL ? syncPromise : undefined;
}

async function postOrderToGoogleSheet(url, payload) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    const responseText = await response.text();
    if (!response.ok) {
      throw new Error(`Webhook returned HTTP ${response.status}.`);
    }
    if (responseText) {
      const result = JSON.parse(responseText);
      if (result.success === false) {
        throw new Error(result.error || 'Webhook rejected the order update.');
      }
    }
  } catch (err) {
    console.warn(`Google Sheets order sync failed for ${payload.orderId}:`, err.message);
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = {
  buildGoogleSheetOrderPayload,
  syncOrderToGoogleSheet
};
