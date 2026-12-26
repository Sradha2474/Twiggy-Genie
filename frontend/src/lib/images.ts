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
    'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=700&q=80',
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

export function getDishImage(name: string, id: string): string {
  const n = name.toLowerCase()
  let key = ''
  if (n.includes('dosa') || n.includes('idli') || n.includes('vada') || n.includes('upma') || n.includes('uttapam')) {
    key = 'south indian'
  } else if (n.includes('biryani') || n.includes('pulao') || n.includes('rice')) {
    key = 'biryani'
  } else if (n.includes('noodle') || n.includes('manchurian') || n.includes('momos') || n.includes('chilli')) {
    key = 'chinese'
  } else if (n.includes('chaat') || n.includes('samosa') || n.includes('pav') || n.includes('roll') || n.includes('pani puri')) {
    key = 'street food'
  } else if (n.includes('salad') || n.includes('bowl') || n.includes('quinoa') || n.includes('oats')) {
    key = 'healthy'
  } else if (n.includes('jamun') || n.includes('kheer') || n.includes('halwa') || n.includes('cake') || n.includes('brownie') || n.includes('lassi') || n.includes('ice cream')) {
    key = 'desserts'
  } else if (n.includes('prawn') || n.includes('fish') || n.includes('crab')) {
    key = 'seafood'
  } else if (n.includes('paneer') || n.includes('tikka') || n.includes('dal') || n.includes('paratha') || n.includes('naan') || n.includes('curry')) {
    key = 'north indian'
  }
  const pool = CUISINE_IMAGES[key] || DEFAULT_IMAGES
  return pool[hashKey(id) % pool.length]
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
