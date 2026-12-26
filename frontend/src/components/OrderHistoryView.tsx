import { getDishCategoryMeta, getDishImage } from '../lib/images'
import type { Order, OrderStatus } from '../types'

interface Props {
  orders: Order[]
  loading: boolean
  onAdvance: (orderId: string) => void
  onCancel: (orderId: string) => void
  onReorder: (order: Order) => void
}

const LIFECYCLE: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
]

function prettyStatus(status: OrderStatus): string {
  return status.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())
}

export function OrderHistoryView({ orders, loading, onAdvance, onCancel, onReorder }: Props) {
  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-[22px] text-[#202522]">Order history</h1>
          <p className="text-[13.5px] text-[#5A615C] mt-1">
            Live order lifecycle powered by Twiggy&apos;s simulator.
          </p>
        </div>
        <span className="text-[13px] font-medium text-[#777D78] tabular-nums">
          {orders.length} order{orders.length === 1 ? '' : 's'}
        </span>
      </div>

      {loading ? (
        <p className="text-[13.5px] text-[#777D78]">Loading orders…</p>
      ) : orders.length === 0 ? (
        <div className="bg-white border border-[#E8E6DF] rounded-2xl p-10 text-center">
          <span className="material-symbols-outlined text-[#777D78] text-[36px] mb-2">
            receipt_long
          </span>
          <p className="font-display font-semibold text-[15px] text-[#202522]">No orders yet</p>
          <p className="text-[13px] text-[#777D78] mt-1">
            Place an order through Genie or checkout from your cart to track it live here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const isCancelled = order.status === 'CANCELLED'
            const isDelivered = order.status === 'DELIVERED'
            const stepIdx = LIFECYCLE.indexOf(order.status)

            return (
              <article
                key={order.id}
                className="bg-white border border-[#E8E6DF] rounded-2xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-display font-bold text-[16px] text-[#202522]">
                        {order.restaurant_name}
                      </h3>
                      <span className="text-[12px] font-mono text-[#777D78]">#{order.id}</span>
                    </div>
                    <p className="text-[12px] text-[#777D78] mt-0.5">
                      {new Date(order.created_at).toLocaleString()} • {order.delivery_address}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 text-[12px] font-semibold px-3 py-1 rounded-full border ${
                      isCancelled
                        ? 'bg-[#FFF0E6] text-[#8A360B] border-[#F47A38]/40'
                        : 'bg-[#E7F0EC] text-[#113A2B] border-[#174D3A]/25'
                    }`}
                  >
                    <span className="material-symbols-outlined filled text-[14px]">
                      {isCancelled ? 'cancel' : isDelivered ? 'check_circle' : 'local_shipping'}
                    </span>
                    {prettyStatus(order.status)}
                  </span>
                </div>

                {/* Exact 5-step lifecycle bar + honest simulated route map placeholder */}
                {!isCancelled && (
                  <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                    <div className="md:col-span-3 bg-[#FAF8F3] border border-[#EAE7DF] rounded-xl p-4 flex flex-col justify-between gap-3">
                      <div className="grid grid-cols-5 gap-1.5">
                        {LIFECYCLE.map((st, idx) => {
                          const reached = idx <= stepIdx
                          return (
                            <div key={st} className="space-y-1.5">
                              <div
                                className={`h-1.5 rounded-full transition-colors ${
                                  reached ? 'bg-[#26834A]' : 'bg-[#EAE7DF]'
                                }`}
                              />
                              <p
                                className={`text-[10px] sm:text-[10.5px] font-medium truncate ${
                                  reached ? 'text-[#103D2D]' : 'text-[#777D78]'
                                }`}
                              >
                                {prettyStatus(st)}
                              </p>
                            </div>
                          )
                        })}
                      </div>
                      <p className="text-[12px] text-[#777D78] tabular-nums">
                        Estimated delivery:{' '}
                        <strong className="text-[#202722]">{order.eta_minutes} mins</strong>
                        {order.events.length > 0
                          ? ` • ${order.events[order.events.length - 1].note}`
                          : ''}
                      </p>
                    </div>

                    {/* Editorial Delivery Map Placeholder (honestly labeled simulated) */}
                    <div className="md:col-span-2 relative rounded-xl border border-[#EAE7DF] bg-[#E7F0EC] overflow-hidden min-h-[96px] flex items-center justify-center p-3">
                      <svg
                        viewBox="0 0 220 90"
                        className="absolute inset-0 w-full h-full opacity-55"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M0 70 Q60 15 115 48 T220 20"
                          stroke="#174D3A"
                          strokeWidth="2.5"
                          strokeDasharray="6 5"
                        />
                        <circle cx="32" cy="52" r="5" fill="#174D3A" />
                        <circle cx="188" cy="28" r="5" fill="#F47A38" />
                      </svg>
                      <div className="relative z-10 flex items-center gap-2 bg-white/92 border border-[#EAE7DF] rounded-full px-3 py-1 shadow-xs">
                        <img
                          src="/images/scooter-cart.jpg"
                          alt=""
                          className="w-6 h-5 object-contain mix-blend-multiply"
                        />
                        <span className="text-[11px] font-semibold text-[#103D2D]">
                          Simulated route preview
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="divide-y divide-[#E8E6DF]">
                  {order.items.map((item) => {
                    const thumb = getDishImage(item.dish_name, item.dish_id)
                    const fallback = getDishCategoryMeta(item.dish_name)
                    return (
                    <div key={item.dish_id} className="py-2.5 flex items-center gap-3">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={item.dish_name}
                          className="w-11 h-11 rounded-lg object-cover bg-[#F2F0E9] shrink-0"
                          onError={(e) => {
                            ;(e.currentTarget as HTMLImageElement).style.display = 'none'
                          }}
                        />
                      ) : (
                        <div
                          className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0"
                          style={{ backgroundColor: fallback.bg }}
                          title={fallback.label}
                        >
                          <span
                            className="material-symbols-outlined filled text-[18px]"
                            style={{ color: fallback.accent }}
                          >
                            {fallback.icon}
                          </span>
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-[13.5px] font-medium text-[#202522] truncate">
                          {item.quantity} × {item.dish_name}
                        </p>
                        <p className="text-[11.5px] text-[#777D78] tabular-nums">
                          ₹{item.unit_price_inr} each
                        </p>
                      </div>
                      <span className="font-display font-semibold text-[13.5px] tabular-nums">
                        ₹{item.line_total_inr}
                      </span>
                    </div>
                    )
                  })}
                </div>

                <div className="pt-3 border-t border-[#E8E6DF] flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[12.5px] text-[#5A615C] tabular-nums">
                    Total paid: <strong className="text-[#202522]">₹{order.total_inr}</strong>{' '}
                    (incl. ₹{order.delivery_fee_inr} delivery & ₹{order.tax_inr} GST)
                  </p>
                  <div className="flex items-center gap-2">
                    {!isCancelled && !isDelivered && (
                      <button
                        type="button"
                        onClick={() => onAdvance(order.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#174D3A] text-white text-[12px] font-semibold cursor-pointer hover:bg-[#113A2B]"
                      >
                        <span className="material-symbols-outlined text-[15px]">fast_forward</span>
                        Advance status
                      </button>
                    )}
                    {order.can_cancel && (
                      <button
                        type="button"
                        onClick={() => onCancel(order.id)}
                        className="px-3 py-1.5 rounded-lg border border-[#F47A38]/50 bg-[#FFF0E6] text-[#8A360B] text-[12px] font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onReorder(order)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F2F0E9] border border-[#E8E6DF] text-[#202522] text-[12px] font-semibold cursor-pointer hover:bg-[#EAE7DE]"
                    >
                      <span className="material-symbols-outlined text-[15px]">autorenew</span>
                      Reorder items
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
