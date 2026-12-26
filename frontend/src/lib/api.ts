import type {
  Cart,
  ClassifiedSearchResult,
  DatasetCoverage,
  DemoUserSummary,
  DietType,
  Dish,
  GroupOrder,
  MenuFamiliesResponse,
  Order,
  OrderPreview,
  PlaygroundResponse,
  Restaurant,
  SuggestedPromptsResponse,
  UserProfile,
} from '../types'

export class ApiError extends Error {
  code: string
  status: number
  details: Record<string, unknown>

  constructor(code: string, message: string, status: number, details: Record<string, unknown> = {}) {
    super(message)
    this.code = code
    this.status = status
    this.details = details
  }
}

const TOKEN_KEY = 'twiggy_jwt_token'
const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '').replace(
  /\/+$/,
  ''
)

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

async function request<T>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const headers = new Headers(options.headers || {})
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json')
  }
  const activeToken = token !== undefined ? token : getStoredToken()
  if (activeToken) {
    headers.set('Authorization', `Bearer ${activeToken}`)
  }

  const resp = await fetch(`${API_BASE}${path}`, { ...options, headers })
  const text = await resp.text()
  let parsed: unknown = null
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = { raw: text }
    }
  }

  if (!resp.ok) {
    const errObj =
      parsed && typeof parsed === 'object' && 'error' in parsed
        ? (parsed as { error: { code?: string; message?: string; details?: Record<string, unknown> } }).error
        : null
    throw new ApiError(
      errObj?.code || `HTTP_${resp.status}`,
      errObj?.message || `Request failed (${resp.status})`,
      resp.status,
      errObj?.details || {}
    )
  }

  return parsed as T
}

export const api = {
  /** Lightweight unauthenticated health ping used to wake sleeping Render instances. */
  wakeHealth: async (timeoutMs = 8000): Promise<boolean> => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const resp = await fetch(`${API_BASE}/health`, {
        method: 'GET',
        signal: controller.signal,
        cache: 'no-store',
      })
      return resp.ok
    } catch {
      return false
    } finally {
      clearTimeout(timer)
    }
  },

  demoUsers: () => request<{ demo_users: DemoUserSummary[] }>('/api/auth/demo-users', {}, null),

  login: (email: string, password: string) =>
    request<{ token: string; user: UserProfile }>(
      '/api/auth/login',
      { method: 'POST', body: JSON.stringify({ email, password }) },
      null
    ),

  register: (payload: {
    email: string
    password: string
    full_name: string
    diet: DietType
    allergens: string[]
    city: string
    delivery_address: string
    default_budget_inr: number
  }) =>
    request<{ token: string; user: UserProfile }>(
      '/api/auth/register',
      { method: 'POST', body: JSON.stringify(payload) },
      null
    ),

  createEvalToken: (profile: {
    diet: DietType
    allergens: string[]
    city: string
    budget: number
  }) =>
    request<{ token: string }>(
      '/api/eval/token',
      { method: 'POST', body: JSON.stringify(profile) },
      null
    ),

  me: (token?: string) => request<UserProfile>('/api/auth/me', {}, token),

  updateProfile: (payload: Partial<Pick<UserProfile, 'full_name' | 'diet' | 'allergens' | 'city' | 'delivery_address' | 'default_budget_inr'>>) =>
    request<UserProfile>('/api/auth/me', { method: 'PATCH', body: JSON.stringify(payload) }),

  searchRestaurants: (params: {
    city?: string
    cuisine?: string
    query?: string
    open_only?: boolean
    limit?: number
  }) => {
    const qs = new URLSearchParams()
    if (params.city) qs.set('city', params.city)
    if (params.cuisine && params.cuisine !== 'All') qs.set('cuisine', params.cuisine)
    if (params.query) qs.set('query', params.query)
    if (params.open_only) qs.set('open_only', 'true')
    qs.set('limit', String(params.limit ?? 30))
    return request<{ restaurants: Restaurant[]; total: number; allergen_disclaimer: string }>(
      `/api/restaurants?${qs.toString()}`
    )
  },

  getMenu: (restaurantId: string, respectProfile = true) =>
    request<{ restaurant: Restaurant; dishes: Dish[]; total_dishes: number; allergen_disclaimer: string }>(
      `/api/restaurants/${encodeURIComponent(restaurantId)}/menu?respect_profile=${respectProfile}`
    ),

  getCart: () => request<Cart>('/api/cart'),

  addToCart: (dishId: string, quantity = 1, replaceCart = false) =>
    request<Cart>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ dish_id: dishId, quantity, replace_cart: replaceCart }),
    }),

  updateCartItem: (dishId: string, quantity: number) =>
    request<Cart>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),

  clearCart: () => request<Cart>('/api/cart', { method: 'DELETE' }),

  previewOrder: (deliveryAddress?: string) =>
    request<OrderPreview>('/api/orders/preview', {
      method: 'POST',
      body: JSON.stringify({ delivery_address: deliveryAddress || null }),
    }),

  placeOrder: (confirmationId: string, highValueConfirmed = false, idempotencyKey?: string) =>
    request<Order>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({
        confirmation_id: confirmationId,
        idempotency_key: idempotencyKey || confirmationId,
        high_value_confirmed: highValueConfirmed,
      }),
    }),

  listOrders: () => request<Order[]>('/api/orders'),

  advanceOrderStatus: (orderId: string) =>
    request<Order>(`/api/orders/${encodeURIComponent(orderId)}/advance-status`, {
      method: 'POST',
    }),

  cancelOrder: (orderId: string, reason = 'Cancelled by user') =>
    request<Order>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  createGroup: (restaurantId: string, title = 'Team Order', seedFromCart = true) =>
    request<GroupOrder>('/api/groups', {
      method: 'POST',
      body: JSON.stringify({ restaurant_id: restaurantId, title, seed_from_cart: seedFromCart }),
    }),

  listGroups: () => request<GroupOrder[]>('/api/groups'),

  getGroup: (shareCode: string) =>
    request<GroupOrder>(`/api/groups/${encodeURIComponent(shareCode)}`, {}, null),

  addGroupItem: (shareCode: string, participantName: string, dishId: string, quantity = 1) =>
    request<GroupOrder>(
      `/api/groups/${encodeURIComponent(shareCode)}/items`,
      {
        method: 'POST',
        body: JSON.stringify({ participant_name: participantName, dish_id: dishId, quantity }),
      },
      null
    ),

  removeGroupItem: (shareCode: string, itemId: string) =>
    request<GroupOrder>(
      `/api/groups/${encodeURIComponent(shareCode)}/items/${encodeURIComponent(itemId)}`,
      { method: 'DELETE' },
      null
    ),

  importGroupToCart: (shareCode: string) =>
    request<Cart>(`/api/groups/${encodeURIComponent(shareCode)}/import-to-cart`, {
      method: 'POST',
    }),

  lockGroup: (shareCode: string) =>
    request<GroupOrder>(`/api/groups/${encodeURIComponent(shareCode)}/lock`, {
      method: 'POST',
    }),

  getCoverage: () => request<DatasetCoverage>('/api/discovery/coverage', {}, null),

  getSuggestions: () => request<SuggestedPromptsResponse>('/api/discovery/suggestions'),

  getPlayground: () => request<PlaygroundResponse>('/api/discovery/playground'),

  getMenuFamilies: () => request<MenuFamiliesResponse>('/api/discovery/menu-families'),

  searchClassified: (params: {
    query: string
    max_price_inr?: number
    diet?: string
    max_eta_minutes?: number
    open_only?: boolean
  }) => {
    const qs = new URLSearchParams()
    qs.set('query', params.query)
    if (params.max_price_inr != null) qs.set('max_price_inr', String(params.max_price_inr))
    if (params.diet && params.diet !== 'all') qs.set('diet', params.diet)
    if (params.max_eta_minutes != null) qs.set('max_eta_minutes', String(params.max_eta_minutes))
    if (params.open_only !== undefined) qs.set('open_only', String(params.open_only))
    return request<ClassifiedSearchResult>(`/api/discovery/search-classified?${qs.toString()}`)
  },
}

export interface StreamCallbacks {
  onToolStart: (ev: {
    execution_id?: string
    tool_name: string
    arguments: Record<string, unknown>
  }) => void
  onToolEnd: (ev: {
    execution_id?: string
    tool_name: string
    duration_ms: number
    is_error: boolean
    summary: string
    result: unknown
  }) => void
  onToken: (text: string) => void
  onDone: (ev: {
    reply: string
    recommendations: Dish[]
    cart: Cart | null
    preview: OrderPreview | null
    order: Order | null
    metrics: {
      model: string
      tool_calls: number
      latency_ms: number
      estimated_cost_usd: number
    }
  }) => void
  onError: (ev: { code: string; message: string }) => void
}

export async function streamGenieChat(
  message: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  callbacks: StreamCallbacks
): Promise<void> {
  const token = getStoredToken()
  if (!token) {
    callbacks.onError({ code: 'UNAUTHORIZED', message: 'Please sign in first.' })
    return
  }

  const resp = await fetch(`${API_BASE}/api/chat/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ message, history }),
  })

  if (!resp.ok || !resp.body) {
    callbacks.onError({ code: `HTTP_${resp.status}`, message: 'Could not reach Genie right now.' })
    return
  }

  const reader = resp.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })

    const blocks = buffer.split('\n\n')
    buffer = blocks.pop() || ''

    for (const block of blocks) {
      let eventType = 'message'
      let dataLine = ''
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) eventType = line.slice(6).trim()
        else if (line.startsWith('data:')) dataLine += line.slice(5).trim()
      }
      if (!dataLine) continue
      try {
        const data = JSON.parse(dataLine)
        if (eventType === 'tool_start') callbacks.onToolStart(data)
        else if (eventType === 'tool_end') callbacks.onToolEnd(data)
        else if (eventType === 'token') callbacks.onToken(data.text || '')
        else if (eventType === 'done') callbacks.onDone(data)
        else if (eventType === 'error') callbacks.onError(data)
      } catch {
        // Ignore malformed SSE chunk cleanly
      }
    }
  }
}
