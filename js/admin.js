function switchAdminTab(tabName) {
  currentAdminTab = tabName;
  document.querySelectorAll('.admin-tab-btn').forEach(btn => {
    const active = btn.dataset.admintab === tabName;
    btn.className = active
      ? 'admin-tab-btn px-4 py-2 rounded-xl bg-[#146B32] text-white font-display font-semibold text-xs sm:text-sm'
      : 'admin-tab-btn px-4 py-2 rounded-xl bg-white text-slate-700 border border-slate-200 font-display font-semibold text-xs sm:text-sm';
  });
  renderAdminView();
}

let adminOtpCooldownTimer = null;
let adminOrdersLoaded = false;

async function loadAdminOrders(silent = false) {
  if (!BACKEND_CONFIG.USE_REMOTE_BACKEND || !isAdminAuthenticated()) return;
  const apiRes = await adminApiRequest('/admin/orders', 'GET');
  if (apiRes.ok && apiRes.data && Array.isArray(apiRes.data.orders)) {
    orders = apiRes.data.orders;
    adminOrdersLoaded = true;
    if (!silent && currentView === 'admin') renderAdminView();
  }
}

function isAdminAuthenticated() {
  try {
    const session = JSON.parse(sessionStorage.getItem(STORAGE_KEYS.ADMIN_AUTH) || 'null');
    return Boolean(
      session &&
      session.email &&
      session.email.toLowerCase() === ADMIN_OWNER_AUTH.allowedEmail &&
      session.accessToken
    );
  } catch (e) {
    return false;
  }
}

function getAdminHeaders() {
  let token = '';
  try {
    const session = JSON.parse(sessionStorage.getItem(STORAGE_KEYS.ADMIN_AUTH) || 'null');
    if (session && session.accessToken) token = session.accessToken;
  } catch (e) {}
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };
}

async function adminApiRequest(endpoint, method, body = null) {
  if (!BACKEND_CONFIG.USE_REMOTE_BACKEND) return { ok: true, offline: true, data: null };
  try {
    const options = { method, headers: getAdminHeaders() };
    if (body !== null) options.body = JSON.stringify(body);
    const res = await fetch(`${BACKEND_CONFIG.API_BASE_URL}${endpoint}`, options);
    const data = await res.json();
    if (res.status === 401) {
      logoutAdminOwner('Session expired. Please login with a new Gmail OTP.');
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

function startOtpCooldown(seconds = 60) {
  const resendBtn = document.getElementById('admin-resend-otp-btn');
  if (!resendBtn) return;
  if (adminOtpCooldownTimer) clearInterval(adminOtpCooldownTimer);
  let remaining = seconds;
  resendBtn.disabled = true;
  resendBtn.classList.add('opacity-50', 'cursor-not-allowed');
  resendBtn.textContent = `Resend in ${remaining}s`;
  adminOtpCooldownTimer = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      clearInterval(adminOtpCooldownTimer);
      adminOtpCooldownTimer = null;
      resendBtn.disabled = false;
      resendBtn.classList.remove('opacity-50', 'cursor-not-allowed');
      resendBtn.textContent = 'Resend New OTP';
    } else {
      resendBtn.textContent = `Resend in ${remaining}s`;
    }
  }, 1000);
}

async function sendAdminOtp() {
  const emailInput = (document.getElementById('admin-login-email')?.value || '').trim().toLowerCase();
  const errBox = document.getElementById('admin-login-error');
  const statusBox = document.getElementById('admin-login-status');
  const otpSection = document.getElementById('admin-otp-section');
  const otpInput = document.getElementById('admin-login-otp');
  const sendBtn = document.getElementById('admin-send-otp-btn');

  errBox.classList.add('hidden');
  statusBox.classList.add('hidden');

  if (emailInput !== ADMIN_OWNER_AUTH.allowedEmail) {
    errBox.textContent = 'Access Denied: Only Freshkartranchi@gmail.com (Owner Gmail) can receive Admin OTP.';
    errBox.classList.remove('hidden');
    return;
  }

  if (sendBtn) sendBtn.disabled = true;
  try {
    const res = await fetch(`${BACKEND_CONFIG.API_BASE_URL}/admin/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailInput })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      errBox.textContent = data.message || 'Could not send OTP. Please try again.';
      errBox.classList.remove('hidden');
      return;
    }

    if (otpInput) otpInput.value = '';
    if (otpSection) otpSection.classList.remove('hidden');
    statusBox.textContent = data.message || 'New OTP sent to Freshkartranchi@gmail.com!';
    statusBox.classList.remove('hidden');
    startOtpCooldown(60);
    if (otpInput) otpInput.focus();
  } catch (err) {
    errBox.textContent = 'Server unreachable. Please make sure node server.js is running.';
    errBox.classList.remove('hidden');
  } finally {
    if (sendBtn) sendBtn.disabled = false;
  }
}

async function handleAdminOwnerLogin(e) {
  e.preventDefault();
  const emailInput = (document.getElementById('admin-login-email')?.value || '').trim().toLowerCase();
  const otpInput = (document.getElementById('admin-login-otp')?.value || '').trim();
  const errBox = document.getElementById('admin-login-error');
  const statusBox = document.getElementById('admin-login-status');
  const verifyBtn = document.getElementById('admin-verify-otp-btn');

  errBox.classList.add('hidden');

  if (emailInput !== ADMIN_OWNER_AUTH.allowedEmail) {
    errBox.textContent = 'Access Denied: Only Freshkartranchi@gmail.com (Owner Gmail) can access Admin Panel.';
    errBox.classList.remove('hidden');
    return;
  }
  if (!otpInput || otpInput.length < 6) {
    errBox.textContent = 'Please click "Send New OTP to Gmail" and enter the OTP from your inbox.';
    errBox.classList.remove('hidden');
    return;
  }

  if (verifyBtn) verifyBtn.disabled = true;
  try {
    const res = await fetch(`${BACKEND_CONFIG.API_BASE_URL}/admin/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailInput, otp: otpInput })
    });
    const data = await res.json();
    if (!res.ok || !data.success || !data.accessToken) {
      errBox.textContent = data.message || 'Invalid or expired OTP. Request a new OTP.';
      errBox.classList.remove('hidden');
      return;
    }

    sessionStorage.setItem(
      STORAGE_KEYS.ADMIN_AUTH,
      JSON.stringify({ email: data.email || emailInput, accessToken: data.accessToken, loggedInAt: Date.now() })
    );
    if (statusBox) statusBox.classList.add('hidden');
    const otpEl = document.getElementById('admin-login-otp');
    if (otpEl) otpEl.value = '';
    showToast('Verified via Supabase OTP! Admin Panel unlocked.');
    await loadAdminOrders(true);
    renderAdminView();
  } catch (err) {
    errBox.textContent = 'Server unreachable. Unable to verify OTP.';
    errBox.classList.remove('hidden');
  } finally {
    if (verifyBtn) verifyBtn.disabled = false;
  }
}

function logoutAdminOwner(customMessage = 'Admin logged out') {
  sessionStorage.removeItem(STORAGE_KEYS.ADMIN_AUTH);
  adminOrdersLoaded = false;
  if (!BACKEND_CONFIG.USE_REMOTE_BACKEND) {
    orders = loadJSON(STORAGE_KEYS.ORDERS, []);
  } else {
    orders = [];
  }
  const otpSection = document.getElementById('admin-otp-section');
  const otpInput = document.getElementById('admin-login-otp');
  const statusBox = document.getElementById('admin-login-status');
  const errBox = document.getElementById('admin-login-error');
  if (otpSection) otpSection.classList.add('hidden');
  if (otpInput) otpInput.value = '';
  if (statusBox) statusBox.classList.add('hidden');
  if (errBox) errBox.classList.add('hidden');
  showToast(customMessage, customMessage.includes('expired') ? 'warn' : 'success');
  renderAdminView();
}

function renderAdminView() {
  const gate = document.getElementById('admin-login-gate');
  const authPanel = document.getElementById('admin-authenticated-panel');
  const area = document.getElementById('admin-content-area');
  if (!gate || !authPanel || !area) return;

  if (!isAdminAuthenticated()) {
    gate.classList.remove('hidden');
    authPanel.classList.add('hidden');
    if (window.lucide) lucide.createIcons();
    return;
  }

  gate.classList.add('hidden');
  authPanel.classList.remove('hidden');

  if (BACKEND_CONFIG.USE_REMOTE_BACKEND && !adminOrdersLoaded) {
    loadAdminOrders(false);
  }

  if (currentAdminTab === 'dashboard') {
    const valid = orders.filter(o => o.status !== 'Cancelled');
    const revenue = valid.reduce((s, o) => s + o.grandTotal, 0);
    area.innerHTML = `
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div class="glass-card rounded-3xl p-5"><div class="text-xs text-slate-500">Revenue</div><div class="font-display font-extrabold text-2xl text-[#146B32] mt-1">₹${revenue}</div></div>
        <div class="glass-card rounded-3xl p-5"><div class="text-xs text-slate-500">Orders</div><div class="font-display font-extrabold text-2xl text-[#0B4523] mt-1">${valid.length}</div></div>
        <div class="glass-card rounded-3xl p-5"><div class="text-xs text-slate-500">Products</div><div class="font-display font-extrabold text-2xl text-[#FF641F] mt-1">${products.length}</div></div>
        <div class="glass-card rounded-3xl p-5"><div class="text-xs text-slate-500">Low Stock</div><div class="font-display font-extrabold text-2xl text-rose-600 mt-1">${products.filter(p => p.stock < 15).length}</div></div>
      </div>
    `;
  } else if (currentAdminTab === 'orders') {
    area.innerHTML = `
      <div class="glass-panel rounded-3xl p-5 overflow-x-auto">
        <table class="w-full text-left text-xs sm:text-sm tabular-nums">
          <thead><tr class="border-b border-slate-200 text-slate-500 font-display uppercase text-xs"><th class="py-2 pr-3">ID</th><th class="py-2 pr-3">Customer</th><th class="py-2 pr-3">Slot</th><th class="py-2 pr-3">Total</th><th class="py-2">Status</th></tr></thead>
          <tbody class="divide-y divide-slate-100">
            ${orders.length ? orders.map(o => `
              <tr>
                <td class="py-3 pr-3 font-bold">${escapeHTML(o.id)}</td>
                <td class="py-3 pr-3">${escapeHTML(o.customerName)} (${escapeHTML(o.mobile)})</td>
                <td class="py-3 pr-3">${escapeHTML(o.deliveryDate)} • ${escapeHTML(o.slotLabel)}</td>
                <td class="py-3 pr-3 font-bold">₹${o.grandTotal}</td>
                <td class="py-3">
                  <select onchange="adminUpdateOrderStatus('${o.id}', this.value)" class="px-2 py-1 rounded-xl border border-slate-200 text-xs">
                    ${['Confirmed', 'Packed', 'Out for Delivery', 'Delivered', 'Cancelled'].map(st => `<option value="${st}" ${o.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                  </select>
                </td>
              </tr>
            `).join('') : `<tr><td colspan="5" class="py-6 text-center text-slate-500">No orders yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
  } else if (currentAdminTab === 'products') {
    area.innerHTML = `
      <div class="space-y-4">
        <form onsubmit="adminAddProduct(event)" class="glass-panel rounded-3xl p-5 space-y-3">
          <div class="grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
            <input id="adm-new-name" required placeholder="Product Name" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            <select id="adm-new-cat" class="px-3 py-2 rounded-xl border border-slate-200 text-sm">
              <option>Fruits</option><option>Vegetables</option><option>Seasonal Fruits</option><option>Organic Products</option><option>Combo Packs</option>
            </select>
            <input id="adm-new-unit" required placeholder="Unit (1 kg)" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            <div class="flex gap-2">
              <input id="adm-new-price" type="number" min="1" required placeholder="Price" class="w-1/2 px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              <input id="adm-new-stock" type="number" min="0" required placeholder="Stock" class="w-1/2 px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <input id="adm-new-img-url" type="url" placeholder="Photo URL (optional)" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            <div class="flex gap-2 items-center">
              <label class="flex-1 cursor-pointer px-3 py-2 rounded-xl border border-dashed border-emerald-400 bg-emerald-50/70 hover:bg-emerald-100/70 text-[11px] font-semibold text-[#0B4523] text-center truncate transition">
                <span id="adm-new-file-label">📁 Upload Photo</span>
                <input id="adm-new-img-file" type="file" accept="image/*" onchange="handleAdminNewImageFile(this)" class="hidden" />
              </label>
              <button type="submit" class="btn-3d-green py-2.5 px-4 rounded-xl font-bold text-xs shrink-0">+ Add</button>
            </div>
          </div>
          <input id="adm-new-img-data" type="hidden" value="" />
        </form>
        <div class="glass-panel rounded-3xl p-5 overflow-x-auto">
          <table class="w-full text-left text-xs sm:text-sm tabular-nums">
            <thead>
              <tr class="border-b border-slate-200 text-slate-500 font-display uppercase text-xs">
                <th class="py-2 pr-3">Photo</th>
                <th class="py-2 pr-3">Name</th>
                <th class="py-2 pr-3">Available</th>
                <th class="py-2 pr-3">Price</th>
                <th class="py-2 pr-3">Discount %</th>
                <th class="py-2 pr-3">Stock</th>
                <th class="py-2">Action</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${products.map(p => {
                const isActive = p.active !== false;
                const stockLabel = !isActive
                  ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">Hidden</span>'
                  : p.stock <= 0
                    ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">Out of Stock</span>'
                    : p.stock < 15
                      ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">Low</span>'
                      : '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">In Stock</span>';
                return `
                  <tr class="${isActive ? '' : 'opacity-65 bg-slate-50/70'}">
                    <td class="py-2.5 pr-3">
                      <div class="flex items-center gap-2.5">
                        <img src="${escapeHTML(p.image || '')}" onerror="this.src='https://placehold.co/100x100/FFF8E9/146B32?text=Item'" alt="${escapeHTML(p.name)}" class="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0 bg-white" />
                        <div class="flex flex-col gap-1">
                          <label class="cursor-pointer px-2 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[#146B32] text-[10px] font-bold text-center border border-emerald-200 transition">
                            Change Photo
                            <input type="file" accept="image/*" onchange="handleAdminRowImageUpload('${p.id}', this)" class="hidden" />
                          </label>
                          <button type="button" onclick="promptAdminImageUrl('${p.id}', this)" class="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-semibold transition">Paste URL</button>
                        </div>
                      </div>
                    </td>
                    <td class="py-2.5 pr-3">
                      <div class="font-bold">${escapeHTML(p.name)}</div>
                      <div class="mt-0.5">${stockLabel}</div>
                    </td>
                    <td class="py-2.5 pr-3">
                      <label class="inline-flex items-center gap-1.5 cursor-pointer text-xs font-semibold">
                        <input type="checkbox" ${isActive ? 'checked' : ''} onchange="updateProductField('${p.id}', 'active', this.checked)" class="w-4 h-4 accent-[#146B32]" />
                        <span>${isActive ? 'Yes' : 'No'}</span>
                      </label>
                    </td>
                    <td class="py-2.5 pr-3"><input type="number" min="1" value="${p.originalPrice}" onchange="updateProductField('${p.id}', 'originalPrice', Number(this.value))" class="w-20 px-2 py-1 rounded-lg border border-slate-200" /></td>
                    <td class="py-2.5 pr-3"><input type="number" min="0" max="95" value="${p.discount}" onchange="updateProductField('${p.id}', 'discount', Number(this.value))" class="w-16 px-2 py-1 rounded-lg border border-slate-200" /></td>
                    <td class="py-2.5 pr-3"><input type="number" min="0" value="${p.stock}" onchange="updateProductField('${p.id}', 'stock', Number(this.value))" class="w-16 px-2 py-1 rounded-lg border border-slate-200" /></td>
                    <td class="py-2.5"><button onclick="deleteAdminProduct('${p.id}')" class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold">${pendingDeleteProductId === p.id ? 'Confirm?' : 'Delete'}</button></td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } else if (currentAdminTab === 'slots') {
    area.innerHTML = `
      <div class="grid grid-cols-1 md:grid-cols-2 gap-5 tabular-nums">
        ${['morning', 'evening'].map(key => {
          const s = slotsConfig[key] || DEFAULT_SLOTS[key];
          return `
            <div class="glass-card rounded-3xl p-6 space-y-3">
              <div class="flex items-center justify-between">
                <div><h3 class="font-display font-bold text-base text-[#0B4523]">${s.label}</h3><p class="text-xs text-slate-500">${s.time}</p></div>
                <label class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input type="checkbox" ${s.enabled ? 'checked' : ''} onchange="updateSlotConfig('${key}', 'enabled', this.checked)" class="w-4 h-4 accent-[#146B32]" />
                  <span>Active</span>
                </label>
              </div>
              <div>
                <label class="block text-[11px] font-semibold text-slate-500 mb-1">Max Orders Per Slot:</label>
                <input type="number" min="1" max="500" value="${s.capacity}" onchange="updateSlotConfig('${key}', 'capacity', Number(this.value))" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }
  if (window.lucide) lucide.createIcons();
}

async function adminUpdateOrderStatus(orderId, nextStatus) {
  if (!isAdminAuthenticated()) return showToast('Owner Gmail OTP login required!', 'warn');
  const order = orders.find(o => o.id === orderId);
  if (!order) return;

  const apiRes = await adminApiRequest(`/admin/orders/${encodeURIComponent(orderId)}/status`, 'PATCH', { status: nextStatus });
  if (!apiRes.ok) return;

  if (nextStatus === 'Cancelled' && order.status !== 'Cancelled') {
    order.items.forEach(it => {
      const p = products.find(prod => prod.id === it.id);
      if (p) p.stock += it.qty;
    });
    saveState(STORAGE_KEYS.PRODUCTS, products);
  } else if (order.status === 'Cancelled' && nextStatus !== 'Cancelled') {
    order.items.forEach(it => {
      const p = products.find(prod => prod.id === it.id);
      if (p) p.stock = Math.max(0, p.stock - it.qty);
    });
    saveState(STORAGE_KEYS.PRODUCTS, products);
  }
  order.status = nextStatus;
  saveState(STORAGE_KEYS.ORDERS, orders);
  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) await syncWithBackend(true);
  else refreshAllUI();
  showToast(`Order ${orderId} updated`);
}

async function updateProductField(productId, field, value) {
  if (!isAdminAuthenticated()) return showToast('Owner Gmail OTP login required!', 'warn');
  const p = products.find(prod => prod.id === productId);
  if (!p) return;

  const isBooleanField = field === 'active' || field === 'bestSeller' || field === 'todayOffer';
  const isStringField = field === 'image';
  let sanitized = value;
  if (isBooleanField) {
    sanitized = Boolean(value);
  } else if (isStringField) {
    sanitized = String(value || '').trim();
    if (!sanitized) return showToast('Please enter a valid image URL or upload a photo', 'warn');
  } else {
    if (!Number.isFinite(value)) return showToast('Please enter a valid number', 'warn');
    if (field === 'originalPrice') sanitized = Math.max(1, Math.round(value));
    else if (field === 'discount') sanitized = Math.min(95, Math.max(0, Math.round(value)));
    else if (field === 'stock') sanitized = Math.max(0, Math.round(value));
  }

  const apiRes = await adminApiRequest(`/admin/products/${encodeURIComponent(productId)}`, 'PATCH', { [field]: sanitized });
  if (!apiRes.ok) return;

  p[field] = sanitized;
  saveState(STORAGE_KEYS.PRODUCTS, products);
  reconcileCartAndWishlistWithProducts();
  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) await syncWithBackend(true);
  else refreshAllUI();
  showToast(`Updated ${p.name}`);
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
    <input type="url" id="url-input-${productId}" value="${escapeHTML(currentUrl || '')}" placeholder="https://..." class="w-36 px-2 py-1 rounded-lg border border-slate-300 text-[11px] bg-white focus:outline-none focus:border-[#146B32]" />
    <button type="button" onclick="applyAdminImageUrl('${productId}')" class="px-2 py-1 rounded-lg bg-[#146B32] text-white text-[10px] font-bold">Save</button>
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
  await updateProductField(productId, 'image', url);
}

async function adminAddProduct(e) {
  e.preventDefault();
  if (!isAdminAuthenticated()) return showToast('Owner Gmail OTP login required!', 'warn');
  const name = document.getElementById('adm-new-name').value.trim();
  const category = document.getElementById('adm-new-cat').value;
  const unit = document.getElementById('adm-new-unit').value.trim();
  const originalPrice = Number(document.getElementById('adm-new-price').value);
  const stock = Number(document.getElementById('adm-new-stock').value);
  const imgData = (document.getElementById('adm-new-img-data')?.value || '').trim();
  const imgUrl = (document.getElementById('adm-new-img-url')?.value || '').trim();
  if (!name || !unit || !Number.isFinite(originalPrice) || originalPrice < 1 || !Number.isFinite(stock) || stock < 0) {
    return showToast('Enter valid product price and stock', 'warn');
  }

  const customImg = imgData || imgUrl || 'https://images.unsplash.com/photo-1610832958506-aa56368176cf?auto=format&fit=crop&w=1000&q=92';
  const defaultDesc = `Fresh ${name} from Sah Fruits for Ranchi delivery.`;

  const apiRes = await adminApiRequest('/admin/products', 'POST', {
    name,
    category,
    unit,
    originalPrice: Math.round(originalPrice),
    discount: 15,
    stock: Math.round(stock),
    description: defaultDesc,
    image: customImg
  });
  if (!apiRes.ok) return;

  const newProd = apiRes.data?.product || {
    id: 'p-' + Date.now(),
    name,
    category,
    unit,
    originalPrice: Math.round(originalPrice),
    discount: 15,
    rating: 4.8,
    reviews: 10,
    stock: Math.round(stock),
    active: true,
    bestSeller: true,
    todayOffer: true,
    description: defaultDesc,
    image: customImg
  };

  products.unshift(newProd);
  saveState(STORAGE_KEYS.PRODUCTS, products);
  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) await syncWithBackend(true);
  else refreshAllUI();
  showToast(`${name} added!`);
}

async function deleteAdminProduct(productId) {
  if (!isAdminAuthenticated()) return showToast('Owner Gmail OTP login required!', 'warn');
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
  saveState(STORAGE_KEYS.PRODUCTS, products);
  saveState(STORAGE_KEYS.CART, cart);
  saveState(STORAGE_KEYS.WISHLIST, wishlist);
  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) await syncWithBackend(true);
  else refreshAllUI();
  showToast('Product deleted');
}

async function updateSlotConfig(slotKey, field, val) {
  if (!isAdminAuthenticated()) return showToast('Owner Gmail OTP login required!', 'warn');
  if (!slotsConfig[slotKey]) slotsConfig[slotKey] = { ...DEFAULT_SLOTS[slotKey] };

  let sanitized = val;
  if (field === 'capacity') {
    if (!Number.isFinite(val) || val < 1) return showToast('Capacity must be at least 1', 'warn');
    sanitized = Math.round(val);
  }

  const apiRes = await adminApiRequest(`/admin/slots/${encodeURIComponent(slotKey)}`, 'PATCH', { [field]: sanitized });
  if (!apiRes.ok) return;

  slotsConfig[slotKey][field] = sanitized;
  saveState(STORAGE_KEYS.SLOTS, slotsConfig);
  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) await syncWithBackend(true);
  else refreshAllUI();
  showToast('Slot updated');
}
