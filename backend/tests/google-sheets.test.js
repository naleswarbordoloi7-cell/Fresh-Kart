const test = require('node:test');
const assert = require('node:assert/strict');

const {
  buildGoogleSheetOrderPayload,
  syncOrderToGoogleSheet
} = require('../google-sheets');

test('builds the sheet payload from a Mongo order document', () => {
  const payload = buildGoogleSheetOrderPayload({
    _id: 'FK-123',
    createdAtSort: new Date('2026-12-15T10:00:00.000Z'),
    customerName: 'Customer',
    mobile: '1234567890',
    area: 'Ranchi',
    address: 'Main Road',
    items: [{ name: 'Apple', unit: '1 kg', qty: 2 }],
    grandTotal: 250,
    deliveryExpense: 15,
    paymentMethod: 'Cash on Delivery',
    slotLabel: 'Morning',
    status: 'Confirmed'
  });

  assert.deepEqual(payload, {
    action: 'upsert_order',
    orderId: 'FK-123',
    date: '2026-12-15T10:00:00.000Z',
    customerName: 'Customer',
    phone: '1234567890',
    address: 'Main Road, Ranchi',
    itemsSummary: 'Apple (1 kg) x 2',
    totalAmount: 250,
    deliveryExpense: 15,
    paymentMethod: 'Cash on Delivery',
    deliverySlot: 'Morning',
    status: 'Confirmed'
  });
});

test('does not await the webhook request or send when the URL is unset', async t => {
  const originalUrl = process.env.GOOGLE_SHEET_WEBHOOK_URL;
  const originalFetch = global.fetch;
  let resolveFetch;
  let called = false;
  process.env.GOOGLE_SHEET_WEBHOOK_URL = 'https://script.google.com/macros/s/test/exec';
  global.fetch = () => {
    called = true;
    return new Promise(resolve => {
      resolveFetch = resolve;
    });
  };
  t.after(() => {
    if (originalUrl === undefined) delete process.env.GOOGLE_SHEET_WEBHOOK_URL;
    else process.env.GOOGLE_SHEET_WEBHOOK_URL = originalUrl;
    global.fetch = originalFetch;
  });

  const result = syncOrderToGoogleSheet({
    _id: 'FK-123',
    createdAtSort: new Date(),
    items: []
  });
  assert.equal(result, undefined);
  assert.equal(called, true);
  resolveFetch({ ok: true, status: 200, text: async () => '{"success":true}' });
  await new Promise(setImmediate);

  delete process.env.GOOGLE_SHEET_WEBHOOK_URL;
  called = false;
  syncOrderToGoogleSheet({ _id: 'FK-124', items: [] });
  assert.equal(called, false);
});
