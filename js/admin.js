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

function isAdminAuthenticated() {
  try {
    const session = JSON.parse(sessionStorage.getItem(STORAGE_KEYS.ADMIN_AUTH) || 'null');
    return Boolean(session && session.email && session.email.toLowerCase() === ADMIN_OWNER_AUTH.allowedEmail);
  } catch (e) {
    return false;
  }
}

function getAdminHeaders() {
  let pin = ADMIN_OWNER_AUTH.ownerPin;
  try {
    const session = JSON.parse(sessionStorage.getItem(STORAGE_KEYS.ADMIN_AUTH) || 'null');
    if (session && session.pin) pin = session.pin;
  } catch (e) {}
  return {
    'Content-Type': 'application/json',
    'x-admin-email': ADMIN_OWNER_AUTH.allowedEmail,
    'x-admin-pin': pin
  };
}

async function handleAdminOwnerLogin(e) {
  e.preventDefault();
  const emailInput = (document.getElementById('admin-login-email')?.value || '').trim().toLowerCase();
  const passInput = (document.getElementById('admin-login-pass')?.value || '').trim();
  const errBox = document.getElementById('admin-login-error');

  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) {
    try {
      const res = await fetch(`${BACKEND_CONFIG.API_BASE_URL}/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailInput, pin: passInput })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        errBox.textContent = data.message || 'Owner verification failed.';
        errBox.classList.remove('hidden');
        return;
      }
    } catch (err) {
      if (emailInput !== ADMIN_OWNER_AUTH.allowedEmail) {
        errBox.textContent = 'Access Denied: Only Freshkartranchi@gmail.com (Owner Gmail) can access Admin Panel.';
        errBox.classList.remove('hidden');
        return;
      }
      if (passInput !== ADMIN_OWNER_AUTH.ownerPin) {
        errBox.textContent = 'Invalid Owner PIN. Please enter the correct Owner PIN.';
        errBox.classList.remove('hidden');
        return;
      }
    }
  } else {
    if (emailInput !== ADMIN_OWNER_AUTH.allowedEmail) {
      errBox.textContent = 'Access Denied: Only Freshkartranchi@gmail.com (Owner Gmail) can access Admin Panel.';
      errBox.classList.remove('hidden');
      return;
    }
    if (passInput !== ADMIN_OWNER_AUTH.ownerPin) {
      errBox.textContent = 'Invalid Owner PIN. Please enter the correct Owner PIN.';
      errBox.classList.remove('hidden');
      return;
    }
  }

  errBox.classList.add('hidden');
  sessionStorage.setItem(STORAGE_KEYS.ADMIN_AUTH, JSON.stringify({ email: emailInput, pin: passInput, loggedInAt: Date.now() }));
  showToast('Welcome Owner! Admin Panel unlocked.');
  renderAdminView();
}

function logoutAdminOwner() {
  sessionStorage.removeItem(STORAGE_KEYS.ADMIN_AUTH);
  showToast('Admin logged out');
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
        <form onsubmit="adminAddProduct(event)" class="glass-panel rounded-3xl p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
          <input id="adm-new-name" required placeholder="Product Name" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          <select id="adm-new-cat" class="px-3 py-2 rounded-xl border border-slate-200 text-sm">
            <option>Fruits</option><option>Vegetables</option><option>Seasonal Fruits</option><option>Organic Products</option><option>Combo Packs</option>
          </select>
          <input id="adm-new-unit" required placeholder="Unit (1 kg)" class="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          <div class="flex gap-2">
            <input id="adm-new-price" type="number" min="1" required placeholder="Price" class="w-1/2 px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            <input id="adm-new-stock" type="number" min="0" required placeholder="Stock" class="w-1/2 px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <button type="submit" class="btn-3d-green py-2.5 px-4 rounded-xl font-bold text-xs">+ Add Product</button>
        </form>
        <div class="glass-panel rounded-3xl p-5 overflow-x-auto">
          <table class="w-full text-left text-xs sm:text-sm tabular-nums">
            <thead><tr class="border-b border-slate-200 text-slate-500 font-display uppercase text-xs"><th class="py-2 pr-3">Name</th><th class="py-2 pr-3">Price</th><th class="py-2 pr-3">Discount %</th><th class="py-2 pr-3">Stock</th><th class="py-2">Action</th></tr></thead>
            <tbody class="divide-y divide-slate-100">
              ${products.map(p => `
                <tr>
                  <td class="py-2.5 pr-3 font-bold">${escapeHTML(p.name)}</td>
                  <td class="py-2.5 pr-3"><input type="number" min="1" value="${p.originalPrice}" onchange="updateProductField('${p.id}', 'originalPrice', Number(this.value))" class="w-20 px-2 py-1 rounded-lg border border-slate-200" /></td>
                  <td class="py-2.5 pr-3"><input type="number" min="0" max="95" value="${p.discount}" onchange="updateProductField('${p.id}', 'discount', Number(this.value))" class="w-16 px-2 py-1 rounded-lg border border-slate-200" /></td>
                  <td class="py-2.5 pr-3"><input type="number" min="0" value="${p.stock}" onchange="updateProductField('${p.id}', 'stock', Number(this.value))" class="w-16 px-2 py-1 rounded-lg border border-slate-200" /></td>
                  <td class="py-2.5"><button onclick="deleteAdminProduct('${p.id}')" class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold">${pendingDeleteProductId === p.id ? 'Confirm?' : 'Delete'}</button></td>
                </tr>
              `).join('')}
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
                <input type="checkbox" ${s.enabled ? 'checked' : ''} onchange="updateSlotConfig('${key}', 'enabled', this.checked)" class="w-4 h-4 accent-[#146B32]" />
              </div>
              <input type="number" min="1" value="${s.capacity}" onchange="updateSlotConfig('${key}', 'capacity', Number(this.value))" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
          `;
        }).join('')}
      </div>
    `;
  }
  if (window.lucide) lucide.createIcons();
}

async function adminUpdateOrderStatus(orderId, nextStatus) {
  if (!isAdminAuthenticated()) return showToast('Owner Gmail login required!', 'warn');
  const order = orders.find(o => o.id === orderId);
  if (!order) return;

  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) {
    try {
      const res = await fetch(`${BACKEND_CONFIG.API_BASE_URL}/admin/orders/${encodeURIComponent(orderId)}/status`, {
        method: 'PATCH',
        headers: getAdminHeaders(),
        body: JSON.stringify({ status: nextStatus })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return showToast(data.message || 'Failed to update order status', 'warn');
      }
    } catch (err) {
      console.warn('Backend offline, updating order status locally:', err);
    }
  }

  if (nextStatus === 'Cancelled' && order.status !== 'Cancelled') {
    order.items.forEach(it => {
      const p = products.find(prod => prod.id === it.id);
      if (p) p.stock += it.qty;
    });
    saveState(STORAGE_KEYS.PRODUCTS, products);
  }
  order.status = nextStatus;
  saveState(STORAGE_KEYS.ORDERS, orders);
  showToast(`Order ${orderId} updated`);
  refreshAllUI();
}

async function updateProductField(productId, field, value) {
  if (!isAdminAuthenticated()) return showToast('Owner Gmail login required!', 'warn');
  const p = products.find(prod => prod.id === productId);
  if (!p || !Number.isFinite(value)) return showToast('Please enter a valid number', 'warn');

  let sanitized = value;
  if (field === 'originalPrice') sanitized = Math.max(1, Math.round(value));
  else if (field === 'discount') sanitized = Math.min(95, Math.max(0, Math.round(value)));
  else if (field === 'stock') sanitized = Math.max(0, Math.round(value));

  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) {
    try {
      const res = await fetch(`${BACKEND_CONFIG.API_BASE_URL}/admin/products/${encodeURIComponent(productId)}`, {
        method: 'PATCH',
        headers: getAdminHeaders(),
        body: JSON.stringify({ [field]: sanitized })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return showToast(data.message || 'Failed to update product', 'warn');
      }
    } catch (err) {
      console.warn('Backend offline, updating product locally:', err);
    }
  }

  p[field] = sanitized;
  saveState(STORAGE_KEYS.PRODUCTS, products);
  showToast(`Updated ${p.name}`);
  refreshAllUI();
}

async function adminAddProduct(e) {
  e.preventDefault();
  if (!isAdminAuthenticated()) return showToast('Owner Gmail login required!', 'warn');
  const name = document.getElementById('adm-new-name').value.trim();
  const category = document.getElementById('adm-new-cat').value;
  const unit = document.getElementById('adm-new-unit').value.trim();
  const originalPrice = Number(document.getElementById('adm-new-price').value);
  const stock = Number(document.getElementById('adm-new-stock').value);
  if (!name || !unit || !Number.isFinite(originalPrice) || originalPrice < 1 || !Number.isFinite(stock) || stock < 0) {
    return showToast('Enter valid product price and stock', 'warn');
  }

  let newProd = null;
  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) {
    try {
      const res = await fetch(`${BACKEND_CONFIG.API_BASE_URL}/admin/products`, {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({
          name,
          category,
          unit,
          originalPrice: Math.round(originalPrice),
          discount: 15,
          stock: Math.round(stock)
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return showToast(data.message || 'Failed to add product', 'warn');
      }
      newProd = data.product;
    } catch (err) {
      console.warn('Backend offline, adding product locally:', err);
    }
  }

  if (!newProd) {
    newProd = {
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
      description: `Fresh ${name} for Ranchi delivery.`,
      image: 'https://images.unsplash.com/photo-1610832958506-aa56368176cf?auto=format&fit=crop&w=1000&q=92'
    };
  }

  products.unshift(newProd);
  saveState(STORAGE_KEYS.PRODUCTS, products);
  showToast(`${name} added!`);
  refreshAllUI();
}

async function deleteAdminProduct(productId) {
  if (!isAdminAuthenticated()) return showToast('Owner Gmail login required!', 'warn');
  if (pendingDeleteProductId !== productId) {
    pendingDeleteProductId = productId;
    return renderAdminView();
  }

  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) {
    try {
      const res = await fetch(`${BACKEND_CONFIG.API_BASE_URL}/admin/products/${encodeURIComponent(productId)}`, {
        method: 'DELETE',
        headers: getAdminHeaders()
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return showToast(data.message || 'Failed to delete product', 'warn');
      }
    } catch (err) {
      console.warn('Backend offline, deleting product locally:', err);
    }
  }

  products = products.filter(p => p.id !== productId);
  cart = cart.filter(c => c.productId !== productId);
  wishlist = wishlist.filter(id => id !== productId);
  pendingDeleteProductId = null;
  saveState(STORAGE_KEYS.PRODUCTS, products);
  saveState(STORAGE_KEYS.CART, cart);
  saveState(STORAGE_KEYS.WISHLIST, wishlist);
  showToast('Product deleted');
  refreshAllUI();
}

async function updateSlotConfig(slotKey, field, val) {
  if (!isAdminAuthenticated()) return showToast('Owner Gmail login required!', 'warn');
  if (!slotsConfig[slotKey]) slotsConfig[slotKey] = { ...DEFAULT_SLOTS[slotKey] };

  let sanitized = val;
  if (field === 'capacity') {
    if (!Number.isFinite(val) || val < 1) return showToast('Capacity must be at least 1', 'warn');
    sanitized = Math.round(val);
  }

  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) {
    try {
      const res = await fetch(`${BACKEND_CONFIG.API_BASE_URL}/admin/slots/${encodeURIComponent(slotKey)}`, {
        method: 'PATCH',
        headers: getAdminHeaders(),
        body: JSON.stringify({ [field]: sanitized })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return showToast(data.message || 'Failed to update slot', 'warn');
      }
    } catch (err) {
      console.warn('Backend offline, updating slot locally:', err);
    }
  }

  slotsConfig[slotKey][field] = sanitized;
  saveState(STORAGE_KEYS.SLOTS, slotsConfig);
  showToast('Slot updated');
}
