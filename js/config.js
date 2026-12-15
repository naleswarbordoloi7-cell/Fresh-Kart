const BACKEND_CONFIG = {
  USE_REMOTE_BACKEND: true,
  API_BASE_URL: (
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1'
  )
    ? '/api'
    : 'https://fresh-kart-barj.onrender.com/api'
};

const COMPANY_INFO = {
  phoneDisplay: '+91 75478 13135',
  whatsappDigits: '917547813135',
  email: 'Freshkartranchi@gmail.com'
};

const STORAGE_KEYS = {
  PRODUCTS: 'fk_products_v5',
  CART: 'fk_cart_v5',
  WISHLIST: 'fk_wishlist_v5',
  ORDERS: 'fk_orders_v5',
  SLOTS: 'fk_slots_v5',
  USER: 'fk_user_v5',
  ADMIN_AUTH: 'fk_admin_owner_session_v1'
};

const ADMIN_OWNER_AUTH = {
  allowedEmail: 'freshkartranchi@gmail.com'
};

const SERVICEABLE_LOCATIONS = [
  { name: 'Argora', pin: '834001', note: '' },
  { name: 'Doranda', pin: '834002', note: '' },
  { name: 'Main Road', pin: '834001', note: '' },
  { name: 'Harmu', pin: '834002', note: '' },
  { name: 'Jagannathpur', pin: '834004', note: '' },
  { name: 'Dhurwa', pin: '834004', note: '' },
  { name: 'Pundag', pin: '834004', note: '' },
  { name: 'Birsa Chowk', pin: '834003', note: 'Address confirmation required based on nearby landmark' },
  { name: 'Lalpur', pin: '834001', note: '' },
  { name: 'Bariatu', pin: '834009', note: '' },
  { name: 'Morabadi', pin: '834008', note: '' },
  { name: 'Kanke Road', pin: '834008', note: '' },
  { name: 'Ashok Nagar', pin: '834002', note: '' },
  { name: 'Hinoo', pin: '834002', note: '' }
];

function checkLocationServiceability(rawInput) {
  const val = (rawInput || '').trim().toLowerCase();
  if (!val || val.includes('outside delivery zone')) {
    return { available: false, matched: null };
  }
  const matched = SERVICEABLE_LOCATIONS.find(loc =>
    val.includes(loc.name.toLowerCase()) || val.includes(loc.pin)
  );
  return { available: Boolean(matched), matched: matched || null };
}

function getProductFallbackSVG(label, bg = '#EAF7ED', fg = '#146B32') {
  const safeLabel = encodeURIComponent(label || 'Fresh');
  return `https://placehold.co/600x480/${bg.replace('#', '')}/${fg.replace('#', '')}?text=${safeLabel}`;
}

const CATEGORIES = [
  {
    name: 'Fruits',
    image: 'https://images.unsplash.com/photo-1619566636858-adf3ef46400b?auto=format&fit=crop&w=900&q=92',
    bg: 'from-rose-50 to-amber-50'
  },
  {
    name: 'Vegetables',
    image: 'https://images.unsplash.com/photo-1597362925123-77861d3fbac7?auto=format&fit=crop&w=900&q=92',
    bg: 'from-emerald-50 to-lime-50'
  },
  {
    name: 'Seasonal Fruits',
    image: 'https://images.unsplash.com/photo-1553279768-865429fa0078?auto=format&fit=crop&w=900&q=92',
    bg: 'from-amber-50 to-orange-50'
  },
  {
    name: 'Organic Products',
    image: 'https://images.unsplash.com/photo-1576045057995-568f588f82fb?auto=format&fit=crop&w=900&q=92',
    bg: 'from-teal-50 to-emerald-50'
  },
  {
    name: 'Combo Packs',
    image: 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=900&q=92',
    bg: 'from-purple-50 to-amber-50'
  }
];

const DEFAULT_PRODUCTS = [
  { id: 'p-1', name: 'Apple', category: 'Fruits', unit: '1 kg', originalPrice: 180, discount: 22, rating: 4.9, reviews: 142, stock: 45, active: true, bestSeller: true, todayOffer: true, description: 'Crisp, sweet farm-fresh apples handpicked for daily family nutrition.', image: 'https://images.unsplash.com/photo-1560806887-1e4cd0b6cbd6?auto=format&fit=crop&w=900&q=92' },
  { id: 'p-2', name: 'Banana', category: 'Fruits', unit: '1 dozen', originalPrice: 60, discount: 17, rating: 4.8, reviews: 98, stock: 60, active: true, bestSeller: true, todayOffer: false, description: 'Naturally ripened sweet bananas packed with energy and potassium.', image: 'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?auto=format&fit=crop&w=900&q=92' },
  { id: 'p-3', name: 'Orange', category: 'Fruits', unit: '1 kg', originalPrice: 110, discount: 20, rating: 4.7, reviews: 84, stock: 40, active: true, bestSeller: true, todayOffer: true, description: 'Juicy vitamin-C rich oranges freshly sorted for sweetness.', image: 'https://images.unsplash.com/photo-1582979512210-99b6a53386f9?auto=format&fit=crop&w=900&q=92' },
  { id: 'p-4', name: 'Grapes', category: 'Seasonal Fruits', unit: '500 g', originalPrice: 90, discount: 18, rating: 4.8, reviews: 76, stock: 35, active: true, bestSeller: true, todayOffer: true, description: 'Seedless sweet green grapes washed and packed hygienically.', image: 'https://images.unsplash.com/photo-1537640538966-79f369143f8f?auto=format&fit=crop&w=900&q=92' },
  { id: 'p-5', name: 'Mango', category: 'Seasonal Fruits', unit: '1 kg', originalPrice: 160, discount: 25, rating: 4.9, reviews: 165, stock: 30, active: true, bestSeller: true, todayOffer: true, description: 'Aromatic, rich and sweet seasonal mangoes straight from orchards.', image: 'https://images.unsplash.com/photo-1553279768-865429fa0078?auto=format&fit=crop&w=900&q=92' },
  { id: 'p-6', name: 'Watermelon', category: 'Seasonal Fruits', unit: '1 pc (2.5 kg)', originalPrice: 85, discount: 15, rating: 4.6, reviews: 54, stock: 28, active: true, bestSeller: false, todayOffer: false, description: 'Refreshing red juicy watermelon ideal for hydration.', image: 'https://images.unsplash.com/photo-1587049352846-4a222e784d38?auto=format&fit=crop&w=900&q=92' },
  { id: 'p-7', name: 'Tomato', category: 'Vegetables', unit: '1 kg', originalPrice: 45, discount: 20, rating: 4.8, reviews: 190, stock: 80, active: true, bestSeller: true, todayOffer: true, description: 'Firm, ripe red tomatoes harvested fresh every morning.', image: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=900&q=92' },
  { id: 'p-8', name: 'Potato', category: 'Vegetables', unit: '1 kg', originalPrice: 36, discount: 14, rating: 4.7, reviews: 210, stock: 120, active: true, bestSeller: true, todayOffer: false, description: 'Clean, thin-skinned everyday potatoes for all Indian dishes.', image: 'https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=900&q=92' },
  { id: 'p-9', name: 'Onion', category: 'Vegetables', unit: '1 kg', originalPrice: 44, discount: 16, rating: 4.8, reviews: 175, stock: 100, active: true, bestSeller: true, todayOffer: true, description: 'Crisp, flavorful red onions sorted and graded.', image: 'https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?auto=format&fit=crop&w=900&q=92' },
  { id: 'p-10', name: 'Carrot', category: 'Vegetables', unit: '500 g', originalPrice: 40, discount: 15, rating: 4.7, reviews: 69, stock: 50, active: true, bestSeller: false, todayOffer: false, description: 'Crunchy sweet carrots rich in beta-carotene and fiber.', image: 'https://images.unsplash.com/photo-1598170845058-32b9d6a5da37?auto=format&fit=crop&w=900&q=92' },
  { id: 'p-11', name: 'Cauliflower', category: 'Vegetables', unit: '1 pc', originalPrice: 48, discount: 18, rating: 4.6, reviews: 62, stock: 35, active: true, bestSeller: false, todayOffer: true, description: 'Fresh white compact cauliflower florets free from blemishes.', image: 'https://images.unsplash.com/photo-1568584711075-3d021a7c3ca3?auto=format&fit=crop&w=900&q=92' },
  { id: 'p-12', name: 'Cucumber', category: 'Vegetables', unit: '500 g', originalPrice: 30, discount: 10, rating: 4.7, reviews: 58, stock: 55, active: true, bestSeller: false, todayOffer: false, description: 'Cool, crunchy green cucumbers perfect for salads.', image: 'https://images.unsplash.com/photo-1449300079323-02e209d9d3a6?auto=format&fit=crop&w=900&q=92' },
  { id: 'p-13', name: 'Broccoli', category: 'Organic Products', unit: '500 g', originalPrice: 95, discount: 21, rating: 4.9, reviews: 73, stock: 25, active: true, bestSeller: false, todayOffer: true, description: 'Pesticide-free organic green broccoli crowns.', image: 'https://images.unsplash.com/photo-1459411621453-7b03977f4bfc?auto=format&fit=crop&w=900&q=92' },
  { id: 'p-14', name: 'Spinach', category: 'Organic Products', unit: '250 g', originalPrice: 28, discount: 15, rating: 4.8, reviews: 91, stock: 45, active: true, bestSeller: false, todayOffer: false, description: 'Tender organic green spinach leaves harvested at dawn.', image: 'https://images.unsplash.com/photo-1576045057995-568f588f82fb?auto=format&fit=crop&w=900&q=92' },
  { id: 'p-15', name: 'Family Combo Pack', category: 'Combo Packs', unit: '5 kg Assorted', originalPrice: 399, discount: 25, rating: 4.9, reviews: 134, stock: 20, active: true, bestSeller: true, todayOffer: true, description: 'Weekly family basket with Potato, Onion, Tomato, Apple, Banana & Seasonal Greens.', image: 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=900&q=92' }
];

const DEFAULT_SLOTS = {
  morning: {
    key: 'morning',
    label: 'Morning Slot',
    time: '8:00 AM – 11:00 AM',
    cutoffHour: 10,
    capacity: 25,
    enabled: true
  },
  evening: {
    key: 'evening',
    label: 'Evening Slot',
    time: '5:00 PM – 7:00 PM',
    cutoffHour: 16,
    capacity: 25,
    enabled: true
  }
};
