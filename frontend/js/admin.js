let adminOrdersLoading = false;
let adminOrdersLoaded = false;

function switchAdminTab(tabName) {
  currentAdminTab = tabName;
  document.querySelectorAll('.admin-tab-btn').forEach(btn => {
    const active = btn.dataset.admintab === tabName;
    btn.className = active
      ? 'admin-tab-btn px-3.5 py-2 rounded-xl bg-[#146B32] text-white font-display font-semibold text-xs sm:text-sm'
      : 'admin-tab-btn px-3.5 py-2 rounded-xl bg-white text-slate-700 border border-slate-200 font-display font-semibold text-xs sm:text-sm';
  });
  renderAdminView();
}

async function loadAdminOrders(silent = false) {
  if (adminOrdersLoading) return;
  if (!BACKEND_CONFIG.USE_REMOTE_BACKEND || !isAdminAuthenticated()) return;
  adminOrdersLoading = true;
  try {
    const apiRes = await adminApiRequest('/admin/orders', 'GET');
    if (isAdminAuthenticated() && apiRes.ok && apiRes.data && Array.isArray(apiRes.data.orders)) {
      orders = apiRes.data.orders;
      adminOrdersLoaded = true;
      if (!silent && currentView === 'admin') renderAdminView();
    }
  } finally {
    adminOrdersLoading = false;
  }
}

function getAdminSession() {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEYS.ADMIN_AUTH) || 'null');
  } catch (e) {
    return null;
  }
}

function getAdminEmail() {
  return getAdminSession()?.email || '';
}

function isAdminAuthenticated() {
  const session = getAdminSession();
  return Boolean(session && session.email && session.token);
}

function getAdminHeaders() {
  const token = getAdminSession()?.token || '';
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };
}

async function adminApiRequest(endpoint, method, body = null) {
  try {
    const options = { method, headers: getAdminHeaders() };
    if (body !== null) options.body = JSON.stringify(body);
    const res = await fetch(`${BACKEND_CONFIG.API_BASE_URL}${endpoint}`, options);
    const data = await res.json();
    if (res.status === 401) {
      logoutAdminOwner('Admin session expired. Please sign in again.');
      return { ok: false, expired: true, data };
    }
    if (!res.ok || !data.success) {
      showToast(data.message || 'Admin request failed', 'warn');
      return { ok: false, data };
    }
    return { ok: true, data };
  } catch (err) {
    showToast('Database server se connect nahi ho paya! Change save nahi hua.', 'warn');
    return { ok: false, offline: true, data: null };
  }
}

async function handleAdminOwnerLogin(e) {
  e.preventDefault();
  const emailInput = (document.getElementById('admin-login-email')?.value || '').trim().toLowerCase();
  const passwordInput = document.getElementById('admin-login-password');
  const password = passwordInput?.value || '';
  const errBox = document.getElementById('admin-login-error');
  const statusBox = document.getElementById('admin-login-status');
  const loginBtn = document.getElementById('admin-login-btn');

  errBox.classList.add('hidden');
  statusBox.classList.add('hidden');

  if (!emailInput || !password) {
    errBox.textContent = 'Enter owner email and admin password.';
    errBox.classList.remove('hidden');
    return;
  }

  if (loginBtn) loginBtn.disabled = true;
  try {
    const res = await fetch(`${BACKEND_CONFIG.API_BASE_URL}/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailInput, password })
    });
    const data = await res.json();
    if (!res.ok || !data.success || !data.token) {
      errBox.textContent = data.message || 'Admin sign-in failed.';
      errBox.classList.remove('hidden');
      return;
    }

    sessionStorage.setItem(
      STORAGE_KEYS.ADMIN_AUTH,
      JSON.stringify({ email: data.email || emailInput, token: data.token, loggedInAt: Date.now() })
    );
    passwordInput.value = '';
    showToast('Admin login successful.');
    await loadAdminOrders(true);
    renderAdminView();
  } catch (err) {
    errBox.textContent = 'Server unreachable. Unable to sign in.';
    errBox.classList.remove('hidden');
  } finally {
    if (loginBtn) loginBtn.disabled = false;
  }
}

function logoutAdminOwner(customMessage = 'Admin logged out') {
  sessionStorage.removeItem(STORAGE_KEYS.ADMIN_AUTH);
  adminOrdersLoaded = false;
  adminOrdersLoading = false;
  pendingDeleteProductId = null;
  pendingDeleteOrderId = null;
  pendingDeleteCategoryId = null;
  pendingDeleteLocationId = null;
  pendingDeleteSlotKey = null;
  pendingDeleteTestimonialId = null;
  orders = [];
  const passwordInput = document.getElementById('admin-login-password');
  const statusBox = document.getElementById('admin-login-status');
  const errBox = document.getElementById('admin-login-error');
  if (passwordInput) passwordInput.value = '';
  if (statusBox) statusBox.classList.add('hidden');
  if (errBox) errBox.classList.add('hidden');
  showToast(customMessage, customMessage.includes('expired') ? 'warn' : 'success');
  renderAdminView();
}

function renderAdminView() {
  const gate = document.getElementById('admin-login-gate');
  const authPanel = document.getElementById('admin-authenticated-panel');
  const area = document.getElementById('admin-content-area');
  const ownerBadge = document.getElementById('admin-verified-owner-label');
  if (!gate || !authPanel || !area) return;

  if (!isAdminAuthenticated()) {
    gate.classList.remove('hidden');
    authPanel.classList.add('hidden');
    if (window.lucide) lucide.createIcons();
    return;
  }

  gate.classList.add('hidden');
  authPanel.classList.remove('hidden');
  if (ownerBadge) ownerBadge.textContent = `Verified Owner: ${getAdminEmail()}`;

  if (BACKEND_CONFIG.USE_REMOTE_BACKEND && !adminOrdersLoaded) {
    loadAdminOrders(false);
  }

  const slotEntries = Object.values(slotsConfig || {});

  if (currentAdminTab === 'dashboard') {
    const valid = orders.filter(o => o.status !== 'Cancelled');
    const revenue = valid.reduce((s, o) => s + o.grandTotal, 0);
    area.innerHTML = `
      <div class="grid grid-cols-2 lg:grid-cols-6 gap-4 tabular-nums">
        <div class="glass-card rounded-3xl p-5"><div class="text-xs text-slate-500">Revenue</div><div class="font-display font-extrabold text-2xl text-[#146B32] mt-1">₹${revenue}</div></div>
        <div class="glass-card rounded-3xl p-5"><div class="text-xs text-slate-500">Orders</div><div class="font-display font-extrabold text-2xl text-[#0B4523] mt-1">${valid.length}</div></div>
        <div class="glass-card rounded-3xl p-5"><div class="text-xs text-slate-500">Products</div><div class="font-display font-extrabold text-2xl text-[#FF641F] mt-1">${products.length}</div></div>
        <div class="glass-card rounded-3xl p-5"><div class="text-xs text-slate-500">Low Stock</div><div class="font-display font-extrabold text-2xl text-rose-600 mt-1">${products.filter(p => p.stock < 15).length}</div></div>
        <div class="glass-card rounded-3xl p-5"><div class="text-xs text-slate-500">Categories</div><div class="font-display font-extrabold text-2xl text-[#0B4523] mt-1">${categories.length}</div></div>
        <div class="glass-card rounded-3xl p-5"><div class="text-xs text-slate-500">Locations</div><div class="font-display font-extrabold text-2xl text-[#146B32] mt-1">${locations.length}</div></div>
      </div>
    `;
  } else if (currentAdminTab === 'orders') {
    area.innerHTML = `
      <div class="glass-panel rounded-3xl p-5 overflow-x-auto">
        <table class="w-full text-left text-xs sm:text-sm tabular-nums">
          <thead><tr class="border-b border-slate-200 text-slate-500 font-display uppercase text-xs"><th class="py-2 pr-3">ID</th><th class="py-2 pr-3">Customer</th><th class="py-2 pr-3">Slot</th><th class="py-2 pr-3">Total</th><th class="py-2 pr-3">Delivery Expense</th><th class="py-2 pr-3">Delivery Notes</th><th class="py-2 pr-3">Status</th><th class="py-2">Action</th></tr></thead>
          <tbody class="divide-y divide-slate-100">
            ${orders.length ? orders.map(o => `
              <tr>
                <td class="py-3 pr-3 font-bold">${escapeHTML(o.id)}</td>
                <td class="py-3 pr-3">${escapeHTML(o.customerName)} (${escapeHTML(o.mobile)})</td>
                <td class="py-3 pr-3">${escapeHTML(o.deliveryDate)} • ${escapeHTML(o.slotLabel)}</td>
                <td class="py-3 pr-3 font-bold">₹${o.grandTotal}</td>
                <td class="py-3 pr-3"><input type="number" min="0" step="0.01" value="${Number(o.deliveryExpense) || 0}" onchange="adminUpdateOrderDetails('${escapeHTML(o.id)}', 'deliveryExpense', this.value)" class="w-24 px-2 py-1 rounded-lg border border-slate-200" aria-label="Delivery expense for ${escapeHTML(o.id)}" /></td>
                <td class="py-3 pr-3"><input type="text" maxlength="1000" value="${escapeHTML(o.deliveryNotes || '')}" onchange="adminUpdateOrderDetails('${escapeHTML(o.id)}', 'deliveryNotes', this.value)" class="w-40 px-2 py-1 rounded-lg border border-slate-200" aria-label="Delivery notes for ${escapeHTML(o.id)}" /></td>
                <td class="py-3 pr-3">
                  <select onchange="adminUpdateOrderStatus('${escapeHTML(o.id)}', this.value)" class="px-2 py-1 rounded-xl border border-slate-200 text-xs">
                    ${['Confirmed', 'Packed', 'Out for Delivery', 'Delivered', 'Cancelled'].map(st => `<option value="${st}" ${o.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                  </select>
                </td>
                <td class="py-3"><button onclick="deleteAdminOrder('${escapeHTML(o.id)}')" class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold">${pendingDeleteOrderId === o.id ? 'Confirm?' : 'Delete'}</button></td>
              </tr>
            `).join('') : `<tr><td colspan="8" class="py-6 text-center text-slate-500">No orders yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
  } else if (currentAdminTab === 'products') {
    const categoryOptions = categories.map(c => c.name);
    area.innerHTML = `
      <div class="space-y-4">
        <form onsubmit="adminAddProduct(event)" class="glass-panel rounded-3xl p-5 space-y-3">
          <div class="grid grid-cols-1 sm:grid-cols-4 lg:grid-cols-7 gap-3 items-end">
            <input id="adm-new-name" required placeholder="Product Name" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            <select id="adm-new-cat" required class="px-3 py-2 rounded-xl border border-slate-200 text-sm">
              ${categoryOptions.length
                ? categoryOptions.map(c => `<option value="${escapeHTML(c)}">${escapeHTML(c)}</option>`).join('')
                : '<option value="">Add category first</option>'}
            </select>
            <input id="adm-new-unit" required placeholder="Unit (1 kg)" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            <div class="flex gap-2">
              <input id="adm-new-price" type="number" min="1" required placeholder="Price" class="w-1/3 px-2.5 py-2 rounded-xl border border-slate-200 text-sm" />
              <input id="adm-new-discount" type="number" min="0" max="95" value="0" placeholder="Disc %" class="w-1/3 px-2.5 py-2 rounded-xl border border-slate-200 text-sm" />
              <input id="adm-new-stock" type="number" min="0" required placeholder="Stock" class="w-1/3 px-2.5 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <input id="adm-new-desc" placeholder="Description (optional)" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            <input id="adm-new-img-url" type="url" placeholder="Photo URL (optional)" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            <div class="flex gap-2 items-center">
              <label class="flex-1 cursor-pointer px-3 py-2 rounded-xl border border-dashed border-emerald-400 bg-emerald-50/70 hover:bg-emerald-100/70 text-[11px] font-semibold text-[#0B4523] text-center truncate transition">
                <span id="adm-new-file-label">📁 Upload Photo</span>
                <input id="adm-new-img-file" type="file" accept="image/*" onchange="handleAdminNewImageFile(this)" class="hidden" />
              </label>
              <button type="submit" class="btn-3d-green py-2.5 px-4 rounded-xl font-bold text-xs shrink-0">+ Add</button>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-700">
            <label class="inline-flex items-center gap-1.5 cursor-pointer"><input id="adm-new-bestseller" type="checkbox" class="accent-[#146B32]" /> Best Seller</label>
            <label class="inline-flex items-center gap-1.5 cursor-pointer"><input id="adm-new-offer" type="checkbox" class="accent-[#146B32]" /> Today's Offer</label>
          </div>
          <input id="adm-new-img-data" type="hidden" value="" />
        </form>
        <div class="glass-panel rounded-3xl p-5 overflow-x-auto">
          <table class="w-full text-left text-xs sm:text-sm tabular-nums">
            <thead>
              <tr class="border-b border-slate-200 text-slate-500 font-display uppercase text-xs">
                <th class="py-2 pr-3">Photo</th>
                <th class="py-2 pr-3">Name &amp; Category</th>
                <th class="py-2 pr-3">Unit</th>
                <th class="py-2 pr-3">Flags</th>
                <th class="py-2 pr-3">Price</th>
                <th class="py-2 pr-3">Disc %</th>
                <th class="py-2 pr-3">Stock</th>
                <th class="py-2">Action</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${products.length ? products.map(p => {
                const isActive = p.active !== false && p.active !== 0;
                const stockLabel = !isActive
                  ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">Hidden</span>'
                  : p.stock <= 0
                    ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">Out of Stock</span>'
                    : p.stock < 15
                      ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">Low</span>'
                      : '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">In Stock</span>';
                const catChoices = Array.from(new Set([...categoryOptions, p.category].filter(Boolean)));
                return `
                  <tr class="${isActive ? '' : 'opacity-65 bg-slate-50/70'}">
                    <td class="py-2.5 pr-3">
                      <div class="flex items-center gap-2.5">
                        <img src="${escapeHTML(p.image || '')}" onerror="this.src='https://placehold.co/100x100/FFF8E9/146B32?text=Item'" alt="${escapeHTML(p.name)}" class="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0 bg-white" />
                        <div class="flex flex-col gap-1">
                          <label class="cursor-pointer px-2 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[#146B32] text-[10px] font-bold text-center border border-emerald-200 transition">
                            Change Photo
                            <input type="file" accept="image/*" onchange="handleAdminRowImageUpload('${escapeHTML(p.id)}', this)" class="hidden" />
                          </label>
                          <button type="button" onclick="promptAdminImageUrl('${escapeHTML(p.id)}', this)" class="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-semibold transition">Paste URL</button>
                        </div>
                      </div>
                    </td>
                    <td class="py-2.5 pr-3 space-y-1">
                      <input type="text" value="${escapeHTML(p.name)}" onchange="updateProductField('${escapeHTML(p.id)}', 'name', this.value)" class="w-36 px-2 py-1 rounded-lg border border-slate-200 font-bold text-xs" />
                      <select onchange="updateProductField('${escapeHTML(p.id)}', 'category', this.value)" class="w-36 px-2 py-1 rounded-lg border border-slate-200 text-[11px]">
                        ${catChoices.map(c => `<option value="${escapeHTML(c)}" ${p.category === c ? 'selected' : ''}>${escapeHTML(c)}</option>`).join('')}
                      </select>
                      <div>${stockLabel}</div>
                    </td>
                    <td class="py-2.5 pr-3">
                      <input type="text" value="${escapeHTML(p.unit)}" onchange="updateProductField('${escapeHTML(p.id)}', 'unit', this.value)" class="w-24 px-2 py-1 rounded-lg border border-slate-200 text-xs" />
                    </td>
                    <td class="py-2.5 pr-3 space-y-1 text-[11px] font-semibold">
                      <label class="flex items-center gap-1 cursor-pointer"><input type="checkbox" ${isActive ? 'checked' : ''} onchange="updateProductField('${escapeHTML(p.id)}', 'active', this.checked)" class="accent-[#146B32]" /> Active</label>
                      <label class="flex items-center gap-1 cursor-pointer"><input type="checkbox" ${p.bestSeller ? 'checked' : ''} onchange="updateProductField('${escapeHTML(p.id)}', 'bestSeller', this.checked)" class="accent-[#146B32]" /> Best</label>
                      <label class="flex items-center gap-1 cursor-pointer"><input type="checkbox" ${p.todayOffer ? 'checked' : ''} onchange="updateProductField('${escapeHTML(p.id)}', 'todayOffer', this.checked)" class="accent-[#146B32]" /> Offer</label>
                    </td>
                    <td class="py-2.5 pr-3"><input type="number" min="1" value="${p.originalPrice}" onchange="updateProductField('${escapeHTML(p.id)}', 'originalPrice', Number(this.value))" class="w-20 px-2 py-1 rounded-lg border border-slate-200" /></td>
                    <td class="py-2.5 pr-3"><input type="number" min="0" max="95" value="${p.discount}" onchange="updateProductField('${escapeHTML(p.id)}', 'discount', Number(this.value))" class="w-16 px-2 py-1 rounded-lg border border-slate-200" /></td>
                    <td class="py-2.5 pr-3"><input type="number" min="0" value="${p.stock}" onchange="updateProductField('${escapeHTML(p.id)}', 'stock', Number(this.value))" class="w-16 px-2 py-1 rounded-lg border border-slate-200" /></td>
                    <td class="py-2.5"><button onclick="deleteAdminProduct('${escapeHTML(p.id)}')" class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold">${pendingDeleteProductId === p.id ? 'Confirm?' : 'Delete'}</button></td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="8" class="py-6 text-center text-slate-500">No products in database yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } else if (currentAdminTab === 'categories') {
    area.innerHTML = `
      <div class="space-y-4">
        <form onsubmit="adminAddCategory(event)" class="glass-panel rounded-3xl p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
          <input id="adm-cat-name" required placeholder="Category Name" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          <input id="adm-cat-img" type="url" placeholder="Image URL (optional)" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          <input id="adm-cat-bg" placeholder="Tailwind bg (from-emerald-50 to-lime-50)" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          <input id="adm-cat-order" type="number" value="0" placeholder="Sort Order" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          <button type="submit" class="btn-3d-green py-2.5 px-4 rounded-xl font-bold text-xs">+ Add Category</button>
        </form>
        <div class="glass-panel rounded-3xl p-5 overflow-x-auto">
          <table class="w-full text-left text-xs sm:text-sm tabular-nums">
            <thead><tr class="border-b border-slate-200 text-slate-500 font-display uppercase text-xs"><th class="py-2 pr-3">Name</th><th class="py-2 pr-3">Image URL</th><th class="py-2 pr-3">Order</th><th class="py-2 pr-3">Active</th><th class="py-2">Action</th></tr></thead>
            <tbody class="divide-y divide-slate-100">
              ${categories.length ? categories.map(c => `
                <tr>
                  <td class="py-2.5 pr-3"><input type="text" value="${escapeHTML(c.name)}" onchange="adminUpdateCategory('${escapeHTML(c.id)}', { name: this.value })" class="px-2 py-1 rounded-lg border border-slate-200 font-semibold" /></td>
                  <td class="py-2.5 pr-3"><input type="url" value="${escapeHTML(c.image || '')}" onchange="adminUpdateCategory('${escapeHTML(c.id)}', { image: this.value })" class="w-56 px-2 py-1 rounded-lg border border-slate-200 text-xs" /></td>
                  <td class="py-2.5 pr-3"><input type="number" value="${Number(c.sortOrder) || 0}" onchange="adminUpdateCategory('${escapeHTML(c.id)}', { sortOrder: Number(this.value) })" class="w-16 px-2 py-1 rounded-lg border border-slate-200" /></td>
                  <td class="py-2.5 pr-3"><input type="checkbox" ${c.active !== false ? 'checked' : ''} onchange="adminUpdateCategory('${escapeHTML(c.id)}', { active: this.checked })" class="w-4 h-4 accent-[#146B32]" /></td>
                  <td class="py-2.5"><button onclick="deleteAdminCategory('${escapeHTML(c.id)}')" class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold">${pendingDeleteCategoryId === c.id ? 'Confirm?' : 'Delete'}</button></td>
                </tr>
              `).join('') : `<tr><td colspan="5" class="py-6 text-center text-slate-500">No categories yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } else if (currentAdminTab === 'slots') {
    area.innerHTML = `
      <div class="space-y-4 tabular-nums">
        <form onsubmit="adminAddSlot(event)" class="glass-panel rounded-3xl p-5 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
          <input id="adm-slot-key" required placeholder="Key (e.g. afternoon)" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          <input id="adm-slot-label" required placeholder="Label (Afternoon Slot)" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          <input id="adm-slot-time" required placeholder="Time (12:00 PM – 3:00 PM)" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          <input id="adm-slot-cutoff" type="number" min="0" max="23" required placeholder="Cutoff Hour (0-23)" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          <input id="adm-slot-cap" type="number" min="1" required placeholder="Capacity" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          <button type="submit" class="btn-3d-green py-2.5 px-4 rounded-xl font-bold text-xs">+ Add Slot</button>
        </form>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
          ${slotEntries.length ? slotEntries.map(s => {
            const key = s.key || s.id;
            return `
              <div class="glass-card rounded-3xl p-6 space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">${escapeHTML(key)}</span>
                  <div class="flex items-center gap-3">
                    <label class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input type="checkbox" ${s.enabled ? 'checked' : ''} onchange="updateSlotConfig('${escapeHTML(key)}', 'enabled', this.checked)" class="w-4 h-4 accent-[#146B32]" />
                      <span>Active</span>
                    </label>
                    <button onclick="deleteAdminSlot('${escapeHTML(key)}')" class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold">${pendingDeleteSlotKey === key ? 'Confirm?' : 'Delete'}</button>
                  </div>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="block text-[11px] font-semibold text-slate-500 mb-1">Label</label>
                    <input type="text" value="${escapeHTML(s.label)}" onchange="updateSlotConfig('${escapeHTML(key)}', 'label', this.value)" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                  </div>
                  <div>
                    <label class="block text-[11px] font-semibold text-slate-500 mb-1">Time Window</label>
                    <input type="text" value="${escapeHTML(s.time)}" onchange="updateSlotConfig('${escapeHTML(key)}', 'time', this.value)" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                  </div>
                  <div>
                    <label class="block text-[11px] font-semibold text-slate-500 mb-1">Same-Day Cutoff Hour (0-23 IST)</label>
                    <input type="number" min="0" max="23" value="${s.cutoffHour}" onchange="updateSlotConfig('${escapeHTML(key)}', 'cutoffHour', Number(this.value))" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                  </div>
                  <div>
                    <label class="block text-[11px] font-semibold text-slate-500 mb-1">Max Orders Per Slot</label>
                    <input type="number" min="1" max="500" value="${s.capacity}" onchange="updateSlotConfig('${escapeHTML(key)}', 'capacity', Number(this.value))" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                  </div>
                </div>
              </div>
            `;
          }).join('') : `<div class="col-span-full glass-card rounded-3xl p-6 text-sm text-slate-500 text-center">No delivery slots configured in database.</div>`}
        </div>
      </div>
    `;
  } else if (currentAdminTab === 'locations') {
    area.innerHTML = `
      <div class="space-y-4">
        <form onsubmit="adminAddLocation(event)" class="glass-panel rounded-3xl p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
          <input id="adm-loc-name" required placeholder="Area Name (e.g. Argora)" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          <input id="adm-loc-pin" required pattern="[0-9]{6}" maxlength="6" placeholder="6-digit PIN" class="px-3 py-2 rounded-xl border border-slate-200 text-sm tabular-nums" />
          <input id="adm-loc-city" value="Ranchi" placeholder="City" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          <input id="adm-loc-note" placeholder="Note (optional)" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          <button type="submit" class="btn-3d-green py-2.5 px-4 rounded-xl font-bold text-xs">+ Add Location</button>
        </form>
        <div class="glass-panel rounded-3xl p-5 overflow-x-auto">
          <table class="w-full text-left text-xs sm:text-sm tabular-nums">
            <thead><tr class="border-b border-slate-200 text-slate-500 font-display uppercase text-xs"><th class="py-2 pr-3">Area</th><th class="py-2 pr-3">PIN</th><th class="py-2 pr-3">City</th><th class="py-2 pr-3">Note</th><th class="py-2 pr-3">Active</th><th class="py-2">Action</th></tr></thead>
            <tbody class="divide-y divide-slate-100">
              ${locations.length ? locations.map(loc => `
                <tr>
                  <td class="py-2.5 pr-3"><input type="text" value="${escapeHTML(loc.name)}" onchange="adminUpdateLocation('${escapeHTML(loc.id)}', { name: this.value })" class="px-2 py-1 rounded-lg border border-slate-200 font-semibold" /></td>
                  <td class="py-2.5 pr-3"><input type="text" maxlength="6" value="${escapeHTML(loc.pin)}" onchange="adminUpdateLocation('${escapeHTML(loc.id)}', { pin: this.value })" class="w-24 px-2 py-1 rounded-lg border border-slate-200" /></td>
                  <td class="py-2.5 pr-3"><input type="text" value="${escapeHTML(loc.city || 'Ranchi')}" onchange="adminUpdateLocation('${escapeHTML(loc.id)}', { city: this.value })" class="w-28 px-2 py-1 rounded-lg border border-slate-200" /></td>
                  <td class="py-2.5 pr-3"><input type="text" value="${escapeHTML(loc.note || '')}" onchange="adminUpdateLocation('${escapeHTML(loc.id)}', { note: this.value })" class="w-48 px-2 py-1 rounded-lg border border-slate-200 text-xs" /></td>
                  <td class="py-2.5 pr-3"><input type="checkbox" ${loc.active !== false ? 'checked' : ''} onchange="adminUpdateLocation('${escapeHTML(loc.id)}', { active: this.checked })" class="w-4 h-4 accent-[#146B32]" /></td>
                  <td class="py-2.5"><button onclick="deleteAdminLocation('${escapeHTML(loc.id)}')" class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold">${pendingDeleteLocationId === loc.id ? 'Confirm?' : 'Delete'}</button></td>
                </tr>
              `).join('') : `<tr><td colspan="6" class="py-6 text-center text-slate-500">No serviceable locations yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } else if (currentAdminTab === 'settings') {
    const s = storeSettings || {};
    area.innerHTML = `
      <div class="space-y-6">
        <form onsubmit="adminSaveStoreSettings(event)" class="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
          <h3 class="font-display font-bold text-base text-[#0B4523]">Store Settings, Pricing &amp; Banners</h3>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div><label class="block font-semibold text-slate-600 mb-1">Brand Name *</label><input id="adm-set-brand" required value="${escapeHTML(s.brandName || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" /></div>
            <div><label class="block font-semibold text-slate-600 mb-1">Sub-Brand</label><input id="adm-set-subbrand" value="${escapeHTML(s.subBrand || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" /></div>
            <div><label class="block font-semibold text-slate-600 mb-1">City</label><input id="adm-set-city" value="${escapeHTML(s.city || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" /></div>
            <div><label class="block font-semibold text-slate-600 mb-1">Phone Display</label><input id="adm-set-phone" value="${escapeHTML(s.phoneDisplay || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" /></div>
            <div><label class="block font-semibold text-slate-600 mb-1">WhatsApp Digits</label><input id="adm-set-wa" value="${escapeHTML(s.whatsappDigits || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" /></div>
            <div><label class="block font-semibold text-slate-600 mb-1">Support Email</label><input id="adm-set-email" type="email" value="${escapeHTML(s.supportEmail || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" /></div>
            <div><label class="block font-semibold text-slate-600 mb-1">Min Order (₹)</label><input id="adm-set-min" type="number" min="0" required value="${Number(s.minOrderAmount ?? 100)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" /></div>
            <div><label class="block font-semibold text-slate-600 mb-1">Free Delivery Above (₹)</label><input id="adm-set-free" type="number" min="0" required value="${Number(s.freeDeliveryThreshold ?? 200)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" /></div>
            <div><label class="block font-semibold text-slate-600 mb-1">Delivery Fee (₹)</label><input id="adm-set-fee" type="number" min="0" required value="${Number(s.deliveryFee ?? 25)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" /></div>
            <div><label class="block font-semibold text-slate-600 mb-1">Hero Badge</label><input id="adm-set-hbadge" value="${escapeHTML(s.heroBadge || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" /></div>
            <div><label class="block font-semibold text-slate-600 mb-1">Hero Title</label><input id="adm-set-htitle" value="${escapeHTML(s.heroTitle || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" /></div>
            <div><label class="block font-semibold text-slate-600 mb-1">Hero Image URL</label><input id="adm-set-himg" type="url" value="${escapeHTML(s.heroImage || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" /></div>
            <div class="sm:col-span-3"><label class="block font-semibold text-slate-600 mb-1">Hero Subtitle</label><input id="adm-set-hsub" value="${escapeHTML(s.heroSubtitle || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" /></div>
            <div><label class="block font-semibold text-slate-600 mb-1">Promo Badge</label><input id="adm-set-pbadge" value="${escapeHTML(s.promoBadge || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" /></div>
            <div><label class="block font-semibold text-slate-600 mb-1">Promo Title</label><input id="adm-set-ptitle" value="${escapeHTML(s.promoTitle || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" /></div>
            <div><label class="block font-semibold text-slate-600 mb-1">Promo Category</label><input id="adm-set-pcat" value="${escapeHTML(s.promoCategory || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" /></div>
            <div class="sm:col-span-3"><label class="block font-semibold text-slate-600 mb-1">Promo Subtitle</label><input id="adm-set-psub" value="${escapeHTML(s.promoSubtitle || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" /></div>
          </div>
          <button type="submit" class="btn-3d-green px-6 py-2.5 rounded-xl font-bold text-xs">Save Store Settings</button>
        </form>

        <div class="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
          <h3 class="font-display font-bold text-base text-[#0B4523]">Customer Testimonials</h3>
          <form onsubmit="adminAddTestimonial(event)" class="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
            <input id="adm-test-name" required placeholder="Customer Name" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            <input id="adm-test-area" required placeholder="Area" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            <input id="adm-test-rating" type="number" min="1" max="5" value="5" required class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            <input id="adm-test-quote" required placeholder="Review Quote" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            <button type="submit" class="btn-3d-green py-2.5 px-4 rounded-xl font-bold text-xs">+ Add Review</button>
          </form>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs sm:text-sm">
              <thead><tr class="border-b border-slate-200 text-slate-500 font-display uppercase text-xs"><th class="py-2 pr-3">Name</th><th class="py-2 pr-3">Area</th><th class="py-2 pr-3">Rating</th><th class="py-2 pr-3">Quote</th><th class="py-2 pr-3">Active</th><th class="py-2">Action</th></tr></thead>
              <tbody class="divide-y divide-slate-100">
                ${testimonials.length ? testimonials.map(t => `
                  <tr>
                    <td class="py-2 pr-3"><input type="text" value="${escapeHTML(t.name)}" onchange="adminUpdateTestimonial('${escapeHTML(t.id)}', { name: this.value })" class="px-2 py-1 rounded-lg border border-slate-200" /></td>
                    <td class="py-2 pr-3"><input type="text" value="${escapeHTML(t.area)}" onchange="adminUpdateTestimonial('${escapeHTML(t.id)}', { area: this.value })" class="w-28 px-2 py-1 rounded-lg border border-slate-200" /></td>
                    <td class="py-2 pr-3"><input type="number" min="1" max="5" value="${Number(t.rating) || 5}" onchange="adminUpdateTestimonial('${escapeHTML(t.id)}', { rating: Number(this.value) })" class="w-16 px-2 py-1 rounded-lg border border-slate-200" /></td>
                    <td class="py-2 pr-3"><input type="text" value="${escapeHTML(t.quote)}" onchange="adminUpdateTestimonial('${escapeHTML(t.id)}', { quote: this.value })" class="w-64 px-2 py-1 rounded-lg border border-slate-200 text-xs" /></td>
                    <td class="py-2 pr-3"><input type="checkbox" ${t.active !== false ? 'checked' : ''} onchange="adminUpdateTestimonial('${escapeHTML(t.id)}', { active: this.checked })" class="w-4 h-4 accent-[#146B32]" /></td>
                    <td class="py-2"><button onclick="deleteAdminTestimonial('${escapeHTML(t.id)}')" class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold">${pendingDeleteTestimonialId === t.id ? 'Confirm?' : 'Delete'}</button></td>
                  </tr>
                `).join('') : `<tr><td colspan="6" class="py-4 text-center text-slate-500">No testimonials yet.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }
  if (window.lucide) lucide.createIcons();
}

async function adminUpdateOrderStatus(orderId, nextStatus) {
  await updateOrderRecord(orderId, { status: nextStatus });
}

async function adminUpdateOrderDetails(orderId, field, value) {
  if (!['deliveryExpense', 'deliveryNotes'].includes(field)) return;
  const parsedValue = field === 'deliveryExpense' ? Number(value) : String(value).trim();
  if (field === 'deliveryExpense' && (!Number.isFinite(parsedValue) || parsedValue < 0)) {
    showToast('Delivery expense must be a non-negative number.', 'warn');
    return renderAdminView();
  }
  await updateOrderRecord(orderId, { [field]: parsedValue });
}

async function updateOrderRecord(orderId, updates) {
  if (!isAdminAuthenticated()) return showToast('Admin login required!', 'warn');
  if (!orders.some(o => o.id === orderId)) return;

  const apiRes = await adminApiRequest(`/admin/orders/${encodeURIComponent(orderId)}`, 'PUT', updates);
  if (!apiRes.ok) return;

  if (apiRes.data.order) {
    orders = orders.map(existing => existing.id === orderId ? apiRes.data.order : existing);
  }
  await syncWithBackend(true);
  showToast(`Order ${orderId} updated`);
}

async function deleteAdminOrder(orderId) {
  if (!isAdminAuthenticated()) return showToast('Admin login required!', 'warn');
  if (pendingDeleteOrderId !== orderId) {
    pendingDeleteOrderId = orderId;
    return renderAdminView();
  }
  const apiRes = await adminApiRequest(`/admin/orders/${encodeURIComponent(orderId)}`, 'DELETE');
  if (!apiRes.ok) return;
  pendingDeleteOrderId = null;
  orders = orders.filter(o => o.id !== orderId);
  await syncWithBackend(true);
  showToast(`Order ${orderId} deleted`);
}

async function updateProductField(productId, field, value) {
  if (!isAdminAuthenticated()) {
    showToast('Admin login required!', 'warn');
    return false;
  }
  const p = products.find(prod => prod.id === productId);
  if (!p) return false;

  const isBooleanField = field === 'active' || field === 'bestSeller' || field === 'todayOffer';
  const isStringField = ['name', 'category', 'unit', 'description', 'image'].includes(field);
  let sanitized = value;
  if (isBooleanField) {
    sanitized = Boolean(value);
  } else if (isStringField) {
    sanitized = String(value || '').trim();
    if (field !== 'description' && !sanitized) {
      showToast(`Please enter a valid ${field}`, 'warn');
      return false;
    }
  } else {
    if (!Number.isFinite(value)) {
      showToast('Please enter a valid number', 'warn');
      return false;
    }
    if (field === 'originalPrice') sanitized = Math.max(1, Math.round(value));
    else if (field === 'discount') sanitized = Math.min(95, Math.max(0, Math.round(value)));
    else if (field === 'stock') sanitized = Math.max(0, Math.round(value));
  }

  const apiRes = await adminApiRequest(`/admin/products/${encodeURIComponent(productId)}`, 'PATCH', { [field]: sanitized });
  if (!apiRes.ok) return false;

  if (field === 'image') {
    const inlineInput = document.getElementById(`url-input-${productId}`);
    inlineInput?.closest('.inline-url-box')?.remove();
  }

  await syncWithBackend(true);
  showToast(`Updated ${p.name}`);
  return true;
}

function compressAndReadImage(file, callback) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function (ev) {
    const img = new Image();
    img.onload = function () {
      const maxDim = 720;
      let w = img.width;
      let h = img.height;
      if (w > maxDim || h > maxDim) {
        if (w > h) {
          h = Math.round((h * maxDim) / w);
          w = maxDim;
        } else {
          w = Math.round((w * maxDim) / h);
          h = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      callback(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function handleAdminNewImageFile(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  compressAndReadImage(file, (dataUrl) => {
    const hiddenEl = document.getElementById('adm-new-img-data');
    if (hiddenEl) hiddenEl.value = dataUrl;
    const lbl = document.getElementById('adm-new-file-label');
    if (lbl) lbl.textContent = '✓ Photo Ready';
    showToast('Photo loaded & ready to add!');
  });
}

function handleAdminRowImageUpload(productId, input) {
  const file = input.files && input.files[0];
  if (!file) return;
  compressAndReadImage(file, async (dataUrl) => {
    await updateProductField(productId, 'image', dataUrl);
  });
}

function promptAdminImageUrl(productId, btn) {
  const cell = btn.closest('td');
  const existing = cell.querySelector('.inline-url-box');
  if (existing) {
    existing.remove();
    return;
  }
  const prod = products.find(p => p.id === productId);
  const currentUrl = prod && !String(prod.image || '').startsWith('data:') ? prod.image : '';
  const box = document.createElement('div');
  box.className = 'inline-url-box mt-2 flex gap-1 items-center';
  box.innerHTML = `
    <input type="url" id="url-input-${escapeHTML(productId)}" value="${escapeHTML(currentUrl || '')}" placeholder="https://..." class="w-36 px-2 py-1 rounded-lg border border-slate-300 text-[11px] bg-white focus:outline-none focus:border-[#146B32]" />
    <button type="button" onclick="applyAdminImageUrl('${escapeHTML(productId)}')" class="px-2 py-1 rounded-lg bg-[#146B32] text-white text-[10px] font-bold">Save</button>
  `;
  cell.appendChild(box);
  const inputEl = document.getElementById(`url-input-${productId}`);
  if (inputEl) inputEl.focus();
}

async function applyAdminImageUrl(productId) {
  const input = document.getElementById(`url-input-${productId}`);
  if (!input) return;
  const url = input.value.trim();
  if (!url) return showToast('Please enter a valid photo URL', 'warn');
  const updated = await updateProductField(productId, 'image', url);
  if (updated !== false) {
    input.closest('.inline-url-box')?.remove();
  }
}

async function adminAddProduct(e) {
  e.preventDefault();
  if (!isAdminAuthenticated()) return showToast('Admin login required!', 'warn');
  const name = document.getElementById('adm-new-name').value.trim();
  const category = document.getElementById('adm-new-cat').value.trim();
  const unit = document.getElementById('adm-new-unit').value.trim();
  const originalPrice = Number(document.getElementById('adm-new-price').value);
  const discount = Number(document.getElementById('adm-new-discount')?.value || 0);
  const stock = Number(document.getElementById('adm-new-stock').value);
  const description = (document.getElementById('adm-new-desc')?.value || '').trim();
  const bestSeller = Boolean(document.getElementById('adm-new-bestseller')?.checked);
  const todayOffer = Boolean(document.getElementById('adm-new-offer')?.checked);
  const imgData = (document.getElementById('adm-new-img-data')?.value || '').trim();
  const imgUrl = (document.getElementById('adm-new-img-url')?.value || '').trim();

  if (!name || !category || !unit || !Number.isFinite(originalPrice) || originalPrice < 1 || !Number.isFinite(stock) || stock < 0) {
    return showToast('Enter valid product name, category, unit, price, and stock', 'warn');
  }
  if (!Number.isFinite(discount) || discount < 0 || discount > 95) {
    return showToast('Discount must be between 0 and 95', 'warn');
  }

  const customImg = imgData || imgUrl;
  const apiRes = await adminApiRequest('/admin/products', 'POST', {
    name,
    category,
    unit,
    originalPrice: Math.round(originalPrice),
    discount: Math.round(discount),
    stock: Math.round(stock),
    bestSeller,
    todayOffer,
    description,
    image: customImg
  });
  if (!apiRes.ok) return;

  ['adm-new-name', 'adm-new-unit', 'adm-new-price', 'adm-new-stock', 'adm-new-desc', 'adm-new-img-url', 'adm-new-img-data', 'adm-new-img-file'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const discEl = document.getElementById('adm-new-discount');
  if (discEl) discEl.value = '0';
  const fileLabel = document.getElementById('adm-new-file-label');
  if (fileLabel) fileLabel.textContent = '📁 Upload Photo';

  await syncWithBackend(true);
  showToast(`${name} added!`);
}

async function deleteAdminProduct(productId) {
  if (!isAdminAuthenticated()) return showToast('Admin login required!', 'warn');
  if (pendingDeleteProductId !== productId) {
    pendingDeleteProductId = productId;
    return renderAdminView();
  }

  const apiRes = await adminApiRequest(`/admin/products/${encodeURIComponent(productId)}`, 'DELETE');
  if (!apiRes.ok) return;

  products = products.filter(p => p.id !== productId);
  cart = cart.filter(c => c.productId !== productId);
  wishlist = wishlist.filter(id => id !== productId);
  pendingDeleteProductId = null;
  saveState(STORAGE_KEYS.CART, cart);
  saveState(STORAGE_KEYS.WISHLIST, wishlist);
  await syncWithBackend(true);
  showToast('Product deleted');
}

// ===================== CATEGORIES CRUD =====================
async function adminAddCategory(e) {
  e.preventDefault();
  if (!isAdminAuthenticated()) return showToast('Admin login required!', 'warn');
  const name = document.getElementById('adm-cat-name').value.trim();
  const image = document.getElementById('adm-cat-img').value.trim();
  const bg = document.getElementById('adm-cat-bg').value.trim();
  const sortOrder = Number(document.getElementById('adm-cat-order').value || 0);
  if (!name) return showToast('Category name is required', 'warn');

  const apiRes = await adminApiRequest('/admin/categories', 'POST', { name, image, bg, sortOrder });
  if (!apiRes.ok) return;

  ['adm-cat-name', 'adm-cat-img', 'adm-cat-bg'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  await syncWithBackend(true);
  showToast(`Category "${name}" added`);
}

async function adminUpdateCategory(id, updates) {
  if (!isAdminAuthenticated()) return showToast('Admin login required!', 'warn');
  const apiRes = await adminApiRequest(`/admin/categories/${encodeURIComponent(id)}`, 'PATCH', updates);
  if (!apiRes.ok) return;
  await syncWithBackend(true);
  showToast('Category updated');
}

async function deleteAdminCategory(id) {
  if (!isAdminAuthenticated()) return showToast('Admin login required!', 'warn');
  if (pendingDeleteCategoryId !== id) {
    pendingDeleteCategoryId = id;
    return renderAdminView();
  }
  const apiRes = await adminApiRequest(`/admin/categories/${encodeURIComponent(id)}`, 'DELETE');
  if (!apiRes.ok) return;
  pendingDeleteCategoryId = null;
  await syncWithBackend(true);
  showToast('Category deleted');
}

// ===================== SLOTS CRUD =====================
async function adminAddSlot(e) {
  e.preventDefault();
  if (!isAdminAuthenticated()) return showToast('Admin login required!', 'warn');
  const key = document.getElementById('adm-slot-key').value.trim().toLowerCase();
  const label = document.getElementById('adm-slot-label').value.trim();
  const time = document.getElementById('adm-slot-time').value.trim();
  const cutoffHour = Number(document.getElementById('adm-slot-cutoff').value);
  const capacity = Number(document.getElementById('adm-slot-cap').value);

  const apiRes = await adminApiRequest('/admin/slots', 'POST', { key, label, time, cutoffHour, capacity });
  if (!apiRes.ok) return;
  ['adm-slot-key', 'adm-slot-label', 'adm-slot-time', 'adm-slot-cutoff', 'adm-slot-cap'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  await syncWithBackend(true);
  showToast(`Slot "${label}" added`);
}

async function updateSlotConfig(slotKey, field, val) {
  if (!isAdminAuthenticated()) return showToast('Admin login required!', 'warn');
  if (!slotsConfig[slotKey]) return showToast('Slot settings are unavailable. Please refresh and try again.', 'warn');

  let sanitized = val;
  if (field === 'capacity') {
    if (!Number.isFinite(val) || val < 1) return showToast('Capacity must be at least 1', 'warn');
    sanitized = Math.round(val);
  } else if (field === 'cutoffHour') {
    if (!Number.isInteger(val) || val < 0 || val > 23) return showToast('Cutoff hour must be 0–23', 'warn');
  } else if (typeof val === 'string') {
    sanitized = val.trim();
    if (!sanitized) return showToast(`Please enter a valid ${field}`, 'warn');
  }

  const apiRes = await adminApiRequest(`/admin/slots/${encodeURIComponent(slotKey)}`, 'PATCH', { [field]: sanitized });
  if (!apiRes.ok) return;

  await syncWithBackend(true);
  showToast('Slot updated');
}

async function deleteAdminSlot(slotKey) {
  if (!isAdminAuthenticated()) return showToast('Admin login required!', 'warn');
  if (pendingDeleteSlotKey !== slotKey) {
    pendingDeleteSlotKey = slotKey;
    return renderAdminView();
  }
  const apiRes = await adminApiRequest(`/admin/slots/${encodeURIComponent(slotKey)}`, 'DELETE');
  if (!apiRes.ok) return;
  pendingDeleteSlotKey = null;
  await syncWithBackend(true);
  showToast('Slot deleted');
}

// ===================== LOCATIONS CRUD =====================
async function adminAddLocation(e) {
  e.preventDefault();
  if (!isAdminAuthenticated()) return showToast('Admin login required!', 'warn');
  const name = document.getElementById('adm-loc-name').value.trim();
  const pin = document.getElementById('adm-loc-pin').value.trim();
  const city = document.getElementById('adm-loc-city').value.trim() || 'Ranchi';
  const note = document.getElementById('adm-loc-note').value.trim();

  const apiRes = await adminApiRequest('/admin/locations', 'POST', { name, pin, city, note });
  if (!apiRes.ok) return;
  ['adm-loc-name', 'adm-loc-pin', 'adm-loc-note'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  await syncWithBackend(true);
  showToast(`Location "${name}" added`);
}

async function adminUpdateLocation(id, updates) {
  if (!isAdminAuthenticated()) return showToast('Admin login required!', 'warn');
  const apiRes = await adminApiRequest(`/admin/locations/${encodeURIComponent(id)}`, 'PATCH', updates);
  if (!apiRes.ok) return;
  await syncWithBackend(true);
  showToast('Location updated');
}

async function deleteAdminLocation(id) {
  if (!isAdminAuthenticated()) return showToast('Admin login required!', 'warn');
  if (pendingDeleteLocationId !== id) {
    pendingDeleteLocationId = id;
    return renderAdminView();
  }
  const apiRes = await adminApiRequest(`/admin/locations/${encodeURIComponent(id)}`, 'DELETE');
  if (!apiRes.ok) return;
  pendingDeleteLocationId = null;
  await syncWithBackend(true);
  showToast('Location deleted');
}

// ===================== STORE SETTINGS & TESTIMONIALS CRUD =====================
async function adminSaveStoreSettings(e) {
  e.preventDefault();
  if (!isAdminAuthenticated()) return showToast('Admin login required!', 'warn');
  const payload = {
    brandName: document.getElementById('adm-set-brand').value.trim(),
    subBrand: document.getElementById('adm-set-subbrand').value.trim(),
    city: document.getElementById('adm-set-city').value.trim(),
    phoneDisplay: document.getElementById('adm-set-phone').value.trim(),
    whatsappDigits: document.getElementById('adm-set-wa').value.trim(),
    supportEmail: document.getElementById('adm-set-email').value.trim(),
    minOrderAmount: Number(document.getElementById('adm-set-min').value),
    freeDeliveryThreshold: Number(document.getElementById('adm-set-free').value),
    deliveryFee: Number(document.getElementById('adm-set-fee').value),
    heroBadge: document.getElementById('adm-set-hbadge').value.trim(),
    heroTitle: document.getElementById('adm-set-htitle').value.trim(),
    heroImage: document.getElementById('adm-set-himg').value.trim(),
    heroSubtitle: document.getElementById('adm-set-hsub').value.trim(),
    promoBadge: document.getElementById('adm-set-pbadge').value.trim(),
    promoTitle: document.getElementById('adm-set-ptitle').value.trim(),
    promoCategory: document.getElementById('adm-set-pcat').value.trim(),
    promoSubtitle: document.getElementById('adm-set-psub').value.trim()
  };
  const apiRes = await adminApiRequest('/admin/settings', 'PUT', payload);
  if (!apiRes.ok) return;
  await syncWithBackend(false);
  showToast('Store settings saved');
}

async function adminAddTestimonial(e) {
  e.preventDefault();
  if (!isAdminAuthenticated()) return showToast('Admin login required!', 'warn');
  const name = document.getElementById('adm-test-name').value.trim();
  const area = document.getElementById('adm-test-area').value.trim();
  const rating = Number(document.getElementById('adm-test-rating').value || 5);
  const quote = document.getElementById('adm-test-quote').value.trim();

  const apiRes = await adminApiRequest('/admin/testimonials', 'POST', { name, area, rating, quote });
  if (!apiRes.ok) return;
  ['adm-test-name', 'adm-test-area', 'adm-test-quote'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  await syncWithBackend(false);
  showToast('Review added');
}

async function adminUpdateTestimonial(id, updates) {
  if (!isAdminAuthenticated()) return showToast('Admin login required!', 'warn');
  const apiRes = await adminApiRequest(`/admin/testimonials/${encodeURIComponent(id)}`, 'PATCH', updates);
  if (!apiRes.ok) return;
  await syncWithBackend(false);
  showToast('Review updated');
}

async function deleteAdminTestimonial(id) {
  if (!isAdminAuthenticated()) return showToast('Admin login required!', 'warn');
  if (pendingDeleteTestimonialId !== id) {
    pendingDeleteTestimonialId = id;
    return renderAdminView();
  }
  const apiRes = await adminApiRequest(`/admin/testimonials/${encodeURIComponent(id)}`, 'DELETE');
  if (!apiRes.ok) return;
  pendingDeleteTestimonialId = null;
  await syncWithBackend(false);
  showToast('Review deleted');
}
