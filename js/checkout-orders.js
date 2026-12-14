async function openCheckoutModal() {
  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) {
    await syncWithBackend(true);
  }
  if (cart.length === 0) {
    showToast('Your cart is empty! Add items first.', 'warn');
    return switchView('shop');
  }
  const { subtotal } = getCartTotals();
  if (subtotal < 100) {
    showToast(`Minimum order for delivery is ₹100. Add ₹${100 - subtotal} more!`, 'warn');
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
  coDate.min = todayStr;
  if (!coDate.value || coDate.value < todayStr) coDate.value = todayStr;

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
    statusEl.textContent = 'Enter your Ranchi area or PIN code (e.g., Argora - 834001)';
    statusEl.className = 'text-[11px] font-semibold mt-1 text-slate-500';
    submitBtn.disabled = false;
    submitBtn.classList.remove('opacity-50', 'cursor-not-allowed');
    return false;
  }

  if (!check.available) {
    statusEl.textContent = 'Delivery Unavailable at this location / PIN code. We deliver only in listed Ranchi PIN codes.';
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
  const isToday = dateVal === getTodayISTDateString();
  const istHour = getCurrentISTHour();

  const slotStates = ['morning', 'evening'].map(key => {
    const s = slotsConfig[key] || DEFAULT_SLOTS[key];
    const bookingKey = `${dateVal}|${key}`;
    const bookedCount = BACKEND_CONFIG.USE_REMOTE_BACKEND
      ? Number(slotBookings[bookingKey] || 0)
      : orders.filter(o => o.deliveryDate === dateVal && o.slotKey === key && o.status !== 'Cancelled').length;
    const remainingCap = Math.max(0, s.capacity - bookedCount);
    const passedToday = isToday && istHour >= s.cutoffHour;
    const disabled = !s.enabled || remainingCap === 0 || passedToday;
    return { key, s, remainingCap, passedToday, disabled };
  });

  const activeChoice = slotStates.find(st => st.key === selectedSlotKey && !st.disabled)
    || slotStates.find(st => !st.disabled)
    || null;
  selectedSlotKey = activeChoice ? activeChoice.key : null;

  grid.innerHTML = slotStates.map(({ key, s, remainingCap, passedToday, disabled }) => {
    const isSelected = !disabled && selectedSlotKey === key;
    const statusText = !s.enabled
      ? 'Disabled by Admin'
      : passedToday
        ? 'Slot Closed for Today (IST)'
        : remainingCap === 0
          ? 'Slot Full'
          : `${remainingCap} slots left`;

    return `
      <div onclick="${disabled ? '' : `selectDeliverySlot('${key}')`}" class="p-3.5 rounded-2xl border-2 transition ${disabled ? 'bg-slate-100 border-slate-200 opacity-60 cursor-not-allowed' : isSelected ? 'bg-[#EAF7ED] border-[#146B32] cursor-pointer shadow-sm' : 'bg-white border-slate-200 hover:border-emerald-300 cursor-pointer'}">
        <div class="flex items-center justify-between">
          <span class="font-display font-bold text-xs sm:text-sm text-[#0B4523]">${s.label}</span>
          <span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${disabled ? 'bg-slate-200 text-slate-600' : 'bg-white text-[#146B32]'} tabular-nums">${statusText}</span>
        </div>
        <div class="text-xs font-semibold text-slate-700 mt-1 tabular-nums">${s.time}</div>
      </div>
    `;
  }).join('');
}

function selectDeliverySlot(key) {
  selectedSlotKey = key;
  renderCheckoutSlotCards();
}

function renderCheckoutSummary() {
  const { subtotal, deliveryFee, grandTotal, detailedItems } = getCartTotals();
  document.getElementById('co-items-summary').innerHTML = detailedItems.map(it => `
    <div class="flex justify-between tabular-nums">
      <span>${it.name} (${it.unit}) × ${it.qty}</span>
      <span class="font-semibold">₹${it.lineTotal}</span>
    </div>
  `).join('');
  document.getElementById('co-total-summary').innerHTML = `
    <span>Grand Total (${deliveryFee === 0 ? 'Free Delivery' : 'Incl. ₹25 Delivery'})</span>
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

  const slot = slotsConfig[selectedSlotKey] || DEFAULT_SLOTS[selectedSlotKey];
  const isToday = deliveryDate === todayStr;
  const bookingKey = `${deliveryDate}|${selectedSlotKey}`;
  const bookedCount = BACKEND_CONFIG.USE_REMOTE_BACKEND
    ? Number(slotBookings[bookingKey] || 0)
    : orders.filter(o => o.deliveryDate === deliveryDate && o.slotKey === selectedSlotKey && o.status !== 'Cancelled').length;
  if (!slot.enabled || bookedCount >= slot.capacity || (isToday && getCurrentISTHour() >= slot.cutoffHour)) {
    return showToast('Selected delivery slot is closed or full. Please pick another slot or date.', 'warn');
  }

  const { subtotal, deliveryFee, grandTotal, detailedItems } = getCartTotals();
  if (detailedItems.length === 0) return;
  if (subtotal < 100) {
    return showToast(`Minimum order for delivery is ₹100. Add ₹${100 - subtotal} more!`, 'warn');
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

  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) {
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
          slotKey: slot.key,
          items: detailedItems.map(i => ({ id: i.id, qty: i.qty }))
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (submitBtn) submitBtn.disabled = false;
        return showToast(data.message || 'Order failed. Please try again.', 'warn');
      }
      newOrder = data.order;
      if (Array.isArray(data.products)) {
        products = data.products;
        saveState(STORAGE_KEYS.PRODUCTS, products);
      }
      slotBookings[bookingKey] = bookedCount + 1;
    } catch (err) {
      if (submitBtn) submitBtn.disabled = false;
      return showToast('Server se connect nahi ho paya. Please dubara try karein.', 'warn');
    }
  }

  if (!newOrder) {
    // Local fallback when backend is disabled or offline
    detailedItems.forEach(item => {
      const p = products.find(prod => prod.id === item.id);
      if (p) p.stock = Math.max(0, p.stock - item.qty);
    });
    saveState(STORAGE_KEYS.PRODUCTS, products);

    const orderId = 'FK-' + String(Math.floor(100000 + Math.random() * 900000));
    newOrder = {
      id: orderId,
      customerName: name,
      mobile,
      area,
      address,
      deliveryDate,
      slotKey: slot.key,
      slotLabel: `${slot.label} (${slot.time})`,
      items: detailedItems.map(i => ({ id: i.id, name: i.name, unit: i.unit, qty: i.qty, price: i.unitPrice })),
      subtotal,
      deliveryFee,
      grandTotal,
      status: 'Confirmed',
      createdAt: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
    };
  }

  if (submitBtn) submitBtn.disabled = false;

  orders.unshift(newOrder);
  saveState(STORAGE_KEYS.ORDERS, orders);

  userProfile = { name, mobile, address, location: area };
  saveState(STORAGE_KEYS.USER, userProfile);

  cart = [];
  saveState(STORAGE_KEYS.CART, cart);

  closeCheckoutModal();
  refreshAllUI();
  showToast(`Order ${newOrder.id} confirmed! Opening WhatsApp...`);

  // Build structured WhatsApp order message
  const itemLines = newOrder.items.map((it, idx) => `${idx + 1}. ${it.name} (${it.unit}) x ${it.qty} = ₹${it.price * it.qty}`).join('\n');
  const waText =
    `🛒 *NEW FRESH KART ORDER*\n` +
    `Order ID: *${newOrder.id}*\n` +
    `Name: ${name}\n` +
    `Mobile: ${mobile}\n` +
    `Location: ${area}\n` +
    `Address: ${address}\n` +
    `Date & Slot: ${deliveryDate} | ${newOrder.slotLabel}\n\n` +
    `*Items Ordered:*\n${itemLines}\n\n` +
    `Delivery: ${newOrder.deliveryFee === 0 ? 'FREE' : '₹' + newOrder.deliveryFee}\n` +
    `*Total Payable (COD): ₹${newOrder.grandTotal}*`;

  const waUrl = `https://wa.me/${COMPANY_INFO.whatsappDigits}?text=${encodeURIComponent(waText)}`;
  window.open(waUrl, '_blank', 'noopener');

  const ordersInput = document.getElementById('orders-mobile-input');
  if (ordersInput) ordersInput.value = mobile;
  switchView('orders');
}

async function renderOrdersView() {
  const container = document.getElementById('orders-list-container');
  const inputEl = document.getElementById('orders-mobile-input');
  if (!container) return;

  const mobileQuery = (inputEl?.value || userProfile.mobile || '').trim();
  if (inputEl && !inputEl.value && userProfile.mobile) inputEl.value = userProfile.mobile;

  if (!/^\d{10}$/.test(mobileQuery)) {
    container.innerHTML = `<div class="glass-panel rounded-3xl p-8 text-center text-slate-500 text-sm">Apne orders dekhne ke liye upar apna 10-digit mobile number daalein.</div>`;
    return;
  }

  let filtered = [];
  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) {
    try {
      const res = await fetch(`${BACKEND_CONFIG.API_BASE_URL}/orders?mobile=${encodeURIComponent(mobileQuery)}&_t=${Date.now()}`, {
        cache: 'no-store'
      });
      const data = await res.json();
      if (res.ok && data.success) {
        filtered = Array.isArray(data.orders) ? data.orders : [];
      } else {
        filtered = orders.filter(o => o.mobile === mobileQuery);
      }
    } catch (err) {
      filtered = orders.filter(o => o.mobile === mobileQuery);
    }
  } else {
    filtered = orders.filter(o => o.mobile === mobileQuery);
  }

  if (filtered.length === 0) {
    container.innerHTML = `<div class="glass-panel rounded-3xl p-8 text-center text-slate-500 text-sm">No orders found for ${escapeHTML(mobileQuery)}. Place an order to track it here!</div>`;
    return;
  }

  container.innerHTML = filtered.map(o => `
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
}
