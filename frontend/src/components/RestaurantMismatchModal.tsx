import type { RestaurantMismatchError } from '../types'

interface Props {
  mismatch: RestaurantMismatchError
  loading: boolean
  onConfirmSwitch: () => void
  onCancel: () => void
}

export function RestaurantMismatchModal({ mismatch, loading, onConfirmSwitch, onCancel }: Props) {
  return (
    <div className="fixed inset-0 z-50 bg-[#103D2D]/40 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#EAE7DF] shadow-xl p-6 space-y-4 animate-rise">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FFF0E6] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[#F47A38]">swap_horiz</span>
          </div>
          <div>
            <h3 className="font-display font-bold text-[17px] text-[#202722] leading-snug">
              Your cart contains items from another restaurant.
            </h3>
            <p className="text-[13px] text-[#777D78] mt-1.5 leading-relaxed">
              Your active cart holds dishes from{' '}
              <strong className="text-[#202722]">{mismatch.current_restaurant_name}</strong>. Switch
              to <strong className="text-[#202722]">{mismatch.new_restaurant_name}</strong>? Your
              current cart will never be cleared without your confirmation.
            </p>
          </div>
        </div>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2.5 rounded-xl bg-[#F3EFE6] text-[#202722] text-[13px] font-semibold cursor-pointer hover:bg-[#EAE7DF]"
          >
            Keep my current cart
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirmSwitch}
            className="px-4 py-2.5 rounded-xl bg-[#F47A38] hover:bg-[#E56928] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-60"
          >
            {loading ? 'Switching…' : 'Clear cart and add new dish'}
          </button>
        </div>
      </div>
    </div>
  )
}
