// Deterministic high-quality cuisine photography with warm linen fallback (no broken local assets).

const CUISINE_IMAGES: Record<string, string[]> = {
  'south indian': [
    'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=700&q=80',
    'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=700&q=80',
    'https://images.unsplash.com/photo-1630383249896-424e482df921?auto=format&fit=crop&w=700&q=80',
  ],
  'north indian': [
    'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=700&q=80',
    'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=700&q=80',
    'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=700&q=80',
  ],
  biryani: [
    'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=700&q=80',
    'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=700&q=80',
  ],
  chinese: [
    'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=700&q=80',
    'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=700&q=80',
  ],
  'street food': [
    'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=700&q=80',
    'https://images.unsplash.com/photo-1606491956689-2ea866880c84?auto=format&fit=crop&w=700&q=80',
  ],
  healthy: [
    'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=700&q=80',
    'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=700&q=80',
  ],
  desserts: [
    'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=700&q=80',
    'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=700&q=80',
  ],
  'fruit custard': [
    'https://images.unsplash.com/photo-1564093497595-593b96d80180?auto=format&fit=crop&w=700&q=80',
    'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=700&q=80',
  ],
  seafood: [
    'https://images.unsplash.com/photo-1559737558-2f5a35f4523b?auto=format&fit=crop&w=700&q=80',
    'https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?auto=format&fit=crop&w=700&q=80',
  ],
}

const DEFAULT_IMAGES = [
  'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=700&q=80',
  'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=700&q=80',
  'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=700&q=80',
]

function hashKey(key: string): number {
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0
  return h
}

// Exact local Wikimedia Commons / Wikipedia dish photography pools for all 47 dataset dish families.
// Multiple distinct real photos per dish prevent duplicate images when variants appear together.
// Files live in frontend/public/images/dishes/<slug>(-2|-3)?.jpg (documented in multi_manifest.json).
const EXACT_DISH_IMAGE_POOLS: Record<string, string[]> = {
  'aloo paratha': ['/images/dishes/aloo-paratha.jpg', '/images/dishes/aloo-paratha-2.jpg', '/images/dishes/aloo-paratha-3.jpg'],
  'bhel puri': ['/images/dishes/bhel-puri.jpg', '/images/dishes/bhel-puri-2.jpg', '/images/dishes/bhel-puri-3.jpg'],
  'butter chicken': ['/images/dishes/butter-chicken.jpg', '/images/dishes/butter-chicken-2.jpg', '/images/dishes/butter-chicken-3.jpg'],
  'chettinad chicken': ['/images/dishes/chettinad-chicken.jpg', '/images/dishes/chettinad-chicken-2.jpg', '/images/dishes/chettinad-chicken-3.jpg'],
  'chicken kathi roll': ['/images/dishes/chicken-kathi-roll.jpg', '/images/dishes/chicken-kathi-roll-2.jpg', '/images/dishes/chicken-kathi-roll-3.jpg'],
  'chilli paneer': ['/images/dishes/chilli-paneer-2.jpg', '/images/dishes/chilli-paneer-3.jpg', '/images/dishes/chilli-paneer.jpg'],
  'chocolate brownie': ['/images/dishes/chocolate-brownie.jpg', '/images/dishes/chocolate-brownie-2.jpg', '/images/dishes/chocolate-brownie-3.jpg'],
  'chole bhature': ['/images/dishes/chole-bhature.jpg', '/images/dishes/chole-bhature-2.jpg', '/images/dishes/chole-bhature-3.jpg'],
  'crab masala': ['/images/dishes/crab-masala.jpg', '/images/dishes/crab-masala-2.jpg', '/images/dishes/crab-masala-3.jpg'],
  dabeli: ['/images/dishes/dabeli.jpg', '/images/dishes/dabeli-2.jpg', '/images/dishes/dabeli-3.jpg'],
  'dal makhani': ['/images/dishes/dal-makhani.jpg', '/images/dishes/dal-makhani-2.jpg', '/images/dishes/dal-makhani-3.jpg'],
  'egg biryani': ['/images/dishes/egg-biryani.jpg', '/images/dishes/egg-biryani-2.jpg', '/images/dishes/egg-biryani-3.jpg'],
  'egg fried rice': ['/images/dishes/egg-fried-rice.jpg', '/images/dishes/egg-fried-rice-2.jpg', '/images/dishes/egg-fried-rice-3.jpg'],
  'fish fry': ['/images/dishes/fish-fry.jpg', '/images/dishes/fish-fry-2.jpg', '/images/dishes/fish-fry-3.jpg'],
  'fruit custard': ['/images/dishes/fruit-custard.jpg', '/images/dishes/fruit-custard-2.jpg', '/images/dishes/fruit-custard-3.jpg'],
  'grilled chicken bowl': ['/images/dishes/grilled-chicken-bowl-2.jpg', '/images/dishes/grilled-chicken-bowl-3.jpg', '/images/dishes/grilled-chicken-bowl.jpg'],
  'gulab jamun': ['/images/dishes/gulab-jamun.jpg', '/images/dishes/gulab-jamun-2.jpg', '/images/dishes/gulab-jamun-3.jpg'],
  'hyderabadi chicken biryani': ['/images/dishes/hyderabadi-chicken-biryani.jpg', '/images/dishes/hyderabadi-chicken-biryani-2.jpg', '/images/dishes/hyderabadi-chicken-biryani-3.jpg'],
  'idli sambar': ['/images/dishes/idli-sambar.jpg', '/images/dishes/idli-sambar-2.jpg', '/images/dishes/idli-sambar-3.jpg'],
  'jeera rice': ['/images/dishes/jeera-rice.jpg', '/images/dishes/jeera-rice-3.jpg'],
  'kadai paneer': ['/images/dishes/kadai-paneer.jpg', '/images/dishes/kadai-paneer-2.jpg', '/images/dishes/kadai-paneer-3.jpg'],
  'kung pao chicken': ['/images/dishes/kung-pao-chicken.jpg', '/images/dishes/kung-pao-chicken-2.jpg', '/images/dishes/kung-pao-chicken-3.jpg'],
  'lemon rice': ['/images/dishes/lemon-rice.jpg', '/images/dishes/lemon-rice-2.jpg', '/images/dishes/lemon-rice-3.jpg'],
  'masala dosa': ['/images/dishes/masala-dosa.jpg', '/images/dishes/masala-dosa-2.jpg', '/images/dishes/masala-dosa-3.jpg'],
  'medu vada': ['/images/dishes/medu-vada.jpg', '/images/dishes/medu-vada-2.jpg', '/images/dishes/medu-vada-3.jpg'],
  'millet khichdi': ['/images/dishes/millet-khichdi.jpg'],
  'mutton biryani': ['/images/dishes/mutton-biryani.jpg', '/images/dishes/mutton-biryani-2.jpg', '/images/dishes/mutton-biryani-3.jpg'],
  'mysore masala dosa': ['/images/dishes/mysore-masala-dosa.jpg', '/images/dishes/mysore-masala-dosa-2.jpg', '/images/dishes/mysore-masala-dosa-3.jpg'],
  'paneer biryani': ['/images/dishes/paneer-biryani.jpg', '/images/dishes/paneer-biryani-2.jpg', '/images/dishes/paneer-biryani-3.jpg'],
  'paneer butter masala': ['/images/dishes/paneer-butter-masala.jpg', '/images/dishes/paneer-butter-masala-2.jpg', '/images/dishes/paneer-butter-masala-3.jpg'],
  'paneer tikka salad': ['/images/dishes/paneer-tikka-salad.jpg', '/images/dishes/paneer-tikka-salad-2.jpg', '/images/dishes/paneer-tikka-salad-3.jpg'],
  'pani puri': ['/images/dishes/pani-puri.jpg', '/images/dishes/pani-puri-2.jpg', '/images/dishes/pani-puri-3.jpg'],
  'pav bhaji': ['/images/dishes/pav-bhaji.jpg', '/images/dishes/pav-bhaji-2.jpg', '/images/dishes/pav-bhaji-3.jpg'],
  'peanut chikki': ['/images/dishes/peanut-chikki.jpg', '/images/dishes/peanut-chikki-2.jpg', '/images/dishes/peanut-chikki-3.jpg'],
  'prawn curry': ['/images/dishes/prawn-curry.jpg'],
  'quinoa salad': ['/images/dishes/quinoa-salad.jpg'],
  rasmalai: ['/images/dishes/rasmalai.jpg', '/images/dishes/rasmalai-2.jpg', '/images/dishes/rasmalai-3.jpg'],
  'rava upma': ['/images/dishes/rava-upma.jpg', '/images/dishes/rava-upma-2.jpg', '/images/dishes/rava-upma-3.jpg'],
  'rogan josh': ['/images/dishes/rogan-josh.jpg', '/images/dishes/rogan-josh-2.jpg', '/images/dishes/rogan-josh-3.jpg'],
  'schezwan fried rice': ['/images/dishes/schezwan-fried-rice.jpg', '/images/dishes/schezwan-fried-rice-2.jpg', '/images/dishes/schezwan-fried-rice-3.jpg'],
  'sprouts chaat': ['/images/dishes/sprouts-chaat.jpg', '/images/dishes/sprouts-chaat-2.jpg', '/images/dishes/sprouts-chaat-3.jpg'],
  'vada pav': ['/images/dishes/vada-pav.jpg', '/images/dishes/vada-pav-2.jpg', '/images/dishes/vada-pav-3.jpg'],
  'veg dum biryani': ['/images/dishes/veg-dum-biryani.jpg', '/images/dishes/veg-dum-biryani-2.jpg', '/images/dishes/veg-dum-biryani-3.jpg'],
  'veg hakka noodles': ['/images/dishes/veg-hakka-noodles.jpg', '/images/dishes/veg-hakka-noodles-2.jpg', '/images/dishes/veg-hakka-noodles-3.jpg'],
  'veg manchurian': ['/images/dishes/veg-manchurian.jpg', '/images/dishes/veg-manchurian-2.jpg', '/images/dishes/veg-manchurian-3.jpg'],
  'veg thali': ['/images/dishes/veg-thali.jpg', '/images/dishes/veg-thali-2.jpg', '/images/dishes/veg-thali-3.jpg'],
  'veg thali (coastal)': ['/images/dishes/veg-thali-coastal.jpg', '/images/dishes/veg-thali-coastal-2.jpg', '/images/dishes/veg-thali-coastal-3.jpg'],
}

export interface DishCategoryFallback {
  category: string
  icon: string
  label: string
  bg: string
  fg: string
  accent: string
}

/**
 * Deterministic category-specific fallback metadata (used when a dish has no image
 * or its image fails to load). Styled strictly with Twiggy's forest/orange/ivory palette.
 */
export function getDishCategoryMeta(name: string): DishCategoryFallback {
  const n = name.toLowerCase()
  if (
    n.includes('custard') ||
    n.includes('jamun') ||
    n.includes('rasmalai') ||
    n.includes('brownie') ||
    n.includes('chikki') ||
    n.includes('kheer') ||
    n.includes('halwa') ||
    n.includes('cake') ||
    n.includes('ice cream')
  ) {
    return {
      category: 'dessert',
      icon: 'icecream',
      label: 'Dessert',
      bg: '#FBF1E8',
      fg: '#B54B14',
      accent: '#F47A38',
    }
  }
  if (n.includes('biryani') || n.includes('pulao') || (n.includes('rice') && !n.includes('fried rice'))) {
    return {
      category: 'biryani',
      icon: 'rice_bowl',
      label: 'Biryani & Rice',
      bg: '#F3EFE6',
      fg: '#174D3A',
      accent: '#D99A36',
    }
  }
  if (
    n.includes('dosa') ||
    n.includes('idli') ||
    n.includes('vada') ||
    n.includes('upma') ||
    n.includes('uttapam') ||
    n.includes('sambar')
  ) {
    return {
      category: 'south_indian',
      icon: 'breakfast_dining',
      label: 'South Indian',
      bg: '#EBF4EE',
      fg: '#174D3A',
      accent: '#26834A',
    }
  }
  if (
    n.includes('noodle') ||
    n.includes('manchurian') ||
    n.includes('chilli') ||
    n.includes('kung pao') ||
    n.includes('schezwan') ||
    n.includes('fried rice') ||
    n.includes('momos')
  ) {
    return {
      category: 'chinese',
      icon: 'ramen_dining',
      label: 'Asian & Wok',
      bg: '#FBF4E6',
      fg: '#9A5B13',
      accent: '#F47A38',
    }
  }
  if (
    n.includes('chaat') ||
    n.includes('puri') ||
    n.includes('pav') ||
    n.includes('dabeli') ||
    n.includes('roll') ||
    n.includes('samosa') ||
    n.includes('bhel') ||
    n.includes('chole') ||
    n.includes('bhature')
  ) {
    return {
      category: 'street_food',
      icon: 'fastfood',
      label: 'Street Food',
      bg: '#FFF0E6',
      fg: '#B54B14',
      accent: '#F47A38',
    }
  }
  if (
    n.includes('salad') ||
    n.includes('bowl') ||
    n.includes('quinoa') ||
    n.includes('khichdi') ||
    n.includes('millet') ||
    n.includes('sprouts')
  ) {
    return {
      category: 'healthy',
      icon: 'eco',
      label: 'Healthy Bowl',
      bg: '#EBF4EE',
      fg: '#174D3A',
      accent: '#26834A',
    }
  }
  if (n.includes('prawn') || n.includes('fish') || n.includes('crab')) {
    return {
      category: 'seafood',
      icon: 'set_meal',
      label: 'Seafood',
      bg: '#E7F0EC',
      fg: '#103D2D',
      accent: '#174D3A',
    }
  }
  return {
    category: 'indian',
    icon: 'restaurant',
    label: 'Kitchen Special',
    bg: '#F3EFE6',
    fg: '#174D3A',
    accent: '#F47A38',
  }
}

/**
 * Priority-based per-dish image resolver:
 * 1. Actual `image_url` provided by that dish's own dataset/API record (if valid).
 * 2. Dish-specific verified local photo mapping (keyed by exact dish name or base family).
 *    Returns `null` when no dish-specific photo exists so the card renders a clean
 *    category-specific fallback (never another dish's image or a random curry URL).
 */
export function resolveDishImage(
  dish: { id: string; name: string; image_url?: string | null },
  variantIndex?: number
): string | null {
  const rawUrl = typeof dish.image_url === 'string' ? dish.image_url.trim() : ''
  if (rawUrl && (rawUrl.startsWith('https://') || rawUrl.startsWith('http://') || rawUrl.startsWith('/'))) {
    return rawUrl
  }

  const full = dish.name.trim().toLowerCase()
  const base = full.replace(/\s*\([^)]*\)\s*$/, '').trim()
  const pool = EXACT_DISH_IMAGE_POOLS[full] || EXACT_DISH_IMAGE_POOLS[base]
  if (!pool || pool.length === 0) {
    return null
  }
  if (pool.length === 1) {
    return pool[0]
  }
  // When multiple verified distinct photos exist for the same dish, cycle cleanly per card.
  const idx = variantIndex !== undefined ? variantIndex % pool.length : hashKey(dish.id) % pool.length
  return pool[idx]
}

export function getDishImage(name: string, id: string, variantIndex?: number): string | null {
  return resolveDishImage({ id, name }, variantIndex)
}

export function getRestaurantImage(cuisine: string, id: string): string {
  const pool = CUISINE_IMAGES[cuisine.toLowerCase()] || DEFAULT_IMAGES
  return pool[hashKey(id) % pool.length]
}

export function spiceLabel(level: number): string {
  if (level >= 4) return 'Hot'
  if (level >= 3) return 'Spicy'
  if (level >= 1) return 'Mild'
  return 'No spice'
}

export function extractPromptTags(text: string): string[] {
  const lower = text.toLowerCase()
  const tags: string[] = []
  if (lower.includes('spicy') || lower.includes('hot')) tags.push('Spicy')
  const budgetMatch = text.match(/(?:under|below|max|₹|rs\.?)\s*(\d{2,4})/i)
  if (budgetMatch) tags.push(`Under ₹${budgetMatch[1]}`)
  if (lower.includes('jain')) tags.push('Jain')
  else if (lower.includes('veg')) tags.push('Vegetarian')
  const etaMatch = lower.match(/(\d{1,2})\s*min/)
  if (etaMatch) tags.push(`≤ ${etaMatch[1]} mins`)
  return tags.slice(0, 5)
}
