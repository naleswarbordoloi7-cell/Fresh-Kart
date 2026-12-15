function checkProductActive(p) {
  return typeof isProductActive === 'function'
    ? isProductActive(p)
    : Boolean(p && p.active !== false && p.active !== 0);
}

function getActiveCategories() {
  return (Array.isArray(categories) ? categories : [])
    .filter(c => c && c.active !== false && c.active !== 0)
    .slice()
    .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));
}

function getActiveLocations() {
  return (Array.isArray(locations) ? locations : [])
    .filter(loc => loc && loc.active !== false && loc.active !== 0);
}

function getActiveTestimonials() {
  return (Array.isArray(testimonials) ? testimonials : [])
    .filter(t => t && t.active !== false && t.active !== 0);
}

function getCatalogLoadState() {
  const loaded = typeof hasLoadedCatalog !== 'undefined' && Boolean(hasLoadedCatalog);
  const hasError = typeof catalogLoadError !== 'undefined' && Boolean(catalogLoadError);
  return { loaded, hasError };
}

function renderCatalogStatusCardHTML(hasError, compact = false) {
  if (hasError) {
    return `
      <div class="${compact ? 'glass-panel rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 border border-amber-200/80 bg-amber-50/80' : 'col-span-full glass-panel rounded-3xl p-6 sm:p-8 text-center space-y-3 border border-amber-200/80'}">
        <div class="${compact ? 'text-xs sm:text-sm font-semibold text-amber-900' : 'text-sm font-semibold text-amber-900'}">
          Store database is currently unavailable. Please check your connection and try again.
        </div>
        <button type="button" onclick="syncWithBackend(false)" class="btn-3d-green px-4 py-2 rounded-xl font-bold text-xs sm:text-sm shrink-0">
          Retry
        </button>
      </div>
    `;
  }
  return `
    <div class="${compact ? 'glass-panel rounded-2xl px-4 py-3 flex items-center gap-2.5 border border-emerald-200/70' : 'col-span-full glass-panel rounded-3xl p-6 sm:p-8 text-center text-slate-600 text-sm'}">
      <span class="inline-block w-2.5 h-2.5 rounded-full bg-[#146B32] animate-pulse shrink-0"></span>
      <span class="${compact ? 'text-xs sm:text-sm font-semibold text-[#0B4523]' : 'font-semibold text-[#0B4523]'}">Connecting to store...</span>
    </div>
  `;
}

function updateCatalogStatusBanner() {
  const banner = document.getElementById('catalog-status-banner');
  if (!banner) return;
  const { loaded, hasError } = getCatalogLoadState();
  if (!loaded && products.length === 0) {
    banner.innerHTML = renderCatalogStatusCardHTML(hasError, true);
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
    banner.innerHTML = '';
  }
}

function renderStorefrontChrome() {
  const pricing = typeof getDeliveryPricing === 'function' ? getDeliveryPricing() : { ready: false, minOrderAmount: 0, freeDeliveryThreshold: 0, deliveryFee: 0 };
  const s = typeof storeSettings === 'object' ? storeSettings : null;
  const slotList = Object.values(slotsConfig || {}).filter(slot => slot && slot.enabled !== false);
  const activeLocs = getActiveLocations();
  const activeCats = getActiveCategories();

  // 1. Top announcement bar
  const annDelivery = document.getElementById('announcement-delivery-text');
  if (annDelivery) {
    annDelivery.innerHTML = pricing.ready
      ? `Above <strong class="tabular-nums text-amber-300">₹${pricing.freeDeliveryThreshold}</strong> • Min. Order <strong class="tabular-nums text-amber-300">₹${pricing.minOrderAmount}</strong>`
      : `Connecting to live store...`;
  }

  const annSlots = document.getElementById('announcement-slots-text');
  if (annSlots) {
    annSlots.innerHTML = slotList.length
      ? slotList.map((slot, idx) => `
          ${idx > 0 ? '<span class="text-white/30">|</span>' : ''}
          <span class="inline-flex items-center gap-1">
            ${idx === 0 ? '<i data-lucide="clock" class="w-3.5 h-3.5 text-amber-300"></i>' : ''}
            ${escapeHTML(slot.label)}: <strong>${escapeHTML(slot.time)}</strong>
          </span>
        `).join('')
      : '<span>Delivery slots loaded from store</span>';
  }

  // 2. Brand sub-label
  const subBrandEl = document.getElementById('header-brand-sub');
  if (subBrandEl && s) subBrandEl.textContent = s.subBrand || '';

  // 3. Header Location Select & Checkout Datalist
  const locSelect = document.getElementById('header-location-select');
  if (locSelect) {
    const optionsHtml = activeLocs.map(loc => {
      const city = loc.city || s?.city?.split(',')[0] || 'Ranchi';
      const val = `${loc.name}, ${city} - ${loc.pin}`;
      return `<option value="${escapeHTML(val)}">${escapeHTML(loc.name)} - ${escapeHTML(loc.pin)}</option>`;
    }).join('');
    locSelect.innerHTML = `${optionsHtml}<option value="Other Location (Outside Delivery Zone)">Other Area / Check PIN</option>`;

    if (userProfile.location && [...locSelect.options].some(o => o.value === userProfile.location)) {
      locSelect.value = userProfile.location;
    } else if (userProfile.location) {
      const check = checkLocationServiceability(userProfile.location);
      if (check.matched) {
        const city = check.matched.city || 'Ranchi';
        const canonical = `${check.matched.name}, ${city} - ${check.matched.pin}`;
        if ([...locSelect.options].some(o => o.value === canonical)) {
          locSelect.value = canonical;
          userProfile.location = canonical;
        }
      }
    }
  }

  const datalist = document.getElementById('ranchi-serviceable-areas');
  if (datalist) {
    datalist.innerHTML = activeLocs.map(loc => {
      const city = loc.city || 'Ranchi';
      return `<option value="${escapeHTML(`${loc.name}, ${city} - ${loc.pin}`)}"></option>`;
    }).join('');
  }

  // 4. Dynamic Nav Category Pills & Shop Category Filter
  const catNav = document.getElementById('dynamic-category-nav');
  if (catNav) {
    catNav.innerHTML = activeCats.map(cat => `
      <button data-category="${escapeHTML(cat.name)}" onclick="openShopCategory(this.dataset.category)"
        class="px-3 py-1.5 rounded-xl text-slate-700 hover:bg-emerald-50 hover:text-[#146B32] whitespace-nowrap transition">${escapeHTML(cat.name)}</button>
    `).join('');
  }

  const shopCatFilter = document.getElementById('shop-category-filter');
  if (shopCatFilter) {
    const prevVal = shopCatFilter.value || 'All';
    shopCatFilter.innerHTML = `<option value="All">All Categories</option>` +
      activeCats.map(cat => `<option value="${escapeHTML(cat.name)}">${escapeHTML(cat.name)}</option>`).join('');
    if ([...shopCatFilter.options].some(o => o.value === prevVal)) {
      shopCatFilter.value = prevVal;
    }
  }

  // 5. Hero & Promo Banners
  if (s) {
    const heroBadge = document.getElementById('hero-badge');
    const heroTitle = document.getElementById('hero-title');
    const heroSubtitle = document.getElementById('hero-subtitle');
    const heroImage = document.getElementById('hero-image');
    const heroFreeBadge = document.getElementById('hero-free-delivery-badge');
    const heroSlotsSummary = document.getElementById('hero-slots-summary');
    const promoBadge = document.getElementById('promo-badge');
    const promoTitle = document.getElementById('promo-title');
    const promoSubtitle = document.getElementById('promo-subtitle');
    const promoCtaBtn = document.getElementById('promo-cta-btn');

    if (heroBadge) heroBadge.textContent = s.heroBadge || '';
    if (heroTitle) heroTitle.textContent = s.heroTitle || s.brandName || 'Fresh Kart';
    if (heroSubtitle) heroSubtitle.textContent = s.heroSubtitle || '';
    if (heroImage && s.heroImage) heroImage.src = s.heroImage;
    if (heroFreeBadge && pricing.ready) heroFreeBadge.textContent = `Free Delivery ₹${pricing.freeDeliveryThreshold}+`;
    if (heroSlotsSummary) {
      heroSlotsSummary.textContent = slotList.length
        ? slotList.map(sl => `${sl.label} ${sl.time}`).join(' • ')
        : 'Flexible delivery slots';
    }
    if (promoBadge) promoBadge.textContent = s.promoBadge || '';
    if (promoTitle) promoTitle.textContent = s.promoTitle || '';
    if (promoSubtitle) promoSubtitle.textContent = s.promoSubtitle || '';
    if (promoCtaBtn) {
      promoCtaBtn.dataset.category = s.promoCategory || 'All';
      promoCtaBtn.onclick = () => openShopCategory(promoCtaBtn.dataset.category);
    }

    // 6. Checkout Subtitle & Footer
    const coSub = document.getElementById('co-whatsapp-subtitle');
    if (coSub) {
      coSub.textContent = s.phoneDisplay
        ? `Fill your details & items — opens WhatsApp (${s.phoneDisplay}) automatically`
        : 'Fill your details & items — opens WhatsApp automatically';
    }

    const fDesc = document.getElementById('footer-brand-desc');
    const fSlots = document.getElementById('footer-slots-list');
    const fPhone = document.getElementById('footer-phone-link');
    const fEmail = document.getElementById('footer-email-link');
    const fCity = document.getElementById('footer-city-text');

    if (fDesc) fDesc.textContent = s.heroSubtitle || '';
    if (fSlots) {
      const slotLines = slotList.map(sl => `<li>${escapeHTML(sl.label)}: ${escapeHTML(sl.time)}</li>`).join('');
      const pricingLines = pricing.ready
        ? `<li>Minimum Order: ₹${pricing.minOrderAmount}</li><li>Free Delivery above ₹${pricing.freeDeliveryThreshold}</li>`
        : '';
      fSlots.innerHTML = `${slotLines}${pricingLines}`;
    }
    if (fPhone && s.phoneDisplay) {
      fPhone.href = `tel:${s.phoneDisplay.replace(/\s+/g, '')}`;
      fPhone.textContent = s.phoneDisplay;
    }
    if (fEmail && s.supportEmail) {
      fEmail.href = `mailto:${s.supportEmail}`;
      fEmail.textContent = s.supportEmail;
    }
    if (fCity && s.city) fCity.textContent = s.city;
  }
}

function renderCategories() {
  const grid = document.getElementById('category-grid');
  if (!grid) return;
  const activeCats = getActiveCategories();
  if (activeCats.length === 0) {
    const { loaded, hasError } = getCatalogLoadState();
    grid.innerHTML = !loaded
      ? `<div class="col-span-5 text-center text-xs text-slate-500 py-3">${hasError ? 'Categories unavailable' : 'Loading categories...'}</div>`
      : `<div class="col-span-5 text-center text-xs text-slate-500 py-3">No categories configured yet.</div>`;
    return;
  }
  grid.innerHTML = activeCats.map(cat => {
    const safeName = escapeHTML(cat.name);
    const safeFallback = getProductFallbackSVG(cat.name).replace(/'/g, '%27');
    return `
      <button data-category="${safeName}" onclick="openShopCategory(this.dataset.category)" class="tilt-surface glass-card rounded-xl sm:rounded-3xl p-1.5 sm:p-4 text-center group transition">
        <div class="tilt-sheen"></div>
        <div class="w-full aspect-[4/3] rounded-lg sm:rounded-2xl overflow-hidden bg-gradient-to-br ${escapeHTML(cat.bg || 'from-emerald-50 to-lime-50')} mb-1.5 sm:mb-3 border border-white/80">
          <img src="${escapeHTML(cat.image || '')}" onerror="this.onerror=null;this.src='${safeFallback}'" alt="${safeName}" class="hd-photo w-full h-full object-cover object-center group-hover:scale-105 transition" />
        </div>
        <div class="font-display font-bold text-[9px] sm:text-sm text-[#0B4523] leading-tight line-clamp-1">${safeName}</div>
      </button>
    `;
  }).join('');
}

function renderTestimonials() {
  const grid = document.getElementById('testimonials-grid');
  if (!grid) return;
  const activeList = getActiveTestimonials();
  if (activeList.length === 0) {
    grid.innerHTML = `<div class="col-span-3 glass-card rounded-2xl p-4 text-center text-xs text-slate-500">Customer reviews will appear once loaded from store database.</div>`;
    return;
  }
  grid.innerHTML = activeList.slice(0, 6).map(t => {
    const stars = '★'.repeat(Math.min(5, Math.max(1, Number(t.rating) || 5)));
    return `
      <div class="glass-card rounded-2xl sm:rounded-3xl p-2.5 sm:p-5 space-y-1.5 sm:space-y-2.5">
        <div class="text-amber-400 text-[10px] sm:text-sm">${stars}</div>
        <p class="text-[10px] sm:text-sm text-slate-700 line-clamp-3 sm:line-clamp-none">"${escapeHTML(t.quote)}"</p>
        <div class="font-display font-bold text-[9px] sm:text-xs text-[#0B4523]">${escapeHTML(t.name)} • ${escapeHTML(t.area)}</div>
      </div>
    `;
  }).join('');
}

function createProductCardHTML(p) {
  const finalPrice = getFinalPrice(p);
  const savedAmount = Math.max(0, p.originalPrice - finalPrice);
  const isWishlisted = wishlist.includes(p.id);
  const cartItem = cart.find(c => c.productId === p.id);
  const qtyInCart = cartItem ? cartItem.qty : 0;
  const availableToOrder = Math.max(0, p.stock - qtyInCart);
  const isOrangeCard = p.name.toLowerCase() === 'orange';
  const isZoneAvailable = checkLocationServiceability(userProfile.location).available;
  const safeName = escapeHTML(p.name);
  const safeUnit = escapeHTML(p.unit);
  const safeFallback = getProductFallbackSVG(p.name).replace(/'/g, '%27');

  return `
    <div class="tilt-surface glass-card product-card rounded-xl sm:rounded-3xl p-1.5 sm:p-3.5 flex flex-col justify-between relative min-w-0 ${isOrangeCard ? 'ring-1 ring-amber-300/80 bg-gradient-to-b from-amber-50/40 via-white to-white' : ''}">
      <div class="tilt-sheen"></div>

      ${p.discount > 0 ? `
        <div class="blinkit-ribbon glimpse-sweep">
          <span>${p.discount}%</span> OFF
        </div>
      ` : ''}

      <!-- Wishlist Button -->
      <button onclick="toggleWishlist('${escapeHTML(p.id)}')" class="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 z-10 w-5 h-5 sm:w-8 sm:h-8 rounded-full bg-white/95 shadow flex items-center justify-center ${isWishlisted ? 'text-rose-600' : 'text-slate-400 hover:text-rose-500'} transition">
        <i data-lucide="heart" class="w-3 h-3 sm:w-4 sm:h-4 ${isWishlisted ? 'fill-current' : ''}"></i>
      </button>

      <!-- Full-Frame Product Image -->
      <div onclick="openProductModal('${escapeHTML(p.id)}')" class="cursor-pointer relative w-full aspect-[4/3] rounded-lg sm:rounded-2xl overflow-hidden ${isOrangeCard ? 'bg-gradient-to-br from-amber-50 to-orange-50' : 'bg-[#F8FAF9]'} border border-slate-100 mb-1.5 sm:mb-2">
        <img src="${escapeHTML(p.image)}" onerror="this.onerror=null;this.src='${safeFallback}'" alt="${safeName}" class="hd-photo w-full h-full object-cover object-center" />
      </div>

      <!-- Info -->
      <div class="space-y-1 flex-1 flex flex-col justify-between min-w-0">
        <div class="min-w-0">
          <div class="flex items-center justify-between text-[8.5px] sm:text-[11px] text-slate-500 tabular-nums">
            <span class="truncate">${safeUnit}</span>
            <span class="text-amber-500 font-semibold shrink-0">★ ${p.rating}</span>
          </div>
          <h3 onclick="openProductModal('${escapeHTML(p.id)}')" class="cursor-pointer font-display font-bold text-[10.5px] sm:text-sm text-[#0B4523] product-title-clamp mt-0.5 hover:text-[#FF641F] transition">
            ${safeName}
          </h3>
          <div class="mt-0.5 sm:mt-1 text-[8px] sm:text-[10px] font-semibold tabular-nums leading-tight ${availableToOrder > 0 ? 'text-[#146B32]' : 'text-rose-600'}">
            ${availableToOrder > 0 ? `${p.stock} left • ${availableToOrder} orders` : 'Out of Stock'}
          </div>
        </div>

        <div class="pt-1 sm:pt-1.5 border-t border-slate-100 space-y-1 sm:space-y-1.5">
          <div class="flex flex-wrap items-center justify-between gap-0.5 sm:gap-1 tabular-nums">
            <div class="flex items-baseline gap-1">
              <span class="font-display font-extrabold text-[11px] sm:text-base text-[#0B4523]">₹${finalPrice}</span>
              ${p.discount > 0 ? `<span class="text-[8.5px] sm:text-xs text-slate-400 line-through">₹${p.originalPrice}</span>` : ''}
            </div>
            ${savedAmount > 0 ? `
              <span class="inline-flex items-center px-1 sm:px-2 py-0.5 rounded bg-gradient-to-r from-[#FFF3CD] to-[#FFE69C] border border-amber-300/90 text-[#92400E] font-display font-extrabold text-[7.5px] sm:text-[11px] leading-none">
                Save ₹${savedAmount}
              </span>
            ` : ''}
          </div>
          ${!isZoneAvailable ? `
            <button disabled class="w-full py-1 sm:py-2 rounded-lg sm:rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-display font-bold text-[8.5px] sm:text-xs cursor-not-allowed">
              Unavailable
            </button>
          ` : availableToOrder <= 0 && qtyInCart === 0 ? `
            <button disabled class="w-full py-1 sm:py-2 rounded-lg sm:rounded-xl bg-slate-200 text-slate-500 font-display font-bold text-[9px] sm:text-xs cursor-not-allowed">
              Sold Out
            </button>
          ` : qtyInCart > 0 ? `
            <div class="flex items-center justify-between bg-[#146B32] text-white rounded-lg sm:rounded-xl p-0.5 sm:p-1 tabular-nums">
              <button onclick="updateCartQty('${escapeHTML(p.id)}', -1)" class="w-5 h-5 sm:w-7 sm:h-7 rounded bg-white/15 hover:bg-white/25 font-bold text-xs flex items-center justify-center">−</button>
              <span class="font-display font-bold text-[11px] sm:text-sm">${qtyInCart}</span>
              <button onclick="updateCartQty('${escapeHTML(p.id)}', 1)" class="w-5 h-5 sm:w-7 sm:h-7 rounded bg-white/15 hover:bg-white/25 font-bold text-xs flex items-center justify-center">+</button>
            </div>
          ` : `
            <button onclick="addToCart('${escapeHTML(p.id)}')" class="w-full btn-3d-green py-1 sm:py-2 rounded-lg sm:rounded-xl font-bold text-[9.5px] sm:text-xs">
              Add to Cart
            </button>
          `}
        </div>
      </div>
    </div>
  `;
}

function renderHomeSections() {
  updateCatalogStatusBanner();
  const activeProducts = products.filter(checkProductActive);
  const bestEl = document.getElementById('best-sellers-grid');
  const offerEl = document.getElementById('todays-offers-grid');
  const fruitEl = document.getElementById('fresh-fruits-grid');
  const vegEl = document.getElementById('fresh-vegetables-grid');

  const { loaded, hasError } = getCatalogLoadState();
  if (!loaded && activeProducts.length === 0) {
    if (bestEl) bestEl.innerHTML = renderCatalogStatusCardHTML(hasError, false);
    if (offerEl) offerEl.innerHTML = '';
    if (fruitEl) fruitEl.innerHTML = '';
    if (vegEl) vegEl.innerHTML = '';
    return;
  }

  if (bestEl) bestEl.innerHTML = activeProducts.filter(p => p.bestSeller).slice(0, 5).map(createProductCardHTML).join('');
  if (offerEl) offerEl.innerHTML = activeProducts.filter(p => p.todayOffer).slice(0, 5).map(createProductCardHTML).join('');
  if (fruitEl) {
    fruitEl.innerHTML = activeProducts
      .filter(p => String(p.category || '').toLowerCase().includes('fruit'))
      .slice(0, 5)
      .map(createProductCardHTML)
      .join('');
  }
  if (vegEl) {
    vegEl.innerHTML = activeProducts
      .filter(p => {
        const c = String(p.category || '').toLowerCase();
        return c.includes('vegetable') || c.includes('organic');
      })
      .slice(0, 5)
      .map(createProductCardHTML)
      .join('');
  }
}

function renderShopView() {
  updateCatalogStatusBanner();
  const grid = document.getElementById('shop-products-grid');
  if (!grid) return;

  const catFilter = document.getElementById('shop-category-filter')?.value || 'All';
  const maxPrice = Number(document.getElementById('shop-price-filter')?.value || 9999);
  const sortBy = document.getElementById('shop-sort-filter')?.value || 'featured';

  let list = products.filter(checkProductActive);
  if (catFilter !== 'All') list = list.filter(p => p.category === catFilter);
  list = list.filter(p => getFinalPrice(p) <= maxPrice);
  if (globalSearchQuery) {
    list = list.filter(p => p.name.toLowerCase().includes(globalSearchQuery) || p.category.toLowerCase().includes(globalSearchQuery));
  }

  if (sortBy === 'price-asc') list.sort((a, b) => getFinalPrice(a) - getFinalPrice(b));
  if (sortBy === 'price-desc') list.sort((a, b) => getFinalPrice(b) - getFinalPrice(a));
  if (sortBy === 'discount') list.sort((a, b) => (b.discount || 0) - (a.discount || 0));

  const { loaded, hasError } = getCatalogLoadState();
  if (list.length) {
    grid.innerHTML = list.map(createProductCardHTML).join('');
  } else if (!loaded) {
    grid.innerHTML = renderCatalogStatusCardHTML(hasError, false);
  } else {
    grid.innerHTML = `<div class="col-span-full glass-panel rounded-3xl p-8 text-center text-slate-500 text-sm">No products match your filter.</div>`;
  }
  if (window.lucide) lucide.createIcons();
  initSmooth3DTilt();
}
