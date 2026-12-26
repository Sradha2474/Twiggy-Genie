export type DietType = 'jain' | 'veg' | 'eggetarian' | 'nonveg'

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED'

export interface UserProfile {
  id: string
  email: string
  full_name: string
  diet: DietType
  allergens: string[]
  city: string
  delivery_address: string
  lat: number
  lng: number
  default_budget_inr: number | null
  is_eval_user: boolean
}

export interface DemoUserSummary {
  email: string
  full_name: string
  diet: DietType
  allergens: string[]
  city: string
  default_budget_inr: number
}

export interface Restaurant {
  id: string
  name: string
  city: string
  cuisine: string
  description: string
  lat: number
  lng: number
  rating: number
  open_hours: string
  is_open: boolean
  price_band: number
  distance_km: number | null
  estimated_eta_minutes: number | null
}

export interface AllergenState {
  status: 'contains' | 'may_contain' | 'not_listed' | 'cross_contact_unverified'
  listed_allergens: string[]
  may_contain: string[]
  conflicts: string[]
  cross_contact_verified: boolean
  note: string
}

export interface Dish {
  id: string
  restaurant_id: string
  restaurant_name: string
  restaurant_is_open: boolean
  name: string
  veg_type: 'veg' | 'egg' | 'nonveg'
  jain_friendly: boolean
  spice_level: number
  allergens: string[]
  price_inr: number
  prep_minutes: number
  rating: number
  distance_km: number | null
  eta_minutes: number | null
  diet_compatible: boolean
  allergen_conflicts: string[]
  cross_contact_verified: boolean
  allergen_state?: AllergenState
  image_url?: string | null
}

export interface CartItem {
  dish_id: string
  name: string
  veg_type: 'veg' | 'egg' | 'nonveg'
  jain_friendly: boolean
  spice_level: number
  allergens: string[]
  unit_price_inr: number
  quantity: number
  line_total_inr: number
  prep_minutes: number
  cross_contact_verified: boolean
}

export interface Cart {
  restaurant_id: string | null
  restaurant_name: string | null
  restaurant_is_open: boolean | null
  distance_km: number | null
  eta_minutes: number | null
  items: CartItem[]
  item_count: number
  subtotal_inr: number
  delivery_fee_inr: number
  tax_inr: number
  total_inr: number
  budget_target_inr: number | null
  requires_high_value_confirm: boolean
  allergen_disclaimer: string
}

export interface OrderPreview {
  confirmation_id: string
  restaurant_id: string
  restaurant_name: string
  delivery_address: string
  items: CartItem[]
  subtotal_inr: number
  delivery_fee_inr: number
  tax_inr: number
  total_inr: number
  eta_minutes: number
  distance_km: number
  requires_high_value_confirm: boolean
  high_value_threshold_inr: number
  expires_at: string
  allergen_disclaimer: string
}

export interface OrderItem {
  dish_id: string
  dish_name: string
  unit_price_inr: number
  quantity: number
  line_total_inr: number
}

export interface OrderEvent {
  status: OrderStatus
  note: string
  created_at: string
}

export interface Order {
  id: string
  restaurant_id: string
  restaurant_name: string
  status: OrderStatus
  delivery_address: string
  items: OrderItem[]
  subtotal_inr: number
  delivery_fee_inr: number
  tax_inr: number
  total_inr: number
  eta_minutes: number
  can_cancel: boolean
  events: OrderEvent[]
  created_at: string
  updated_at: string
}

export interface ToolTraceStep {
  execution_id?: string
  tool_name: string
  arguments?: Record<string, unknown>
  duration_ms?: number
  is_error?: boolean
  status: 'running' | 'completed' | 'error'
  summary?: string
  result?: unknown
}

export interface ChatTurn {
  id: string
  role: 'user' | 'assistant'
  content: string
  tags?: string[]
  toolTrace?: ToolTraceStep[]
  recommendations?: Dish[]
  preview?: OrderPreview | null
  order?: Order | null
  streaming?: boolean
  errorMessage?: string
  metrics?: {
    model: string
    tool_calls: number
    latency_ms: number
    estimated_cost_usd: number
  }
}

export interface RestaurantMismatchError {
  current_restaurant_id: string
  current_restaurant_name: string
  new_restaurant_id: string
  new_restaurant_name: string
  new_dish_id: string
  new_quantity: number
}

export interface ConversationThread {
  id: string
  title: string
  turns: ChatTurn[]
  updatedAt: number
}

export type ActiveView = 'chat' | 'explore' | 'playground' | 'groups' | 'saved' | 'orders'

export interface SuggestedPrompt {
  type: string
  label: string
  prompt: string
  icon: string
  color: string
  bg: string
}

export interface SuggestedPromptsResponse {
  city: string
  supported: boolean
  prompts: SuggestedPrompt[]
  note: string
}

export interface PlaygroundScenario {
  id: string
  category: string
  title: string
  prompt: string
  expected: string
  record_ref: string
}

export interface PlaygroundResponse {
  city: string
  scenarios: PlaygroundScenario[]
}

export interface MenuFamily {
  name: string
  cuisine: string
  min_price_inr: number
  max_price_inr: number
  veg_types: string[]
  jain_friendly: boolean
  min_spice: number
  max_spice: number
  open_count: number
  sample_dish_id: string
}

export interface MenuFamiliesResponse {
  city: string
  open_restaurants: number
  cuisines: Array<{ name: string; dish_count: number }>
  dish_families: MenuFamily[]
  allergen_disclaimer: string
}

export interface ClassifiedSearchResult {
  query: string
  normalized_query: string
  match_status: 'exact' | 'similar' | 'unavailable'
  message: string
  exact_matches: Dish[]
  similar_alternatives: Dish[]
  allergen_disclaimer: string
}

export interface DatasetCoverage {
  total_restaurants: number
  open_restaurants: number
  closed_restaurants: number
  total_dishes: number
  unique_dish_names: number
  base_dish_families: number
  top_dish_families: Array<{ name: string; count: number }>
  price_range_inr: { min: number; max: number }
  prep_minutes_values: number[]
  spice_levels: Record<string, number>
  veg_types: Record<string, number>
  jain_friendly_count: number
  allergen_tag_counts: Record<string, number>
  empty_allergen_list_count: number
  cities: Record<
    string,
    {
      open_restaurants: number
      closed_restaurants: number
      cuisines: Record<string, number>
      dish_count: number
    }
  >
  allergen_disclaimer: string
}

export interface GroupOrderItem {
  id: string
  participant_name: string
  dish_id: string
  dish_name: string
  veg_type: 'veg' | 'egg' | 'nonveg'
  allergens: string[]
  unit_price_inr: number
  quantity: number
  line_total_inr: number
}

export interface GroupOrder {
  id: string
  share_code: string
  title: string
  status: 'OPEN' | 'LOCKED' | 'ORDERED' | 'CANCELLED'
  host_user_id: string
  host_name: string
  restaurant_id: string
  restaurant_name: string
  restaurant_city: string
  restaurant_cuisine: string
  restaurant_is_open: boolean
  items: GroupOrderItem[]
  item_count: number
  participants: Array<{ name: string; subtotal_inr: number }>
  subtotal_inr: number
  delivery_fee_inr: number
  tax_inr: number
  total_inr: number
  eta_minutes: number | null
  requires_high_value_confirm: boolean
  created_at: string
}
