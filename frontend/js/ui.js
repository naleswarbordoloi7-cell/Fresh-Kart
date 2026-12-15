function openProductModal(productId) {
  const p = products.find(prod => prod.id === productId);
  if (!p) return;
  const finalPrice = getFinalPrice(p);
  const cartItem = cart.find(c => c.productId === p.id);
  const qtyInCart = cartItem ? cartItem.qty : 0;
  const availableToOrder = Math.max(0, p.stock - qtyInCart);
  const isZoneAvailable = checkLocationServiceability(userProfile.location).available;
  document.getElementById('product-modal-body').innerHTML = `
    <div class="relative">
      <button onclick="closeProductModal()" class="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-white/90 shadow flex items-center justify-center"><i data-lucide="x" class="w-5 h-5"></i></button>
      <img src="${escapeHTML(p.image)}" onerror="this.onerror=null;this.src='${getProductFallbackSVG(p.name).replace(/'/g, '%27')}'" alt="${escapeHTML(p.name)}" class="w-full h-64 object-cover object-center" />
    </div>
    <div class="p-6 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="px-3 py-1 rounded-full bg-[#EAF7ED] text-[#146B32] font-display font-bold text-xs">${escapeHTML(p.category)}</span>
        <span class="px-3 py-1 rounded-full bg-[#FFF8E9] border border-amber-200 text-[#0B4523] font-semibold text-xs tabular-nums">
          ${p.stock} left • ${availableToOrder} orders available
        </span>
      </div>
      <h3 class="font-display font-extrabold text-2xl text-[#0B4523]">${escapeHTML(p.name)}</h3>
      <p class="text-xs text-slate-500">${escapeHTML(p.unit)} • Rating ★ ${p.rating}</p>
      <p class="text-sm text-slate-600">${escapeHTML(p.description)}</p>
      <div class="pt-3 border-t border-slate-100 flex items-center justify-between tabular-nums">
        <span class="font-display font-extrabold text-2xl text-[#0B4523]">₹${finalPrice}</span>
        ${!isZoneAvailable
          ? `<button disabled class="px-6 py-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 font-display font-bold text-sm cursor-not-allowed">Unavailable</button>`
          : availableToOrder <= 0
            ? `<button disabled class="px-6 py-3 rounded-2xl bg-slate-200 text-slate-500 font-display font-bold text-sm cursor-not-allowed">Sold Out</button>`
            : `<button onclick="addToCart('${p.id}'); closeProductModal();" class="btn-3d-orange px-6 py-3 rounded-2xl font-bold text-sm">Add to Cart</button>`}
      </div>
    </div>
  `;
  document.getElementById('product-modal').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

function closeProductModal() { document.getElementById('product-modal').classList.add('hidden'); }
function openProfileModal() {
  document.getElementById('prof-name').value = userProfile.name || '';
  document.getElementById('prof-mobile').value = userProfile.mobile || '';
  document.getElementById('prof-address').value = userProfile.address || '';
  document.getElementById('profile-modal').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}
function closeProfileModal() { document.getElementById('profile-modal').classList.add('hidden'); }
function saveUserProfile() {
  const name = (document.getElementById('prof-name')?.value || '').trim();
  const mobile = (document.getElementById('prof-mobile')?.value || '').trim();
  const address = (document.getElementById('prof-address')?.value || '').trim();

  if (mobile && !/^\d{10}$/.test(mobile)) {
    showToast('Please enter a valid 10-digit mobile number', 'warn');
    return;
  }

  userProfile.name = name;
  userProfile.mobile = mobile;
  userProfile.address = address;
  saveState(STORAGE_KEYS.USER, userProfile);
  closeProfileModal();
  refreshAllUI();
  showToast('Details saved!');
}

function initSmooth3DTilt() {
  document.querySelectorAll('.tilt-surface').forEach(card => {
    if (card.dataset.tiltBound === '1') return;
    card.dataset.tiltBound = '1';
    const sheen = card.querySelector('.tilt-sheen');
    let targetX = 0, targetY = 0, targetScale = 1;
    let currentX = 0, currentY = 0, currentScale = 1, rafId = null;

    function animate() {
      currentX += (targetX - currentX) * 0.14;
      currentY += (targetY - currentY) * 0.14;
      currentScale += (targetScale - currentScale) * 0.14;
      card.style.transform = `perspective(1000px) rotateX(${currentX.toFixed(2)}deg) rotateY(${currentY.toFixed(2)}deg) scale3d(${currentScale.toFixed(3)}, ${currentScale.toFixed(3)}, 1)`;
      if (Math.abs(targetX - currentX) > 0.03 || Math.abs(targetY - currentY) > 0.03 || Math.abs(targetScale - currentScale) > 0.002) {
        rafId = requestAnimationFrame(animate);
      } else {
        rafId = null;
      }
    }
    function handleMove(clientX, clientY, isTouch = false) {
      const rect = card.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      targetX = (0.5 - y) * (isTouch ? 4.5 : 6.5);
      targetY = (x - 0.5) * (isTouch ? 4.5 : 6.5);
      targetScale = isTouch ? 1.01 : 1.018;
      if (sheen) sheen.style.background = `radial-gradient(circle at ${x * 100}% ${y * 100}%, rgba(255,255,255,0.62) 0%, rgba(255,255,255,0) 65%)`;
      if (!rafId) rafId = requestAnimationFrame(animate);
    }
    function resetTilt() {
      targetX = 0; targetY = 0; targetScale = 1;
      card.classList.remove('is-touching');
      if (!rafId) rafId = requestAnimationFrame(animate);
    }
    card.addEventListener('mousemove', e => handleMove(e.clientX, e.clientY, false), { passive: true });
    card.addEventListener('mouseleave', resetTilt, { passive: true });
    card.addEventListener('touchstart', e => {
      card.classList.add('is-touching');
      if (e.touches[0]) handleMove(e.touches[0].clientX, e.touches[0].clientY, true);
    }, { passive: true });
    card.addEventListener('touchmove', e => {
      if (e.touches[0]) handleMove(e.touches[0].clientX, e.touches[0].clientY, true);
    }, { passive: true });
    card.addEventListener('touchend', resetTilt, { passive: true });
    card.addEventListener('touchcancel', resetTilt, { passive: true });
  });
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `px-4 py-2.5 rounded-2xl shadow-xl font-display font-semibold text-xs sm:text-sm text-white ${type === 'warn' ? 'bg-amber-600' : 'bg-[#0B4523]'}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => { toast.style.opacity = '0'; setTimeout(() => toast.remove(), 250); }, 2400);
}

window.addEventListener('DOMContentLoaded', loadState);
