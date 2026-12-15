let products = [];
let categories = [];
let locations = [];
let testimonials = [];
let storeSettings = null;
let cart = [];
let wishlist = [];
let orders = [];
let slotsConfig = {};
let slotBookings = {};
let userProfile = { name: '', mobile: '', address: '', location: '' };
let selectedSlotKey = null;
let currentView = 'home';
let currentAdminTab = 'dashboard';
let globalSearchQuery = '';
let pendingDeleteProductId = null;
let pendingDeleteOrderId = null;
let pendingDeleteCategoryId = null;
let pendingDeleteLocationId = null;
let pendingDeleteSlotKey = null;
let pendingDeleteTestimonialId = null;
let hasLoadedCatalog = false;
let catalogLoadError = false;
let catalogRetryTimer = null;
let lifecycleListenersBound = false;

function isProductActive(p) {
  return Boolean(p && p.active !== false && p.active !== 0);
}

function getDeliveryPricing() {
  const minOrderAmount = Number(storeSettings?.minOrderAmount);
  const freeDeliveryThreshold = Number(storeSettings?.freeDeliveryThreshold);
  const deliveryFee = Number(storeSettings?.deliveryFee);
  return {
    ready: Boolean(storeSettings),
    minOrderAmount: Number.isFinite(minOrderAmount) ? minOrderAmount : 0,
    freeDeliveryThreshold: Number.isFinite(freeDeliveryThreshold) ? freeDeliveryThreshold : 0,
    deliveryFee: Number.isFinite(deliveryFee) ? deliveryFee : 0
  };
}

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

function getTomorrowISTDateString() {
  const [y, m, d] = getTodayISTDateString().split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

function getCurrentISTHour() {
  const now = new Date();
  const istTime = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  return istTime.getHours();
}

let syncInProgress = false;

function clearCatalogRetry() {
  if (catalogRetryTimer) {
    clearTimeout(catalogRetryTimer);
    catalogRetryTimer = null;
  }
}

function scheduleCatalogRetry() {
  if (!BACKEND_CONFIG.USE_REMOTE_BACKEND || hasLoadedCatalog || catalogRetryTimer) return;
  catalogRetryTimer = setTimeout(() => {
    catalogRetryTimer = null;
    if (!hasLoadedCatalog) {
      syncWithBackend(true);
    }
  }, 3000);
}

function applyBootstrapPayload(data) {
  products = Array.isArray(data.products) ? data.products : [];
  categories = Array.isArray(data.categories) ? data.categories : [];
  locations = Array.isArray(data.locations) ? data.locations : [];
  testimonials = Array.isArray(data.testimonials) ? data.testimonials : [];
  storeSettings = data.settings && typeof data.settings === 'object' ? data.settings : null;
  slotsConfig = data.slots && Object.keys(data.slots).length ? data.slots : {};
  slotBookings = data.slotBookings && typeof data.slotBookings === 'object' ? data.slotBookings : {};

  if (!userProfile.location) {
    const firstLoc = locations.find(loc => loc && loc.active !== false && loc.active !== 0);
    if (firstLoc) {
      userProfile.location = `${firstLoc.name}, ${firstLoc.city || 'Ranchi'} - ${firstLoc.pin}`;
    }
  }
}

function reconcileCartAndWishlistWithProducts() {
  if (!hasLoadedCatalog) return;
  const prodMap = new Map(products.map(p => [p.id, p]));
  let cartChanged = false;
  let wishChanged = false;

  const nextCart = [];
  for (const item of cart) {
    if (!item || !(item.qty > 0)) {
      cartChanged = true;
      continue;
    }
    const p = prodMap.get(item.productId);
    if (!isProductActive(p) || p.stock <= 0) {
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

  const nextWish = wishlist.filter(id => isProductActive(prodMap.get(id)));
  if (nextWish.length !== wishlist.length) wishChanged = true;
  wishlist = nextWish;

  if (cartChanged) saveState(STORAGE_KEYS.CART, cart);
  if (wishChanged) saveState(STORAGE_KEYS.WISHLIST, wishlist);
}

function syncOpenCheckoutModal() {
  const coModal = document.getElementById('checkout-modal');
  if (coModal && !coModal.classList.contains('hidden')) {
    if (typeof validateCheckoutDeliveryZone === 'function') validateCheckoutDeliveryZone();
    if (typeof renderCheckoutSlotCards === 'function') renderCheckoutSlotCards();
    if (typeof renderCheckoutSummary === 'function') renderCheckoutSummary();
  }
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
    applyBootstrapPayload(data);
    hasLoadedCatalog = true;
    catalogLoadError = false;
    clearCatalogRetry();
    if (typeof isAdminAuthenticated === 'function' && isAdminAuthenticated() && typeof loadAdminOrders === 'function') {
      await loadAdminOrders(true);
    }
    reconcileCartAndWishlistWithProducts();
    refreshAllUI({ skipAdminIfDraft: silent });
    syncOpenCheckoutModal();
    return true;
  } catch (err) {
    catalogLoadError = true;
    if (!hasLoadedCatalog) {
      refreshAllUI();
      scheduleCatalogRetry();
    }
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
  cart = loadJSON(STORAGE_KEYS.CART, []);
  if (!Array.isArray(cart)) cart = [];
  wishlist = loadJSON(STORAGE_KEYS.WISHLIST, []);
  if (!Array.isArray(wishlist)) wishlist = [];
  userProfile = loadJSON(STORAGE_KEYS.USER, { name: '', mobile: '', address: '', location: '' });

  try {
    const res = await fetch(`${BACKEND_CONFIG.API_BASE_URL}/bootstrap?_t=${Date.now()}`, {
      cache: 'no-store'
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Bootstrap failed');
    }
    applyBootstrapPayload(data);
    hasLoadedCatalog = true;
    catalogLoadError = false;
    clearCatalogRetry();
  } catch (err) {
    console.warn('Backend offline; live store data could not be loaded:', err);
    catalogLoadError = true;
    if (!hasLoadedCatalog) {
      products = [];
      categories = [];
      locations = [];
      testimonials = [];
      storeSettings = null;
      slotsConfig = {};
      orders = [];
      scheduleCatalogRetry();
    }
  }

  reconcileCartAndWishlistWithProducts();

  const coDate = document.getElementById('co-date');
  if (coDate) {
    const todayStr = getTodayISTDateString();
    coDate.min = todayStr;
    coDate.value = todayStr;
  }

  refreshAllUI();

  if (BACKEND_CONFIG.USE_REMOTE_BACKEND && !lifecycleListenersBound) {
    lifecycleListenersBound = true;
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

function hasActiveAdminDraft() {
  if (currentView !== 'admin') return false;
  if (
    pendingDeleteProductId !== null ||
    pendingDeleteOrderId !== null ||
    pendingDeleteCategoryId !== null ||
    pendingDeleteLocationId !== null ||
    pendingDeleteSlotKey !== null ||
    pendingDeleteTestimonialId !== null
  ) {
    return true;
  }
  if (currentAdminTab === 'settings') return true;
  if (document.querySelector('#view-admin .inline-url-box')) return true;

  const draftIds = [
    'adm-new-name', 'adm-new-unit', 'adm-new-price', 'adm-new-stock',
    'adm-new-img-url', 'adm-new-img-data', 'adm-new-desc',
    'adm-cat-name', 'adm-cat-img',
    'adm-loc-name', 'adm-loc-pin', 'adm-loc-note',
    'adm-slot-key', 'adm-slot-label', 'adm-slot-time',
    'adm-test-name', 'adm-test-area', 'adm-test-quote'
  ];
  return draftIds.some(id => {
    const el = document.getElementById(id);
    return Boolean(el && String(el.value || '').trim().length > 0);
  });
}

function refreshAllUI(options = {}) {
  if (typeof renderStorefrontChrome === 'function') renderStorefrontChrome();
  renderCategories();
  renderHomeSections();
  if (typeof renderTestimonials === 'function') renderTestimonials();
  renderShopView();
  renderCartDrawer();
  renderWishlistDrawer();
  updateBadges();
  if (currentView === 'orders') renderOrdersView();
  if (currentView === 'admin' && !(options?.skipAdminIfDraft && hasActiveAdminDraft())) {
    renderAdminView();
  }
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
