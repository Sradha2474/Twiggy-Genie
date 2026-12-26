interface Props {
  onClose: () => void
}

export function HelpModal({ onClose }: Props) {
  return (
    <div className="fixed inset-0 z-50 bg-[#103D2D]/40 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#EAE7DF] shadow-xl overflow-hidden animate-rise">
        <div className="px-6 py-4 border-b border-[#EAE7DF] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[#174D3A]">help</span>
            <h2 className="font-display font-bold text-[17px] text-[#202722]">Help & Support</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-[#F3EFE6] flex items-center justify-center text-[#777D78] cursor-pointer"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="p-6 space-y-4 text-[13px] text-[#202722] leading-relaxed">
          <div className="bg-[#E7F0EC] rounded-xl p-3.5 space-y-1">
            <p className="font-semibold text-[#103D2D]">How Genie Works Safely</p>
            <p className="text-[#202722]/85 text-[12.5px]">
              Genie searches live restaurants and menus through Twiggy&apos;s remote MCP server.
              Diet, allergen, closed-kitchen, single-restaurant, and order-confirmation rules are
              enforced directly on the backend.
            </p>
          </div>

          <div className="bg-[#FBF4E6] border border-[#D99A36]/25 rounded-xl p-3.5 space-y-1">
            <p className="font-semibold text-[#9A6B1A]">Allergen Disclaimer</p>
            <p className="text-[12.5px] text-[#202722]/85">
              Dishes are filtered against the 7 allergen tags in Twiggy&apos;s dataset (dairy, egg,
              gluten, peanut, shellfish, soy, tree_nut). Kitchen cross-contact is not verified.
            </p>
          </div>

          <ul className="space-y-2 text-[12.5px] text-[#777D78]">
            <li>• Every order requires an expiring confirmation ID from Checkout preview.</li>
            <li>• Orders above ₹2,000 require an explicit second confirmation.</li>
            <li>• Orders can be cancelled while in Placed or Accepted status.</li>
          </ul>
        </div>

        <div className="px-6 py-3.5 border-t border-[#EAE7DF] bg-[#FAF8F3] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#174D3A] hover:bg-[#103D2D] text-white text-[13px] font-semibold cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  )
}
