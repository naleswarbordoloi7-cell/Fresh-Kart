let lastPlacedOrderWhatsApp = null;

function isSlotPastCutoffToday(s, dateVal) {
  if (!s || dateVal !== getTodayISTDateString()) return false;
  if (
    s.cutoffHour === null ||
    s.cutoffHour === undefined ||
    typeof s.cutoffHour === 'boolean' ||
    String(s.cutoffHour).trim() === ''
  ) {
    return false;
  }
  const cutoffHour = Number(s.cutoffHour);
  if (!Number.isFinite(cutoffHour)) return false;
  return getCurrentISTHour() >= cutoffHour;
}

function computeTomorrowISTDateString() {
  if (typeof getTomorrowISTDateString === 'function') {
    return getTomorrowISTDateString();
  }
  const [y, m, d] = getTodayISTDateString().split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

function getAllConfiguredSlots() {
  return Object.values(slotsConfig || {}).filter(Boolean);
}

async function openCheckoutModal() {
  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) {
    await syncWithBackend(true);
  }
  if (cart.length === 0) {
    showToast('Your cart is empty! Add items first.', 'warn');
    return switchView('shop');
  }
  const { subtotal, minOrderAmount, pricingReady } = getCartTotals();
  if (!pricingReady) {
    return showToast('Store settings are temporarily unavailable. Please retry.', 'warn');
  }
  if (subtotal < minOrderAmount) {
    showToast(`Minimum order for delivery is ₹${minOrderAmount}. Add ₹${minOrderAmount - subtotal} more!`, 'warn');
    return toggleCartDrawer(true);
  }
  document.getElementById('co-name').value = userProfile.name || '';
  document.getElementById('co-mobile').value = userProfile.mobile || '';
  document.getElementById('co-address').value = userProfile.address || '';
  const coArea = document.getElementById('co-area');
  if (coArea) {
    coArea.value = (userProfile.location && !userProfile.location.includes('Outside')) ? userProfile.location : '';
  }

  const coDate = document.getElementById('co-date');
  const todayStr = getTodayISTDateString();
  const configuredSlots = getAllConfiguredSlots();
  const hasOpenSlotToday = configuredSlots.some(s => {
    const key = s.key || s.id;
    const bookingKey = `${todayStr}|${key}`;
    const bookedCount = Number(slotBookings[bookingKey] || 0);
    const remainingCap = Math.max(0, Number(s.capacity || 0) - bookedCount);
    return Boolean(s.enabled) && !isSlotPastCutoffToday(s, todayStr) && remainingCap > 0;
  });

  coDate.min = todayStr;
  if (!coDate.value || coDate.value < todayStr || (coDate.value === todayStr && !hasOpenSlotToday)) {
    coDate.value = hasOpenSlotToday ? todayStr : computeTomorrowISTDateString();
  }

  validateCheckoutDeliveryZone();
  renderCheckoutSlotCards();
  renderCheckoutSummary();
  document.getElementById('checkout-modal').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

function validateCheckoutDeliveryZone() {
  const areaVal = document.getElementById('co-area')?.value || '';
  const statusEl = document.getElementById('co-zone-status');
  const submitBtn = document.getElementById('co-submit-btn');
  if (!statusEl || !submitBtn) return true;

  const check = checkLocationServiceability(areaVal);
  if (!areaVal.trim()) {
    statusEl.textContent = 'Enter your serviceable area or PIN code';
    statusEl.className = 'text-[11px] font-semibold mt-1 text-slate-500';
    submitBtn.disabled = false;
    submitBtn.classList.remove('opacity-50', 'cursor-not-allowed');
    return false;
  }

  if (!check.available) {
    statusEl.textContent = 'Delivery Unavailable at this location / PIN code. Please choose a listed serviceable area.';
    statusEl.className = 'text-[11px] font-bold mt-1 text-rose-600';
    submitBtn.disabled = true;
    submitBtn.classList.add('opacity-50', 'cursor-not-allowed');
    return false;
  }

  if (check.matched && check.matched.note) {
    statusEl.textContent = `✓ Available (${check.matched.name} - ${check.matched.pin}) • ${check.matched.note}`;
    statusEl.className = 'text-[11px] font-semibold mt-1 text-amber-700';
  } else {
    statusEl.textContent = `✓ Delivery Available (${check.matched.name} - ${check.matched.pin})`;
    statusEl.className = 'text-[11px] font-semibold mt-1 text-[#146B32]';
  }
  submitBtn.disabled = false;
  submitBtn.classList.remove('opacity-50', 'cursor-not-allowed');
  return true;
}

function closeCheckoutModal() {
  document.getElementById('checkout-modal').classList.add('hidden');
}

function renderCheckoutSlotCards() {
  const grid = document.getElementById('checkout-slots-grid');
  const dateVal = document.getElementById('co-date')?.value || getTodayISTDateString();
  const configuredSlots = getAllConfiguredSlots();

  if (configuredSlots.length === 0) {
    selectedSlotKey = null;
    grid.innerHTML = `<div class="col-span-full p-3.5 rounded-2xl border border-slate-200 bg-slate-50 text-xs text-slate-500 text-center">No delivery slots configured in store database.</div>`;
    return;
  }

  const slotStates = configuredSlots.map(s => {
    const key = s.key || s.id;
    const bookingKey = `${dateVal}|${key}`;
    const bookedCount = Number(slotBookings[bookingKey] || 0);
    const remainingCap = Math.max(0, Number(s.capacity || 0) - bookedCount);
    const pastCutoff = isSlotPastCutoffToday(s, dateVal);
    const disabled = !s.enabled || pastCutoff || remainingCap === 0;
    return { key, s, remainingCap, pastCutoff, disabled };
  });

  const activeChoice = slotStates.find(st => st.key === selectedSlotKey && !st.disabled)
    || slotStates.find(st => !st.disabled)
    || null;
  selectedSlotKey = activeChoice ? activeChoice.key : null;

  grid.innerHTML = slotStates.map(({ key, s, remainingCap, pastCutoff, disabled }) => {
    const isSelected = !disabled && selectedSlotKey === key;
    const statusText = !s.enabled
      ? 'Disabled by Admin'
      : pastCutoff
        ? 'Closed for today'
        : remainingCap === 0
          ? 'Slot Full'
          : `${remainingCap} slots left`;

    return `
      <div onclick="${disabled ? '' : `selectDeliverySlot('${escapeHTML(key)}')`}" class="p-3.5 rounded-2xl border-2 transition ${disabled ? 'bg-slate-100 border-slate-200 opacity-60 cursor-not-allowed' : isSelected ? 'bg-[#EAF7ED] border-[#146B32] cursor-pointer shadow-sm' : 'bg-white border-slate-200 hover:border-emerald-300 cursor-pointer'}">
        <div class="flex items-center justify-between">
          <span class="font-display font-bold text-xs sm:text-sm text-[#0B4523]">${escapeHTML(s.label)}</span>
          <span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${disabled ? 'bg-slate-200 text-slate-600' : 'bg-white text-[#146B32]'} tabular-nums">${statusText}</span>
        </div>
        <div class="text-xs font-semibold text-slate-700 mt-1 tabular-nums">${escapeHTML(s.time)}</div>
      </div>
    `;
  }).join('');
}

function selectDeliverySlot(key) {
  selectedSlotKey = key;
  renderCheckoutSlotCards();
}

function renderCheckoutSummary() {
  const { deliveryFee, grandTotal, detailedItems, standardDeliveryFee } = getCartTotals();
  document.getElementById('co-items-summary').innerHTML = detailedItems.map(it => `
    <div class="flex justify-between tabular-nums">
      <span>${escapeHTML(it.name)} (${escapeHTML(it.unit)}) × ${it.qty}</span>
      <span class="font-semibold">₹${it.lineTotal}</span>
    </div>
  `).join('');
  document.getElementById('co-total-summary').innerHTML = `
    <span>Grand Total (${deliveryFee === 0 ? 'Free Delivery' : `Incl. ₹${standardDeliveryFee || deliveryFee} Delivery`})</span>
    <span class="text-base text-[#146B32]">₹${grandTotal}</span>
  `;
}

async function submitCheckoutOrder(e) {
  e.preventDefault();
  const name = document.getElementById('co-name').value.trim();
  const mobile = document.getElementById('co-mobile').value.trim();
  const area = document.getElementById('co-area').value.trim();
  const address = document.getElementById('co-address').value.trim();
  const deliveryDate = document.getElementById('co-date').value;

  const zoneCheck = checkLocationServiceability(area);
  if (!zoneCheck.available) {
    validateCheckoutDeliveryZone();
    return showToast('Delivery Unavailable for this location / PIN code!', 'warn');
  }

  if (!/^\d{10}$/.test(mobile)) {
    return showToast('Please enter a valid 10-digit mobile number', 'warn');
  }

  const todayStr = getTodayISTDateString();
  if (!deliveryDate || deliveryDate < todayStr) {
    return showToast('Please select today or a future delivery date.', 'warn');
  }

  if (!selectedSlotKey) {
    return showToast('All delivery slots are closed or full for this date. Please select another date.', 'warn');
  }

  const slot = slotsConfig[selectedSlotKey];
  if (!slot) return showToast('Delivery slot settings are unavailable. Please retry.', 'warn');
  if (!slot.enabled) {
    return showToast('Selected delivery slot is disabled. Please pick another slot.', 'warn');
  }
  if (isSlotPastCutoffToday(slot, deliveryDate)) {
    return showToast('This slot is closed for today. Please select another slot or tomorrow.', 'warn');
  }
  const bookingKey = `${deliveryDate}|${selectedSlotKey}`;
  const bookedCount = Number(slotBookings[bookingKey] || 0);
  if (bookedCount >= slot.capacity) {
    return showToast('Selected delivery slot is full. Please pick another slot or date.', 'warn');
  }

  const { subtotal, detailedItems, minOrderAmount } = getCartTotals();
  if (detailedItems.length === 0) return;
  if (subtotal < minOrderAmount) {
    return showToast(`Minimum order for delivery is ₹${minOrderAmount}. Add ₹${minOrderAmount - subtotal} more!`, 'warn');
  }

  for (const item of detailedItems) {
    const p = products.find(prod => prod.id === item.id);
    if (!p || p.stock < item.qty) {
      return showToast(`Insufficient stock for ${item.name}`, 'warn');
    }
  }

  const submitBtn = document.getElementById('co-submit-btn');
  if (submitBtn) submitBtn.disabled = true;

  let newOrder = null;

  try {
    const res = await fetch(`${BACKEND_CONFIG.API_BASE_URL}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: name,
        mobile,
        area,
        address,
        deliveryDate,
        slotKey: slot.key || selectedSlotKey,
        items: detailedItems.map(i => ({ id: i.id, qty: i.qty }))
      })
    });
    const data = await res.json();
    if (!res.ok || !data.success || !data.order) {
      if (submitBtn) submitBtn.disabled = false;
      return showToast(data.message || 'Order failed. Please try again.', 'warn');
    }
    newOrder = data.order;
    if (Array.isArray(data.products)) products = data.products;
    slotBookings[bookingKey] = bookedCount + 1;
  } catch (err) {
    if (submitBtn) submitBtn.disabled = false;
    return showToast('Server se connect nahi ho paya. Please dubara try karein.', 'warn');
  }

  if (submitBtn) submitBtn.disabled = false;

  orders.unshift(newOrder);

  userProfile = { name, mobile, address, location: area };
  saveState(STORAGE_KEYS.USER, userProfile);

  cart = [];
  saveState(STORAGE_KEYS.CART, cart);

  closeCheckoutModal();
  refreshAllUI();
  showToast(`Order ${newOrder.id} confirmed!`);

  // Build structured WhatsApp order message
  const itemLines = newOrder.items.map((it, idx) => `${idx + 1}. ${it.name} (${it.unit}) x ${it.qty} = ₹${it.price * it.qty}`).join('\n');
  const brandTitle = (storeSettings?.brandName || 'FRESH KART').toUpperCase();
  const waText =
    `🛒 *NEW ${brandTitle} ORDER*\n` +
    `Order ID: *${newOrder.id}*\n` +
    `Name: ${name}\n` +
    `Mobile: ${mobile}\n` +
    `Location: ${area}\n` +
    `Address: ${address}\n` +
    `Date & Slot: ${deliveryDate} | ${newOrder.slotLabel}\n\n` +
    `*Items Ordered:*\n${itemLines}\n\n` +
    `Delivery: ${newOrder.deliveryFee === 0 ? 'FREE' : '₹' + newOrder.deliveryFee}\n` +
    `*Total Payable (COD): ₹${newOrder.grandTotal}*`;

  const whatsappDigits = String(storeSettings?.whatsappDigits || '').replace(/\D/g, '');
  if (whatsappDigits) {
    const waUrl = `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(waText)}`;
    lastPlacedOrderWhatsApp = { orderId: newOrder.id, url: waUrl };
    if (typeof window.open === 'function') {
      window.open(waUrl, '_blank', 'noopener');
    }
  }

  const ordersInput = document.getElementById('orders-mobile-input');
  if (ordersInput) ordersInput.value = mobile;
  switchView('orders');
}

async function renderOrdersView() {
  const container = document.getElementById('orders-list-container');
  const inputEl = document.getElementById('orders-mobile-input');
  if (!container) return;

  const whatsappBannerHtml = lastPlacedOrderWhatsApp
    ? `
      <div class="glass-card rounded-3xl p-4 sm:p-5 border border-emerald-200 bg-emerald-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div class="font-display font-bold text-sm text-[#0B4523]">Order ${escapeHTML(lastPlacedOrderWhatsApp.orderId)} Confirmed!</div>
          <div class="text-xs text-slate-600 mt-0.5">If WhatsApp didn't open automatically, tap below to send your order details.</div>
        </div>
        <a href="${escapeHTML(lastPlacedOrderWhatsApp.url)}" target="_blank" rel="noopener noreferrer"
          class="inline-flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#20bd5a] text-slate-950 font-display font-bold text-xs px-4 py-2.5 rounded-xl shadow transition shrink-0">
          <i data-lucide="message-circle" class="w-4 h-4"></i>
          <span>Send Order on WhatsApp</span>
        </a>
      </div>
    `
    : '';

  const mobileQuery = (inputEl?.value || userProfile.mobile || '').trim();
  if (inputEl && !inputEl.value && userProfile.mobile) inputEl.value = userProfile.mobile;

  if (!/^\d{10}$/.test(mobileQuery)) {
    container.innerHTML = `${whatsappBannerHtml}<div class="glass-panel rounded-3xl p-8 text-center text-slate-500 text-sm">Apne orders dekhne ke liye upar apna 10-digit mobile number daalein.</div>`;
    if (window.lucide) lucide.createIcons();
    return;
  }

  let filtered;
  try {
    const res = await fetch(`${BACKEND_CONFIG.API_BASE_URL}/orders?mobile=${encodeURIComponent(mobileQuery)}&_t=${Date.now()}`, {
      cache: 'no-store'
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Could not load orders.');
    }
    filtered = Array.isArray(data.orders) ? data.orders : [];
  } catch (err) {
    container.innerHTML = `${whatsappBannerHtml}<div class="glass-panel rounded-3xl p-8 text-center text-rose-600 text-sm">Orders are temporarily unavailable. Please retry.</div>`;
    if (window.lucide) lucide.createIcons();
    return;
  }

  if (filtered.length === 0) {
    container.innerHTML = `${whatsappBannerHtml}<div class="glass-panel rounded-3xl p-8 text-center text-slate-500 text-sm">No orders found for ${escapeHTML(mobileQuery)}. Place an order to track it here!</div>`;
    if (window.lucide) lucide.createIcons();
    return;
  }

  container.innerHTML = whatsappBannerHtml + filtered.map(o => `
    <div class="glass-card rounded-3xl p-5 space-y-3 tabular-nums">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <span class="font-display font-extrabold text-base text-[#0B4523]">${escapeHTML(o.id)}</span>
          <span class="text-xs text-slate-500 ml-2">${escapeHTML(o.createdAt)}</span>
        </div>
        <span class="px-3 py-1 rounded-full text-xs font-display font-bold ${o.status === 'Cancelled' ? 'bg-rose-100 text-rose-700' : o.status === 'Delivered' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">
          ${escapeHTML(o.status)}
        </span>
      </div>
      <div class="text-xs text-slate-600 space-y-1">
        <div><strong>Delivery:</strong> ${escapeHTML(o.deliveryDate)} • ${escapeHTML(o.slotLabel)}</div>
        <div><strong>Address:</strong> ${escapeHTML(o.address)}, ${escapeHTML(o.area)}</div>
      </div>
      <div class="bg-slate-50 rounded-2xl p-3 text-xs space-y-1">
        ${o.items.map(it => `<div class="flex justify-between"><span>${escapeHTML(it.name)} (${escapeHTML(it.unit)}) × ${it.qty}</span><span class="font-semibold">₹${it.price * it.qty}</span></div>`).join('')}
      </div>
      <div class="flex items-center justify-between font-display font-extrabold text-sm text-[#0B4523]">
        <span>Total (Cash on Delivery)</span>
        <span>₹${o.grandTotal}</span>
      </div>
    </div>
  `).join('');
  if (window.lucide) lucide.createIcons();
}
