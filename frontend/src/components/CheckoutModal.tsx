import { useState } from 'react'
import type { OrderPreview } from '../types'

interface Props {
  preview: OrderPreview
  submitting: boolean
  error: string | null
  onConfirm: (highValueConfirmed: boolean) => void
  onClose: () => void
}

const PAYMENTS = ['UPI • PhonePe', 'Card ending 4242', 'Cash on Delivery']

export function CheckoutModal({ preview, submitting, error, onConfirm, onClose }: Props) {
  const [payment, setPayment] = useState(PAYMENTS[0])
  const [highValueAck, setHighValueAck] = useState(false)

  const canPlace = !preview.requires_high_value_confirm || highValueAck

  return (
    <div className="fixed inset-0 z-50 bg-[#103D2D]/40 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl border border-[#EAE7DF] shadow-xl overflow-hidden flex flex-col max-h-[92vh] animate-rise">
        <div className="px-6 py-4 border-b border-[#EAE7DF] flex items-center justify-between shrink-0">
          <div>
            <h2 className="font-display font-bold text-[18px] text-[#202722]">Checkout</h2>
            <p className="text-[11.5px] text-[#777D78] mt-0.5 font-mono">
              Confirmation ID: {preview.confirmation_id.slice(0, 8)}… • Expires in 5 mins
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-[#F3EFE6] flex items-center justify-center text-[#777D78] cursor-pointer"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-4">
          {/* Restaurant & delivery address */}
          <div className="bg-[#F3EFE6] rounded-xl p-4 flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className="material-symbols-outlined text-[#174D3A] mt-0.5">location_on</span>
              <div>
                <p className="font-display font-semibold text-[14px] text-[#202722]">
                  {preview.restaurant_name}
                </p>
                <p className="text-[12.5px] text-[#777D78] mt-0.5">{preview.delivery_address}</p>
              </div>
            </div>
            <span className="shrink-0 bg-[#E7F0EC] text-[#103D2D] text-[12px] font-semibold px-2.5 py-1 rounded-full tabular-nums">
              {preview.eta_minutes} mins
            </span>
          </div>

          {/* Items summary */}
          <div className="border border-[#EAE7DF] rounded-xl divide-y divide-[#EAE7DF]">
            {preview.items.map((item) => (
              <div key={item.dish_id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[13.5px] font-medium text-[#202722]">
                    {item.quantity} × {item.name}
                  </p>
                  <p className="text-[11.5px] text-[#777D78] capitalize">
                    {item.veg_type}
                    {item.jain_friendly ? ' • Jain' : ''} •{' '}
                    {item.allergens.length > 0
                      ? `Listed allergens: ${item.allergens.join(', ')}`
                      : 'No dataset allergens listed'}
                  </p>
                </div>
                <span className="font-display font-semibold text-[14px] text-[#202722] tabular-nums">
                  ₹{item.line_total_inr}
                </span>
              </div>
            ))}
          </div>

          {/* Dietary / allergen summary */}
          <div className="bg-[#FBF4E6] border border-[#D99A36]/25 rounded-xl px-3.5 py-2.5 text-[11.5px] text-[#7A5413] flex items-start gap-2">
            <span className="material-symbols-outlined text-[16px] mt-0.5 shrink-0 text-[#D99A36]">
              info
            </span>
            <span>{preview.allergen_disclaimer}</span>
          </div>

          {/* Payment method placeholder */}
          <div>
            <p className="text-[12.5px] font-semibold text-[#202722] mb-2">
              Payment method <span className="text-[#777D78] font-normal">(demo placeholder)</span>
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {PAYMENTS.map((method) => {
                const active = payment === method
                return (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPayment(method)}
                    className={`px-3 py-2.5 rounded-xl border text-[12.5px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-[#174D3A] bg-[#E7F0EC] text-[#103D2D]'
                        : 'border-[#EAE7DF] bg-white text-[#777D78] hover:bg-[#F3EFE6]'
                    }`}
                  >
                    {method}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Mandatory second confirmation above ₹2,000 */}
          {preview.requires_high_value_confirm && (
            <label className="flex items-start gap-2.5 bg-[#FBECEB] border border-[#C84B45]/35 rounded-xl p-3.5 cursor-pointer">
              <input
                type="checkbox"
                checked={highValueAck}
                onChange={(e) => setHighValueAck(e.target.checked)}
                className="mt-0.5 accent-[#174D3A] w-4 h-4"
              />
              <span className="text-[12.5px] text-[#8E2F2B] leading-snug">
                <strong>High-value confirmation required:</strong> This order totals{' '}
                <strong>₹{preview.total_inr}</strong> (above ₹{preview.high_value_threshold_inr}).
                Check to explicitly confirm placing it.
              </span>
            </label>
          )}

          {/* Payable summary */}
          <div className="border-t border-[#EAE7DF] pt-3 space-y-1.5 text-[13px]">
            <div className="flex justify-between text-[#777D78] tabular-nums">
              <span>Item subtotal</span>
              <span>₹{preview.subtotal_inr}</span>
            </div>
            <div className="flex justify-between text-[#777D78] tabular-nums">
              <span>Delivery fee</span>
              <span>₹{preview.delivery_fee_inr}</span>
            </div>
            <div className="flex justify-between text-[#777D78] tabular-nums">
              <span>Taxes & charges (5% GST)</span>
              <span>₹{preview.tax_inr}</span>
            </div>
            <div className="bg-[#F3EFE6] rounded-xl px-3.5 py-2.5 mt-2 flex justify-between items-baseline">
              <span className="font-display font-bold text-[15px] text-[#202722]">Payable</span>
              <span className="font-display font-bold text-[19px] text-[#202722] tabular-nums">
                ₹{preview.total_inr}
              </span>
            </div>
          </div>

          {error && (
            <div className="bg-[#FBECEB] border border-[#C84B45]/30 text-[#C84B45] text-[12.5px] rounded-xl px-3.5 py-2.5">
              {error}
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[#EAE7DF] bg-[#FAF8F3] shrink-0">
          <button
            type="button"
            disabled={!canPlace || submitting}
            onClick={() => onConfirm(highValueAck)}
            className="w-full h-12 rounded-xl bg-[#F47A38] hover:bg-[#E56928] disabled:opacity-50 text-white font-display font-bold text-[14.5px] transition-colors cursor-pointer tabular-nums shadow-sm"
          >
            {submitting ? 'Placing order…' : `Confirm and Place Order • ₹${preview.total_inr}`}
          </button>
        </div>
      </div>
    </div>
  )
}
