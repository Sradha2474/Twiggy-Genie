import { getDishCategoryMeta, getDishImage, getRestaurantImage } from '../lib/images'
import type { Cart } from '../types'

interface Props {
  cart: Cart | null
  updatedByGenie: boolean
  loading: boolean
  onUpdateQty: (dishId: string, qty: number) => void
  onClear: () => void
  onCheckout: () => void
  onStartGroup?: () => void
  onCloseMobile?: () => void
  onCollapseDesktop?: () => void
}

export function CartPanel({
  cart,
  updatedByGenie,
  loading,
  onUpdateQty,
  onClear,
  onCheckout,
  onStartGroup,
  onCloseMobile,
  onCollapseDesktop,
}: Props) {
  const items = cart?.items || []
  const count = cart?.item_count || 0
  const budget = cart?.budget_target_inr || 300
  const subtotal = cart?.subtotal_inr || 0
  const pct = Math.min(100, Math.round((subtotal / Math.max(budget, 1)) * 100))

  return (
    <aside className="relative h-full bg-[#FAF9F6] border-l border-[#E8E6DF] flex flex-col overflow-hidden">
      {/* Subtle botanical corner leaf decoration */}
      <svg
        viewBox="0 0 120 120"
        className="pointer-events-none absolute -bottom-3 -right-3 w-28 h-28 text-[#DCE8DF] opacity-80"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M110 120C110 75 88 35 45 15C55 58 75 95 110 120Z" />
        <path d="M72 120C65 92 42 70 10 62C22 92 45 112 72 120Z" opacity="0.65" />
      </svg>

      {/* Header */}
      <div className="px-5 h-16 flex items-center justify-between gap-2 shrink-0 border-b border-[#E8E6DF]/80">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[#202522] text-[21px]">
            shopping_cart
          </span>
          <h2 className="font-display font-bold text-[17px] text-[#202522]">Your Cart</h2>
          <span className="w-5.5 h-5.5 rounded-full bg-[#174D3A] text-white text-[11.5px] font-semibold flex items-center justify-center tabular-nums">
            {count}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {updatedByGenie && count > 0 && (
            <span className="text-[10.5px] font-semibold bg-[#E7F0EC] text-[#113A2B] px-2 py-0.5 rounded-full">
              Genie
            </span>
          )}
          {onCollapseDesktop && (
            <button
              type="button"
              onClick={onCollapseDesktop}
              title="Slide cart closed"
              aria-label="Collapse cart panel"
              className="hidden lg:flex w-7 h-7 rounded-lg hover:bg-[#EAE7DF] items-center justify-center text-[#5A615C] hover:text-[#174D3A] cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]">right_panel_close</span>
            </button>
          )}
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="lg:hidden p-1 text-[#5A615C] hover:text-[#202522]"
              aria-label="Close cart"
            >
              <span className="material-symbols-outlined">close</span>
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="relative z-10 flex-1 overflow-y-auto p-3.5 space-y-3">
        {count === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-5 py-8">
            <div className="w-11 h-11 rounded-2xl bg-[#E7F0EC] flex items-center justify-center mb-3">
              <span className="material-symbols-outlined text-[#174D3A] text-[22px]">
                shopping_bag
              </span>
            </div>
            <img
              src="/images/scooter-cart.jpg"
              alt="Ready to deliver"
              className="w-28 h-20 object-contain mix-blend-multiply opacity-90 mb-3"
              onError={(e) => {
                ;(e.currentTarget as HTMLImageElement).style.display = 'none'
              }}
            />
            <p className="font-display font-bold text-[15.5px] text-[#202722]">
              Your cart is empty
            </p>
            <p className="text-[12.5px] text-[#777D78] mt-1.5 leading-relaxed max-w-[210px]">
              Ask Genie to discover something delicious or add a dish to get started.
            </p>
          </div>
        ) : (
          <>
            {/* Restaurant banner card with subtle photo peek */}
            <div className="relative bg-white border border-[#E8E6DF] rounded-2xl overflow-hidden flex items-center justify-between gap-2 p-3">
              <div className="flex items-center gap-2.5 min-w-0 z-10">
                <div className="w-9 h-9 rounded-xl bg-[#FFF0E6] text-[#F47A38] flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[19px]">restaurant</span>
                </div>
                <div className="min-w-0">
                  <p className="font-display font-bold text-[13.5px] text-[#202522] truncate">
                    {cart?.restaurant_name}
                  </p>
                  <p className="text-[11px] text-[#777D78] truncate">
                    {cart?.distance_km != null
                      ? `${cart.distance_km.toFixed(1)} km away`
                      : 'Freshly prepared'}
                  </p>
                </div>
              </div>
              <img
                src={getRestaurantImage('north indian', cart?.restaurant_id || 'R001')}
                alt=""
                className="w-16 h-12 rounded-xl object-cover shrink-0 opacity-90"
              />
            </div>

            {/* Items */}
            <div className="space-y-3">
              {items.map((item) => {
                const thumb = getDishImage(item.name, item.dish_id)
                const fallback = getDishCategoryMeta(item.name)
                return (
                <div key={item.dish_id} className="flex items-center gap-3">
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={item.name}
                      className="w-12 h-12 rounded-xl object-cover bg-[#F2F0E9] shrink-0"
                      onError={(e) => {
                        ;(e.currentTarget as HTMLImageElement).style.display = 'none'
                      }}
                    />
                  ) : (
                    <div
                      className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: fallback.bg }}
                      title={fallback.label}
                    >
                      <span
                        className="material-symbols-outlined filled text-[20px]"
                        style={{ color: fallback.accent }}
                      >
                        {fallback.icon}
                      </span>
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-semibold text-[#202522] truncate">{item.name}</p>
                    <div className="flex items-center justify-between gap-2 mt-1.5">
                      <div className="inline-flex items-center bg-white border border-[#E8E6DF] rounded-lg">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                          className="w-6 h-6 flex items-center justify-center text-[#5A615C] hover:text-[#202522] cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[14px]">remove</span>
                        </button>
                        <span className="w-6 text-center text-[12px] font-semibold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                          className="w-6 h-6 flex items-center justify-center text-[#5A615C] hover:text-[#202522] cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[14px]">add</span>
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-display font-bold text-[13.5px] text-[#202522] tabular-nums">
                          ₹{item.line_total_inr}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.dish_id, 0)}
                          className="text-[#777D78] hover:text-[#B91C1C] cursor-pointer"
                          aria-label={`Remove ${item.name}`}
                        >
                          <span className="material-symbols-outlined text-[16px]">delete</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
                )
              })}
            </div>

            {/* Order Summary */}
            <div className="border-t border-[#E8E6DF] pt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-[14px] text-[#202522]">Order Summary</h3>
                <button
                  type="button"
                  onClick={onClear}
                  className="text-[11.5px] text-[#777D78] hover:text-[#8A360B] underline cursor-pointer"
                >
                  Clear
                </button>
              </div>
              <div className="flex justify-between text-[13px] text-[#5A615C] tabular-nums">
                <span>Subtotal</span>
                <span>₹{cart?.subtotal_inr ?? 0}</span>
              </div>
              <div className="flex justify-between text-[13px] text-[#5A615C] tabular-nums">
                <span>Delivery Fee</span>
                <span>₹{cart?.delivery_fee_inr ?? 0}</span>
              </div>
              <div className="flex justify-between text-[13px] text-[#5A615C] tabular-nums">
                <span>Taxes & Charges</span>
                <span>₹{cart?.tax_inr ?? 0}</span>
              </div>

              <div className="bg-[#EFECE4] rounded-xl px-3.5 py-2.5 flex items-center justify-between">
                <span className="font-display font-bold text-[14.5px] text-[#202522]">Total</span>
                <span className="font-display font-bold text-[17px] text-[#202522] tabular-nums">
                  ₹{cart?.total_inr ?? 0}
                </span>
              </div>

              {/* Subtle budget bar */}
              <div className="pt-1 space-y-1">
                <div className="h-1.5 rounded-full bg-[#E8E6DF] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      subtotal > budget ? 'bg-[#F47A38]' : 'bg-[#174D3A]'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="text-[11px] text-[#777D78] tabular-nums">
                  Dish budget: ₹{subtotal} / ₹{budget}
                </p>
              </div>
            </div>

            {/* High-value warning */}
            {cart?.requires_high_value_confirm && (
              <div className="bg-[#FFF0E6] border border-[#F47A38]/40 rounded-xl p-2.5 text-[11.5px] text-[#8A360B] flex items-start gap-2">
                <span className="material-symbols-outlined text-[16px] mt-0.5 shrink-0">
                  warning
                </span>
                <span>Over ₹2,000 — requires a second confirmation at checkout.</span>
              </div>
            )}

            {/* Compact Estimated Delivery Card */}
            <div className="bg-[#E7F0EC] rounded-xl px-3 py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[#174D3A] text-[18px]">
                  schedule
                </span>
                <div className="leading-tight">
                  <p className="text-[11px] font-medium text-[#103D2D]">Estimated Delivery</p>
                  <p className="font-display font-bold text-[13.5px] text-[#103D2D] tabular-nums">
                    in {cart?.eta_minutes ?? '--'} mins
                  </p>
                </div>
              </div>
              <img
                src="/images/scooter-cart.jpg"
                alt="Delivery scooter"
                className="w-14 h-10 object-contain mix-blend-multiply shrink-0 rounded"
                onError={(e) => {
                  ;(e.currentTarget as HTMLImageElement).style.display = 'none'
                }}
              />
            </div>

            {/* Tangerine Checkout CTA */}
            <button
              type="button"
              disabled={loading}
              onClick={onCheckout}
              className="w-full h-12 rounded-xl bg-[#F47A38] hover:bg-[#E56928] disabled:opacity-60 text-white font-display font-bold text-[14.5px] flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
            >
              {loading ? 'Preparing preview…' : 'Proceed to Checkout'}
              {!loading && (
                <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
              )}
            </button>

            {onStartGroup && (
              <button
                type="button"
                onClick={onStartGroup}
                className="w-full py-2 rounded-xl bg-white border border-[#EAE7DF] hover:border-[#174D3A] text-[#174D3A] text-[12.5px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[17px]">group_add</span>
                Start a Group Order
              </button>
            )}

            {/* Safe & Secure badge */}
            <div className="bg-[#E7F0EC]/85 rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5">
              <span className="material-symbols-outlined filled text-[#174D3A] text-[20px] shrink-0">
                verified_user
              </span>
              <div className="leading-tight">
                <p className="text-[12px] font-semibold text-[#113A2B]">Safe & Secure Checkout</p>
                <p className="text-[10.5px] text-[#5A615C]">
                  Confirmation ID & user data protected
                </p>
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  )
}
