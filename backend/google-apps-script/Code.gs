const ORDER_HEADERS = [
  'Order ID',
  'Order Date',
  'Customer Name',
  'Phone',
  'Address',
  'Items Summary',
  'Total Amount',
  'Delivery Expense',
  'Payment Method',
  'Delivery Slot',
  'Status'
];

function doPost(event) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    const body = JSON.parse(event.postData.contents);
    if (body.action !== 'upsert_order' || !body.orderId) {
      throw new Error('Expected action "upsert_order" and an orderId.');
    }
    upsertOrder_(body);
    refreshMonthlySummary_();
    return jsonResponse_({ success: true });
  } catch (error) {
    console.error(error);
    return jsonResponse_({ success: false, error: error.message });
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function upsertOrder_(order) {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getOrCreateSheet_(spreadsheet, 'Orders', ORDER_HEADERS);
  const orderDate = new Date(order.date);
  if (Number.isNaN(orderDate.getTime())) {
    throw new Error('Order date is invalid.');
  }

  const lastRow = sheet.getLastRow();
  const matches = lastRow > 1
    ? sheet.getRange(2, 1, lastRow - 1, 1)
      .createTextFinder(String(order.orderId))
      .matchEntireCell(true)
      .findNext()
    : null;
  const row = matches ? matches.getRow() : Math.max(2, lastRow + 1);
  sheet.getRange(row, 1, 1, ORDER_HEADERS.length).setValues([[
    String(order.orderId),
    orderDate,
    String(order.customerName || ''),
    String(order.phone || ''),
    String(order.address || ''),
    String(order.itemsSummary || ''),
    Number(order.totalAmount) || 0,
    Number(order.deliveryExpense) || 0,
    String(order.paymentMethod || ''),
    String(order.deliverySlot || ''),
    String(order.status || '')
  ]]);
  sheet.getRange(row, 2).setNumberFormat('yyyy-mm-dd hh:mm:ss');
  sheet.getRange(row, 7, 1, 2).setNumberFormat('₹#,##0.00');
}

function refreshMonthlySummary_() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const ordersSheet = spreadsheet.getSheetByName('Orders');
  const summary = getOrCreateSheet_(spreadsheet, 'Monthly Summary', [
    'Month',
    'Total Orders',
    'Delivered Orders',
    'Total Revenue',
    'Delivery/Operational Expenses',
    'Net Profit'
  ]);
  const lastRow = ordersSheet.getLastRow();
  const dates = lastRow > 1
    ? ordersSheet.getRange(2, 2, lastRow - 1, 1).getValues()
      .flat()
      .filter(value => value instanceof Date && !Number.isNaN(value.getTime()))
    : [];
  const earliest = dates.length
    ? new Date(Math.min(...dates.map(value => value.getTime())))
    : new Date();
  const firstMonth = new Date(earliest.getFullYear(), earliest.getMonth(), 1);
  const currentMonth = new Date();
  currentMonth.setDate(1);
  currentMonth.setHours(0, 0, 0, 0);

  const months = [];
  for (const month = new Date(firstMonth); month <= currentMonth; month.setMonth(month.getMonth() + 1)) {
    months.push([new Date(month.getFullYear(), month.getMonth(), 1)]);
  }

  const existingRows = Math.max(0, summary.getLastRow() - 1);
  if (existingRows) summary.getRange(2, 1, existingRows, 6).clearContent();
  if (!months.length) return;

  summary.getRange(2, 1, months.length, 1).setValues(months);
  summary.getRange(2, 1, months.length, 1).setNumberFormat('mmm yyyy');
  const formulas = months.map((_, index) => {
    const row = index + 2;
    const monthStart = `$A${row}`;
    const nextMonth = `EDATE(${monthStart},1)`;
    const period = `'Orders'!$B$2:$B,">="&${monthStart},'Orders'!$B$2:$B,"<"&${nextMonth}`;
    return [
      `=COUNTIFS(${period})`,
      `=COUNTIFS(${period},'Orders'!$K$2:$K,"Delivered")`,
      `=SUMIFS('Orders'!$G$2:$G,${period},'Orders'!$K$2:$K,"Delivered")`,
      `=SUMIFS('Orders'!$H$2:$H,${period},'Orders'!$K$2:$K,"Delivered")`,
      `=D${row}-E${row}`
    ];
  });
  summary.getRange(2, 2, formulas.length, 5).setFormulas(formulas);
  summary.getRange(2, 4, formulas.length, 3).setNumberFormat('₹#,##0.00');
}

function getOrCreateSheet_(spreadsheet, name, headers) {
  const sheet = spreadsheet.getSheetByName(name) || spreadsheet.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function jsonResponse_(body) {
  return ContentService
    .createTextOutput(JSON.stringify(body))
    .setMimeType(ContentService.MimeType.JSON);
}
