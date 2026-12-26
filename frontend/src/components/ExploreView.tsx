import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { getRestaurantImage } from '../lib/images'
import type {
  ClassifiedSearchResult,
  Dish,
  MenuFamiliesResponse,
  Restaurant,
} from '../types'
import { DishCard } from './DishCard'

interface Props {
  city: string
  userAllergens: string[]
  cartQtyByDish: Record<string, number>
  savedIds: Set<string>
  initialTab?: 'restaurants' | 'menu'
  onAddDish: (dish: Dish) => void
  onUpdateQty: (dishId: string, qty: number) => void
  onToggleSave: (dish: Dish) => void
  onAskGenieAboutRestaurant: (restaurant: Restaurant) => void
  onAskGeniePrompt?: (prompt: string) => void
}

const CUISINES = [
  'All',
  'South Indian',
  'North Indian',
  'Biryani',
  'Chinese',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood',
]

export function ExploreView({
  city,
  userAllergens,
  cartQtyByDish,
  savedIds,
  initialTab = 'restaurants',
  onAddDish,
  onUpdateQty,
  onToggleSave,
  onAskGenieAboutRestaurant,
  onAskGeniePrompt,
}: Props) {
  const [tab, setTab] = useState<'restaurants' | 'menu'>(initialTab)
  const [query, setQuery] = useState('')
  const [cuisine, setCuisine] = useState('All')
  const [restaurants, setRestaurants] = useState<Restaurant[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedRest, setSelectedRest] = useState<Restaurant | null>(null)
  const [menuDishes, setMenuDishes] = useState<Dish[]>([])
  const [menuLoading, setMenuLoading] = useState(false)

  // Explore Menu state (100% dataset-driven)
  const [families, setFamilies] = useState<MenuFamiliesResponse | null>(null)
  const [familiesLoading, setFamiliesLoading] = useState(false)
  const [menuQuery, setMenuQuery] = useState('')
  const [maxPrice, setMaxPrice] = useState<string>('')
  const [dietFilter, setDietFilter] = useState<string>('all')
  const [classified, setClassified] = useState<ClassifiedSearchResult | null>(null)
  const [searchingMenu, setSearchingMenu] = useState(false)

  useEffect(() => {
    setTab(initialTab)
  }, [initialTab])

  useEffect(() => {
    if (tab !== 'menu') return
    let active = true
    setFamiliesLoading(true)
    api
      .getMenuFamilies()
      .then((res) => {
        if (active) setFamilies(res)
      })
      .catch(() => {
        if (active) setFamilies(null)
      })
      .finally(() => {
        if (active) setFamiliesLoading(false)
      })
    return () => {
      active = false
    }
  }, [tab, city])

  const runClassifiedSearch = async (rawQuery?: string) => {
    const q = (rawQuery ?? menuQuery).trim()
    if (!q) {
      setClassified(null)
      return
    }
    setMenuQuery(q)
    setSearchingMenu(true)
    try {
      const priceNum = maxPrice.trim() ? Number(maxPrice) : undefined
      const res = await api.searchClassified({
        query: q,
        max_price_inr: priceNum && Number.isFinite(priceNum) && priceNum > 0 ? priceNum : undefined,
        diet: dietFilter !== 'all' ? dietFilter : undefined,
        open_only: true,
      })
      setClassified(res)
    } catch {
      setClassified(null)
    } finally {
      setSearchingMenu(false)
    }
  }

  useEffect(() => {
    let active = true
    setLoading(true)
    const timer = setTimeout(() => {
      api
        .searchRestaurants({ city, cuisine, query: query || undefined, limit: 40 })
        .then((res) => {
          if (active) setRestaurants(res.restaurants)
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoading(false)
        })
    }, 150)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [city, cuisine, query])

  const openMenu = async (rest: Restaurant) => {
    setSelectedRest(rest)
    setMenuLoading(true)
    try {
      const res = await api.getMenu(rest.id, true)
      setMenuDishes(res.dishes)
    } catch {
      setMenuDishes([])
    } finally {
      setMenuLoading(false)
    }
  }

  if (selectedRest) {
    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => setSelectedRest(null)}
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#174D3A] hover:underline cursor-pointer"
        >
          <span className="material-symbols-outlined text-[18px]">arrow_back</span>
          Back to kitchens in {city}
        </button>

        <div className="bg-white border border-[#E8E6DF] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-display font-bold text-[22px] text-[#202522]">
                {selectedRest.name}
              </h1>
              <span className="bg-[#E7F0EC] text-[#113A2B] text-[12px] font-semibold px-2.5 py-0.5 rounded-full">
                {selectedRest.rating.toFixed(1)} ★
              </span>
              {!selectedRest.is_open && (
                <span className="bg-[#FFF0E6] text-[#8A360B] text-[12px] font-semibold px-2.5 py-0.5 rounded-full">
                  Closed
                </span>
              )}
            </div>
            <p className="text-[13px] text-[#5A615C] mt-1">
              {selectedRest.cuisine} • {selectedRest.open_hours}
              {selectedRest.estimated_eta_minutes != null
                ? ` • Est. ${selectedRest.estimated_eta_minutes} mins`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onAskGenieAboutRestaurant(selectedRest)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#174D3A] text-white text-[13px] font-semibold cursor-pointer hover:bg-[#113A2B]"
          >
            <span className="material-symbols-outlined text-[16px]">auto_awesome</span>
            Ask Genie
          </button>
        </div>

        {menuLoading ? (
          <p className="text-[13.5px] text-[#777D78]">Loading profile-safe menu…</p>
        ) : menuDishes.length === 0 ? (
          <div className="bg-white border border-[#E8E6DF] rounded-2xl p-8 text-center">
            <p className="text-[14px] text-[#5A615C]">
              No dishes at {selectedRest.name} match your dietary & allergen profile.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {menuDishes.map((dish, idx) => (
              <DishCard
                key={dish.id}
                dish={dish}
                variantIndex={idx}
                quantityInCart={cartQtyByDish[dish.id] || 0}
                isSaved={savedIds.has(dish.id)}
                userAllergens={userAllergens}
                onAdd={onAddDish}
                onUpdateQty={onUpdateQty}
                onToggleSave={onToggleSave}
              />
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-[22px] text-[#202522]">
            {tab === 'restaurants' ? 'Explore restaurants' : 'Explore menu'}
          </h1>
          <p className="text-[13.5px] text-[#5A615C] mt-1">
            {tab === 'restaurants'
              ? `Kitchens delivering in ${city}. Filtered honestly against dataset allergen tags (cross-contact unverified).`
              : `Actual dish families and cuisines available in ${city}'s seeded dataset.`}
          </p>
        </div>
        <div className="inline-flex bg-[#F2F0E9] p-1 rounded-xl border border-[#EAE7DF]">
          <button
            type="button"
            onClick={() => setTab('restaurants')}
            className={`px-3.5 py-1.5 rounded-lg text-[12.5px] font-semibold transition-colors cursor-pointer ${
              tab === 'restaurants'
                ? 'bg-[#174D3A] text-white shadow-xs'
                : 'text-[#5A615C] hover:text-[#202722]'
            }`}
          >
            Restaurants
          </button>
          <button
            type="button"
            onClick={() => setTab('menu')}
            className={`px-3.5 py-1.5 rounded-lg text-[12.5px] font-semibold transition-colors cursor-pointer ${
              tab === 'menu'
                ? 'bg-[#174D3A] text-white shadow-xs'
                : 'text-[#5A615C] hover:text-[#202722]'
            }`}
          >
            Explore Menu
          </button>
        </div>
      </div>

      {tab === 'menu' ? (
        <div className="space-y-5 pb-6">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              runClassifiedSearch()
            }}
            className="bg-white border border-[#EAE7DF] rounded-2xl p-4 flex flex-wrap items-center gap-3"
          >
            <div className="relative flex-1 min-w-[200px]">
              <span className="material-symbols-outlined text-[#777D78] absolute left-3 top-1/2 -translate-y-1/2 text-[19px]">
                search
              </span>
              <input
                value={menuQuery}
                onChange={(e) => setMenuQuery(e.target.value)}
                placeholder="Search any dish (handles typos like 'huka' or 'daal')…"
                className="w-full bg-[#FAF8F3] border border-[#EAE7DF] rounded-xl pl-10 pr-3 py-2.5 text-[13.5px] focus:outline-none focus:border-[#174D3A]"
              />
            </div>
            <input
              type="number"
              min={50}
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="Max ₹"
              className="w-24 bg-[#FAF8F3] border border-[#EAE7DF] rounded-xl px-3 py-2.5 text-[13px] focus:outline-none focus:border-[#174D3A]"
            />
            <select
              value={dietFilter}
              onChange={(e) => setDietFilter(e.target.value)}
              aria-label="Filter by diet"
              className="bg-[#FAF8F3] border border-[#EAE7DF] rounded-xl px-3 py-2.5 text-[13px] focus:outline-none focus:border-[#174D3A]"
            >
              <option value="all">Profile diet</option>
              <option value="jain">Jain-friendly</option>
              <option value="veg">Veg</option>
              <option value="eggetarian">Eggetarian</option>
              <option value="nonveg">All (Non-veg)</option>
            </select>
            <button
              type="submit"
              disabled={searchingMenu || !menuQuery.trim()}
              className="px-4 py-2.5 rounded-xl bg-[#174D3A] hover:bg-[#103D2D] disabled:opacity-60 text-white text-[13px] font-semibold cursor-pointer"
            >
              {searchingMenu ? 'Searching…' : 'Search'}
            </button>
          </form>

          {classified && (
            <div className="space-y-3">
              <div
                className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                  classified.match_status === 'exact'
                    ? 'bg-[#EEF5F0] border-[#D4E4DA] text-[#103D2D]'
                    : classified.match_status === 'similar'
                    ? 'bg-[#FBF4E6] border-[#D99A36]/30 text-[#7A5413]'
                    : 'bg-[#FBECEB] border-[#C84B45]/25 text-[#9B2F2A]'
                }`}
              >
                <div className="space-y-0.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider">
                    {classified.match_status === 'exact'
                      ? 'Exact match'
                      : classified.match_status === 'similar'
                      ? 'Similar alternatives (exact dish not found)'
                      : 'Unavailable in current catalog'}
                  </p>
                  <p className="text-[13.5px] font-medium">{classified.message}</p>
                  {classified.normalized_query !== classified.query.trim().toLowerCase() && (
                    <p className="text-[11.5px] opacity-80">
                      Normalized query: &ldquo;{classified.normalized_query}&rdquo;
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setClassified(null)}
                  className="text-[12px] font-semibold underline cursor-pointer"
                >
                  Clear
                </button>
              </div>

              {(classified.exact_matches.length > 0 ||
                classified.similar_alternatives.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {(classified.exact_matches.length > 0
                    ? classified.exact_matches
                    : classified.similar_alternatives
                  ).map((dish, idx) => (
                    <DishCard
                      key={dish.id}
                      dish={dish}
                      variantIndex={idx}
                      quantityInCart={cartQtyByDish[dish.id] || 0}
                      isSaved={savedIds.has(dish.id)}
                      userAllergens={userAllergens}
                      onAdd={onAddDish}
                      onUpdateQty={onUpdateQty}
                      onToggleSave={onToggleSave}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {familiesLoading ? (
            <p className="text-[13.5px] text-[#777D78]">Loading actual dish families for {city}…</p>
          ) : !families || families.dish_families.length === 0 ? (
            <div className="bg-white border border-[#EAE7DF] rounded-2xl p-8 text-center space-y-1.5">
              <span className="material-symbols-outlined text-[#174D3A] text-[30px]">location_off</span>
              <p className="font-display font-bold text-[15px] text-[#202722]">
                No menu families in {city} yet
              </p>
              <p className="text-[13px] text-[#777D78]">
                Switch to Bengaluru, Mumbai, Delhi, Hyderabad, Chennai or Pune to browse real dishes.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {families.cuisines.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => {
                      setTab('restaurants')
                      setCuisine(c.name)
                    }}
                    className="px-3 py-1.5 rounded-full bg-white border border-[#EAE7DF] hover:border-[#174D3A] text-[12px] font-medium text-[#202722] cursor-pointer"
                  >
                    {c.name}{' '}
                    <span className="text-[#777D78] tabular-nums">({c.dish_count})</span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {families.dish_families.map((fam) => (
                  <div
                    key={fam.name}
                    className="bg-white border border-[#EAE7DF] rounded-2xl p-4 flex flex-col gap-2 hover:border-[#174D3A]/40 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display font-bold text-[14.5px] text-[#202722]">
                          {fam.name}
                        </h3>
                        <p className="text-[11.5px] text-[#777D78]">
                          {fam.cuisine} • {fam.open_count} open option
                          {fam.open_count === 1 ? '' : 's'}
                        </p>
                      </div>
                      <span className="text-[12px] font-semibold text-[#103D2D] tabular-nums shrink-0">
                        ₹{fam.min_price_inr}
                        {fam.max_price_inr > fam.min_price_inr ? `–${fam.max_price_inr}` : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[10.5px]">
                      {fam.veg_types.map((vt) => (
                        <span
                          key={vt}
                          className="px-2 py-0.5 rounded-full bg-[#F3EFE6] text-[#5A615C] capitalize font-medium"
                        >
                          {vt}
                        </span>
                      ))}
                      {fam.jain_friendly && (
                        <span className="px-2 py-0.5 rounded-full bg-[#EBF4EE] text-[#26834A] font-semibold">
                          Jain
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-full bg-[#FFF0E6] text-[#B54B14] font-medium">
                        Spice {fam.min_spice}–{fam.max_spice}
                      </span>
                    </div>
                    <div className="pt-2 mt-auto border-t border-[#EAE7DF] flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => runClassifiedSearch(fam.name)}
                        className="text-[12px] font-semibold text-[#174D3A] hover:underline cursor-pointer"
                      >
                        View variants
                      </button>
                      {onAskGeniePrompt && (
                        <button
                          type="button"
                          onClick={() => onAskGeniePrompt(`Find ${fam.name} in ${city}`)}
                          className="text-[12px] font-semibold text-[#8A360B] hover:underline cursor-pointer inline-flex items-center gap-0.5"
                        >
                          Ask Genie
                          <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <>

      <div className="relative">
        <span className="material-symbols-outlined text-[#777D78] absolute left-3.5 top-1/2 -translate-y-1/2">
          search
        </span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search kitchens or cuisines…"
          className="w-full bg-white border border-[#E8E6DF] rounded-xl pl-11 pr-4 py-3 text-[13.5px] focus:outline-none focus:border-[#174D3A]"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        {CUISINES.map((c) => {
          const active = cuisine === c
          return (
            <button
              key={c}
              type="button"
              onClick={() => setCuisine(c)}
              className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-[#174D3A] text-white'
                  : 'bg-[#F2F0E9] text-[#5A615C] hover:bg-[#EAE7DE]'
              }`}
            >
              {c}
            </button>
          )
        })}
      </div>

      <p className="font-display font-semibold text-[15px] text-[#202522]">
        Kitchens ({restaurants.length})
      </p>

      {loading ? (
        <p className="text-[13.5px] text-[#777D78]">Finding kitchens in {city}…</p>
      ) : restaurants.length === 0 ? (
        <div className="bg-white border border-[#EAE7DF] rounded-2xl p-8 text-center space-y-1.5">
          <span className="material-symbols-outlined text-[#174D3A] text-[30px]">location_off</span>
          <p className="font-display font-bold text-[15px] text-[#202722]">
            No kitchens live in {city} yet
          </p>
          <p className="text-[13px] text-[#777D78]">
            Twiggy&apos;s current dataset covers Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune. Switch cities in the top bar to browse menus.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {restaurants.map((rest) => (
            <article
              key={rest.id}
              className="bg-white border border-[#E8E6DF] rounded-2xl overflow-hidden flex flex-col"
            >
              <div className="relative h-36 bg-[#F2F0E9]">
                <img
                  src={getRestaurantImage(rest.cuisine, rest.id)}
                  alt={rest.name}
                  loading="lazy"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    ;(e.currentTarget as HTMLImageElement).style.display = 'none'
                  }}
                />
                {rest.estimated_eta_minutes != null && (
                  <span className="absolute top-2.5 left-2.5 bg-white/95 text-[#202522] text-[11.5px] font-medium px-2.5 py-1 rounded-full shadow-sm tabular-nums">
                    {rest.estimated_eta_minutes} mins
                  </span>
                )}
                {!rest.is_open && (
                  <span className="absolute top-2.5 right-2.5 bg-[#202522]/85 text-white text-[11px] font-semibold px-2.5 py-1 rounded-full">
                    Closed
                  </span>
                )}
              </div>

              <div className="p-4 flex flex-col gap-2 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display font-semibold text-[16px] text-[#202522]">
                      {rest.name}
                    </h3>
                    <p className="text-[12px] text-[#777D78]">
                      {rest.cuisine}
                      {rest.distance_km != null ? ` • ${rest.distance_km.toFixed(1)} km` : ''}
                      {' • '}
                      {rest.open_hours}
                    </p>
                  </div>
                  <span className="bg-[#E7F0EC] text-[#113A2B] text-[12px] font-semibold px-2 py-0.5 rounded-full shrink-0 tabular-nums">
                    {rest.rating.toFixed(1)} ★
                  </span>
                </div>

                {/* Restaurant description rendered strictly as plain text (never executed/trusted). */}
                <p className="text-[12.5px] text-[#5A615C] line-clamp-2 flex-1">
                  {rest.description}
                </p>

                <div className="pt-2 border-t border-[#E8E6DF] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openMenu(rest)}
                    className="text-[12.5px] font-semibold text-[#174D3A] hover:underline cursor-pointer"
                  >
                    View safe menu
                  </button>
                  <button
                    type="button"
                    onClick={() => onAskGenieAboutRestaurant(rest)}
                    className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#8A360B] hover:underline cursor-pointer"
                  >
                    Ask Genie
                    <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
        </>
      )}
    </div>
  )
}
