function addToCart(productId) {
  if (!checkLocationServiceability(userProfile.location).available) {
    return showToast('Delivery Unavailable at selected location. Choose a valid serviceable area.', 'warn');
  }
  const p = products.find(prod => prod.id === productId);
  if (!p) return;
  const existing = cart.find(c => c.productId === productId);
  const currentQty = existing ? existing.qty : 0;
  if (currentQty + 1 > p.stock) {
    return showToast(`Only ${p.stock} ${p.unit} available in stock!`, 'warn');
  }
  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({ productId, qty: 1 });
  }
  saveState(STORAGE_KEYS.CART, cart);
  showToast(`${p.name} added to cart`);
  refreshAllUI();
}

function updateCartQty(productId, delta) {
  const p = products.find(prod => prod.id === productId);
  const idx = cart.findIndex(c => c.productId === productId);
  if (idx === -1) return;
  const nextQty = cart[idx].qty + delta;
  if (nextQty <= 0) {
    cart.splice(idx, 1);
  } else if (p && nextQty > p.stock) {
    return showToast(`Maximum available stock is ${p.stock}`, 'warn');
  } else {
    cart[idx].qty = nextQty;
  }
  saveState(STORAGE_KEYS.CART, cart);
  refreshAllUI();
}

function toggleWishlist(productId) {
  const idx = wishlist.indexOf(productId);
  if (idx === -1) {
    wishlist.push(productId);
    showToast('Added to Wishlist');
  } else {
    wishlist.splice(idx, 1);
    showToast('Removed from Wishlist');
  }
  saveState(STORAGE_KEYS.WISHLIST, wishlist);
  refreshAllUI();
}

function toggleCartDrawer(open) {
  const drawer = document.getElementById('cart-drawer');
  const backdrop = document.getElementById('cart-drawer-backdrop');
  if (!drawer || !backdrop) return;
  backdrop.classList.toggle('hidden', !open);
  drawer.classList.toggle('translate-x-full', !open);
  if (open) renderCartDrawer();
}

function toggleWishlistDrawer(open) {
  const drawer = document.getElementById('wishlist-drawer');
  const backdrop = document.getElementById('wishlist-drawer-backdrop');
  if (!drawer || !backdrop) return;
  backdrop.classList.toggle('hidden', !open);
  drawer.classList.toggle('translate-x-full', !open);
  if (open) renderWishlistDrawer();
}

function getCartTotals() {
  let subtotal = 0;
  const detailedItems = [];
  cart.forEach(item => {
    const p = products.find(prod => prod.id === item.productId);
    if (!p) return;
    const unitPrice = getFinalPrice(p);
    const lineTotal = unitPrice * item.qty;
    subtotal += lineTotal;
    detailedItems.push({ ...p, qty: item.qty, unitPrice, lineTotal });
  });
  const pricing = getDeliveryPricing();
  const deliveryFee = subtotal === 0 ? 0 : subtotal >= pricing.freeDeliveryThreshold ? 0 : pricing.deliveryFee;
  const grandTotal = subtotal + deliveryFee;
  return {
    subtotal,
    deliveryFee,
    grandTotal,
    detailedItems,
    minOrderAmount: pricing.minOrderAmount,
    freeDeliveryThreshold: pricing.freeDeliveryThreshold,
    standardDeliveryFee: pricing.deliveryFee,
    pricingReady: pricing.ready
  };
}

function renderCartDrawer() {
  const banner = document.getElementById('free-delivery-banner');
  const container = document.getElementById('cart-items-container');
  const footer = document.getElementById('cart-footer');
  if (!banner || !container || !footer) return;

  const {
    subtotal,
    deliveryFee,
    grandTotal,
    detailedItems,
    minOrderAmount,
    freeDeliveryThreshold,
    standardDeliveryFee,
    pricingReady
  } = getCartTotals();

  if (!pricingReady) {
    banner.innerHTML = `Loading delivery terms...`;
  } else if (subtotal > 0 && subtotal < minOrderAmount) {
    const minRem = minOrderAmount - subtotal;
    banner.innerHTML = `⚠️ Minimum order for delivery is <strong class="tabular-nums">₹${minOrderAmount}</strong>. Add <strong class="tabular-nums">₹${minRem}</strong> more to proceed.`;
  } else if (subtotal >= freeDeliveryThreshold) {
    banner.innerHTML = `🎉 Yay! You unlocked <strong>FREE Delivery</strong>!`;
  } else {
    const rem = Math.max(0, freeDeliveryThreshold - subtotal);
    banner.innerHTML = `Add <strong class="tabular-nums">₹${rem}</strong> more for <strong>FREE Delivery</strong> (₹${standardDeliveryFee} fee below ₹${freeDeliveryThreshold})`;
  }

  if (detailedItems.length === 0) {
    container.innerHTML = `<div class="text-center py-12 text-slate-500 text-sm">Your cart is empty. Add fresh items from the store!</div>`;
    footer.innerHTML = `<button onclick="toggleCartDrawer(false); switchView('shop');" class="w-full btn-3d-green py-3 rounded-2xl font-bold text-sm">Browse Groceries</button>`;
    return;
  }

  container.innerHTML = detailedItems.map(item => `
    <div class="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-100">
      <img src="${escapeHTML(item.image)}" onerror="this.onerror=null;this.src='${getProductFallbackSVG(item.name).replace(/'/g, '%27')}'" alt="${escapeHTML(item.name)}" class="w-14 h-14 rounded-xl object-cover" />
      <div class="flex-1 min-w-0">
        <div class="font-display font-bold text-xs sm:text-sm text-[#0B4523] truncate">${escapeHTML(item.name)}</div>
        <div class="text-[11px] text-slate-500 tabular-nums">${escapeHTML(item.unit)} • ₹${item.unitPrice}</div>
      </div>
      <div class="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-1.5 py-1 tabular-nums">
        <button onclick="updateCartQty('${item.id}', -1)" class="w-6 h-6 rounded-lg hover:bg-slate-100 font-bold text-xs">−</button>
        <span class="font-display font-bold text-xs w-4 text-center">${item.qty}</span>
        <button onclick="updateCartQty('${item.id}', 1)" class="w-6 h-6 rounded-lg hover:bg-slate-100 font-bold text-xs">+</button>
      </div>
    </div>
  `).join('');

  footer.innerHTML = `
    <div class="space-y-1 text-xs tabular-nums">
      <div class="flex justify-between text-slate-600"><span>Subtotal</span><span>₹${subtotal}</span></div>
      <div class="flex justify-between text-slate-600"><span>Delivery</span><span>${deliveryFee === 0 ? 'FREE' : '₹' + deliveryFee}</span></div>
      <div class="flex justify-between font-display font-extrabold text-base text-[#0B4523] pt-1 border-t border-slate-200"><span>Total</span><span>₹${grandTotal}</span></div>
    </div>
    ${!pricingReady ? `
      <button disabled class="w-full py-3.5 rounded-2xl bg-slate-200 text-slate-600 font-display font-bold text-xs sm:text-sm cursor-not-allowed">
        Connecting to store...
      </button>
    ` : subtotal < minOrderAmount ? `
      <button disabled class="w-full py-3.5 rounded-2xl bg-slate-200 text-slate-600 font-display font-bold text-xs sm:text-sm cursor-not-allowed tabular-nums">
        Minimum Order ₹${minOrderAmount} Required (Add ₹${minOrderAmount - subtotal} more)
      </button>
    ` : `
      <button onclick="toggleCartDrawer(false); openCheckoutModal();" class="w-full btn-3d-orange py-3.5 rounded-2xl font-bold text-sm flex items-center justify-center gap-2">
        <span>Proceed to Checkout &amp; WhatsApp</span>
        <i data-lucide="arrow-right" class="w-4 h-4"></i>
      </button>
    `}
  `;
  if (window.lucide) lucide.createIcons();
}

function renderWishlistDrawer() {
  const container = document.getElementById('wishlist-items-container');
  if (!container) return;
  const wished = products.filter(p => wishlist.includes(p.id));
  if (wished.length === 0) {
    container.innerHTML = `<div class="text-center py-12 text-slate-500 text-sm">No items in your wishlist yet.</div>`;
    return;
  }
  container.innerHTML = wished.map(p => `
    <div class="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-100">
      <img src="${escapeHTML(p.image)}" onerror="this.onerror=null;this.src='${getProductFallbackSVG(p.name).replace(/'/g, '%27')}'" alt="${escapeHTML(p.name)}" class="w-14 h-14 rounded-xl object-cover" />
      <div class="flex-1 min-w-0">
        <div class="font-display font-bold text-sm text-[#0B4523] truncate">${escapeHTML(p.name)}</div>
        <div class="text-xs text-slate-500 tabular-nums">${escapeHTML(p.unit)} • ₹${getFinalPrice(p)}</div>
      </div>
      <button onclick="addToCart('${p.id}')" class="btn-3d-green px-3 py-1.5 rounded-xl text-xs font-bold">Add</button>
    </div>
  `).join('');
}
