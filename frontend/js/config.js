const BACKEND_CONFIG = {
  USE_REMOTE_BACKEND: true,
  API_BASE_URL: '/api'
};

const STORAGE_KEYS = {
  CART: 'fk_cart_v5',
  WISHLIST: 'fk_wishlist_v5',
  USER: 'fk_user_v5',
  ADMIN_AUTH: 'fk_admin_owner_session_v3'
};

function checkLocationServiceability(rawInput) {
  const activeLocations = (typeof locations !== 'undefined' && Array.isArray(locations))
    ? locations.filter(loc => loc && loc.active !== false && loc.active !== 0)
    : [];
  const val = (rawInput || '').trim().toLowerCase();
  if (!val || val.includes('outside delivery zone') || activeLocations.length === 0) {
    return { available: false, matched: null };
  }
  const matched = activeLocations.find(loc =>
    val.includes(String(loc.name || '').toLowerCase()) ||
    val.includes(String(loc.pin || '').toLowerCase())
  );
  return { available: Boolean(matched), matched: matched || null };
}

function getProductFallbackSVG(label, bg = '#EAF7ED', fg = '#146B32') {
  const safeLabel = encodeURIComponent(label || 'Fresh');
  return `https://placehold.co/600x480/${bg.replace('#', '')}/${fg.replace('#', '')}?text=${safeLabel}`;
}
