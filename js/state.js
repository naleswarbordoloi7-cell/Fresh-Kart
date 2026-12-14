let products = [];
let cart = [];
let wishlist = [];
let orders = [];
let slotsConfig = {};
let slotBookings = {};
let userProfile = { name: '', mobile: '', address: '', location: 'Argora, Ranchi - 834001' };
let selectedSlotKey = 'morning';
let currentView = 'home';
let currentAdminTab = 'dashboard';
let globalSearchQuery = '';
let pendingDeleteProductId = null;

function escapeHTML(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}

function saveState(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (e) {
    console.warn('Storage save skipped:', e);
  }
}

function getFinalPrice(p) {
  const disc = Number(p.discount || 0);
  return Math.max(1, Math.round(Number(p.originalPrice) * (1 - disc / 100)));
}

function getTodayISTDateString() {
  const now = new Date();
  const istTime = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const yyyy = istTime.getFullYear();
  const mm = String(istTime.getMonth() + 1).padStart(2, '0');
  const dd = String(istTime.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getCurrentISTHour() {
  const now = new Date();
  const istTime = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  return istTime.getHours();
}

let syncInProgress = false;

function reconcileCartAndWishlistWithProducts() {
  const prodMap = new Map(products.map(p => [p.id, p]));
  let cartChanged = false;
  let wishChanged = false;

  const nextCart = [];
  for (const item of cart) {
    if (!item || item.qty <= 0) {
      cartChanged = true;
      continue;
    }
    const p = prodMap.get(item.productId);
    if (!p || p.active === false || p.stock <= 0) {
      cartChanged = true;
      continue;
    }
    if (item.qty > p.stock) {
      nextCart.push({ productId: item.productId, qty: p.stock });
      cartChanged = true;
    } else {
      nextCart.push(item);
    }
  }
  cart = nextCart;

  const nextWish = wishlist.filter(id => {
    const p = prodMap.get(id);
    return Boolean(p && p.active !== false);
  });
  if (nextWish.length !== wishlist.length) wishChanged = true;
  wishlist = nextWish;

  if (cartChanged) saveState(STORAGE_KEYS.CART, cart);
  if (wishChanged) saveState(STORAGE_KEYS.WISHLIST, wishlist);
}

async function syncWithBackend(silent = true) {
  if (!BACKEND_CONFIG.USE_REMOTE_BACKEND || syncInProgress) return false;
  syncInProgress = true;
  try {
    const res = await fetch(`${BACKEND_CONFIG.API_BASE_URL}/bootstrap?_t=${Date.now()}`, {
      cache: 'no-store'
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Bootstrap sync failed');
    }
    products = Array.isArray(data.products) ? data.products : [];
    slotsConfig = data.slots && Object.keys(data.slots).length ? data.slots : { ...DEFAULT_SLOTS };
    slotBookings = data.slotBookings && typeof data.slotBookings === 'object' ? data.slotBookings : {};
    if (typeof isAdminAuthenticated === 'function' && isAdminAuthenticated() && typeof loadAdminOrders === 'function') {
      await loadAdminOrders(true);
    }
    reconcileCartAndWishlistWithProducts();
    refreshAllUI();
    return true;
  } catch (err) {
    if (!silent) console.warn('Sync failed:', err);
    return false;
  } finally {
    syncInProgress = false;
  }
}

function isUserEditingForm() {
  const active = document.activeElement;
  if (!active) return false;
  const tag = active.tagName;
  if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') return false;
  return Boolean(active.closest('#view-admin') || active.closest('#checkout-modal'));
}

async function loadState() {
  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) {
    try {
      const res = await fetch(`${BACKEND_CONFIG.API_BASE_URL}/bootstrap?_t=${Date.now()}`, {
        cache: 'no-store'
      });
      const data = await res.json();
      if (data.success) {
        products = Array.isArray(data.products) ? data.products : [];
        slotsConfig = data.slots && Object.keys(data.slots).length ? data.slots : { ...DEFAULT_SLOTS };
        slotBookings = data.slotBookings && typeof data.slotBookings === 'object' ? data.slotBookings : {};
      } else {
        throw new Error(data.message || 'Bootstrap failed');
      }
    } catch (err) {
      console.warn('Backend offline, using local fallback:', err);
      products = loadJSON(STORAGE_KEYS.PRODUCTS, DEFAULT_PRODUCTS);
      if (!Array.isArray(products) || products.length === 0) {
        products = [...DEFAULT_PRODUCTS];
      }
      slotsConfig = loadJSON(STORAGE_KEYS.SLOTS, DEFAULT_SLOTS);
      orders = loadJSON(STORAGE_KEYS.ORDERS, []);
    }
  } else {
    products = loadJSON(STORAGE_KEYS.PRODUCTS, DEFAULT_PRODUCTS);
    if (!Array.isArray(products) || products.length === 0) {
      products = [...DEFAULT_PRODUCTS];
    }
    slotsConfig = loadJSON(STORAGE_KEYS.SLOTS, DEFAULT_SLOTS);
    orders = loadJSON(STORAGE_KEYS.ORDERS, []);
  }

  cart = loadJSON(STORAGE_KEYS.CART, []);
  wishlist = loadJSON(STORAGE_KEYS.WISHLIST, []);
  reconcileCartAndWishlistWithProducts();
  userProfile = loadJSON(STORAGE_KEYS.USER, { name: '', mobile: '', address: '', location: 'Argora, Ranchi - 834001' });

  const locSelect = document.getElementById('header-location-select');
  if (locSelect && userProfile.location) {
    if ([...locSelect.options].some(o => o.value === userProfile.location)) {
      locSelect.value = userProfile.location;
    } else {
      const check = checkLocationServiceability(userProfile.location);
      if (check.matched) {
        const canonical = `${check.matched.name}, Ranchi - ${check.matched.pin}`;
        if ([...locSelect.options].some(o => o.value === canonical)) {
          locSelect.value = canonical;
          userProfile.location = canonical;
        }
      }
    }
  }
  const coArea = document.getElementById('co-area');
  if (coArea && userProfile.location && !userProfile.location.includes('Outside')) coArea.value = userProfile.location;
  const coDate = document.getElementById('co-date');
  if (coDate) {
    const todayStr = getTodayISTDateString();
    coDate.min = todayStr;
    coDate.value = todayStr;
  }

  refreshAllUI();

  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !isUserEditingForm()) {
        syncWithBackend(true);
      }
    });
    window.addEventListener('focus', () => {
      if (!isUserEditingForm()) {
        syncWithBackend(true);
      }
    });
    setInterval(() => {
      if (!document.hidden && !isUserEditingForm()) {
        syncWithBackend(true);
      }
    }, 15000);
  }
}

function refreshAllUI() {
  renderCategories();
  renderHomeSections();
  renderShopView();
  renderCartDrawer();
  renderWishlistDrawer();
  updateBadges();
  if (currentView === 'orders') renderOrdersView();
  if (currentView === 'admin') renderAdminView();
  if (window.lucide) lucide.createIcons();
  initSmooth3DTilt();
}

function updateBadges() {
  const totalItems = cart.reduce((sum, item) => sum + item.qty, 0);
  const cartBadge = document.getElementById('cart-badge');
  const mobileCart = document.getElementById('mobile-cart-count');
  const wishBadge = document.getElementById('wishlist-badge');
  const userLabel = document.getElementById('header-user-label');

  if (cartBadge) cartBadge.textContent = totalItems;
  if (mobileCart) mobileCart.textContent = totalItems;
  if (wishBadge) wishBadge.textContent = wishlist.length;
  if (userLabel) userLabel.textContent = userProfile.name ? userProfile.name.split(' ')[0] : 'Account';
}

function updateLocation(loc) {
  userProfile.location = loc;
  saveState(STORAGE_KEYS.USER, userProfile);
  const coArea = document.getElementById('co-area');
  if (coArea) {
    coArea.value = loc.includes('Outside') ? '' : loc;
  }
  const check = checkLocationServiceability(loc);
  if (!check.available) {
    showToast('Delivery Unavailable at this location. You can still browse all products.', 'warn');
  } else if (check.matched && check.matched.note) {
    showToast(`${check.matched.name} (${check.matched.pin}): ${check.matched.note}`);
  } else {
    showToast(`Delivery available in ${loc}`);
  }
  refreshAllUI();

  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !isUserEditingForm()) {
        syncWithBackend(true);
      }
    });
    window.addEventListener('focus', () => {
      if (!isUserEditingForm()) {
        syncWithBackend(true);
      }
    });
    setInterval(() => {
      if (!document.hidden && !isUserEditingForm()) {
        syncWithBackend(true);
      }
    }, 15000);
  }
}

function switchView(viewName) {
  currentView = viewName;
  ['home', 'shop', 'orders', 'admin'].forEach(v => {
    const el = document.getElementById(`view-${v}`);
    if (el) el.classList.toggle('hidden', v !== viewName);
  });

  document.querySelectorAll('.nav-pill').forEach(btn => {
    const active = btn.dataset.nav === viewName;
    btn.className = active
      ? 'nav-pill px-3 py-1.5 rounded-xl bg-[#146B32] text-white whitespace-nowrap transition'
      : 'nav-pill px-3 py-1.5 rounded-xl text-slate-700 hover:bg-emerald-50 hover:text-[#146B32] whitespace-nowrap transition';
  });

  document.querySelectorAll('.mobile-nav-btn').forEach(btn => {
    const active = btn.dataset.mnav === viewName;
    btn.classList.toggle('text-[#146B32]', active);
    btn.classList.toggle('font-bold', active);
    btn.classList.toggle('text-slate-600', !active);
  });

  if (viewName === 'shop') renderShopView();
  if (viewName === 'orders') renderOrdersView();
  if (viewName === 'admin') renderAdminView();
  if (BACKEND_CONFIG.USE_REMOTE_BACKEND) syncWithBackend(true);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (window.lucide) lucide.createIcons();
}

function openShopCategory(categoryName) {
  const filterEl = document.getElementById('shop-category-filter');
  if (filterEl) filterEl.value = categoryName;
  switchView('shop');
}

function handleGlobalSearch(query) {
  globalSearchQuery = query.trim().toLowerCase();
  if (globalSearchQuery.length > 0 && currentView !== 'shop') {
    switchView('shop');
  } else {
    renderShopView();
  }
}
