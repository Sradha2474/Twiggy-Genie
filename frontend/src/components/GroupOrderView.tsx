import { useEffect, useState } from 'react'
import { api, ApiError } from '../lib/api'
import type { Dish, GroupOrder, Restaurant, UserProfile } from '../types'

interface Props {
  user: UserProfile | null
  initialShareCode?: string | null
  onLoadCartAndCheckout: (shareCode: string) => void
  onToast: (msg: string) => void
  onClearShareCode?: () => void
}

export function GroupOrderView({
  user,
  initialShareCode,
  onLoadCartAndCheckout,
  onToast,
  onClearShareCode,
}: Props) {
  const [groups, setGroups] = useState<GroupOrder[]>([])
  const [activeGroup, setActiveGroup] = useState<GroupOrder | null>(null)
  const [menuDishes, setMenuDishes] = useState<Dish[]>([])
  const [openRestaurants, setOpenRestaurants] = useState<Restaurant[]>([])
  const [selectedRestId, setSelectedRestId] = useState('')
  const [groupTitle, setGroupTitle] = useState('Team Lunch')
  const [joinCode, setJoinCode] = useState(initialShareCode || '')
  const [participantName, setParticipantName] = useState(user?.full_name || '')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (user) {
      api.listGroups().then(setGroups).catch(() => {})
      api
        .searchRestaurants({ city: user.city, open_only: true, limit: 25 })
        .then((res) => {
          setOpenRestaurants(res.restaurants)
          if (res.restaurants[0]) setSelectedRestId(res.restaurants[0].id)
        })
        .catch(() => {})
    }
  }, [user])

  useEffect(() => {
    if (initialShareCode) {
      openGroup(initialShareCode)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialShareCode])

  const openGroup = async (code: string) => {
    const clean = code.trim().toUpperCase()
    if (!clean) return
    setLoading(true)
    try {
      const grp = await api.getGroup(clean)
      setActiveGroup(grp)
      const menu = await api.getMenu(grp.restaurant_id, false)
      setMenuDishes(menu.dishes)
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Group order not found.')
    } finally {
      setLoading(false)
    }
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedRestId) return
    setLoading(true)
    try {
      const grp = await api.createGroup(selectedRestId, groupTitle, false)
      setGroups((prev) => [grp, ...prev])
      setActiveGroup(grp)
      const menu = await api.getMenu(grp.restaurant_id, false)
      setMenuDishes(menu.dishes)
      onToast(`Group created! Share code: ${grp.share_code}`)
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Could not create group.')
    } finally {
      setLoading(false)
    }
  }

  const handleAddItem = async (dish: Dish) => {
    if (!activeGroup) return
    if (!participantName.trim()) {
      onToast('Enter your name first so friends know whose dish it is!')
      return
    }
    try {
      const updated = await api.addGroupItem(
        activeGroup.share_code,
        participantName.trim(),
        dish.id,
        1
      )
      setActiveGroup(updated)
      setGroups((prev) => prev.map((g) => (g.id === updated.id ? updated : g)))
      onToast(`Added ${dish.name} for ${participantName.trim()}`)
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Could not add item.')
    }
  }

  const handleRemoveItem = async (itemId: string) => {
    if (!activeGroup) return
    try {
      const updated = await api.removeGroupItem(activeGroup.share_code, itemId)
      setActiveGroup(updated)
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Could not remove item.')
    }
  }

  const copyShareLink = async (code: string) => {
    const url = `${window.location.origin}/?group=${code}`
    try {
      await navigator.clipboard.writeText(url)
      onToast('Share link copied!')
    } catch {
      onToast(`Share code: ${code}`)
    }
  }

  if (activeGroup) {
    const isHost = Boolean(user && activeGroup.host_user_id === user.id)
    const shareUrl = `${window.location.origin}/?group=${activeGroup.share_code}`

    return (
      <div className="space-y-5 animate-rise">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveGroup(null)
              onClearShareCode?.()
            }}
            className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#174D3A] hover:underline cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">arrow_back</span>
            All group orders
          </button>
          <button
            type="button"
            onClick={() => openGroup(activeGroup.share_code)}
            className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#777D78] hover:text-[#174D3A] cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">refresh</span>
            Refresh live items
          </button>
        </div>

        {/* Group header + Share link */}
        <div className="bg-white border border-[#EAE7DF] rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display font-bold text-[22px] text-[#202722]">
                  {activeGroup.title}
                </h1>
                <span className="text-[11.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[#E7F0EC] text-[#103D2D]">
                  {activeGroup.status}
                </span>
              </div>
              <p className="text-[13px] text-[#777D78] mt-1">
                {activeGroup.restaurant_name} • {activeGroup.restaurant_cuisine} • Hosted by{' '}
                <strong className="text-[#202722]">{activeGroup.host_name}</strong>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => copyShareLink(activeGroup.share_code)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F3EFE6] hover:bg-[#EAE7DF] text-[#202722] text-[12.5px] font-semibold cursor-pointer"
              >
                <span className="material-symbols-outlined text-[17px]">share</span>
                Copy link
              </button>
              {isHost && activeGroup.item_count > 0 && (
                <button
                  type="button"
                  onClick={() => onLoadCartAndCheckout(activeGroup.share_code)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F47A38] hover:bg-[#E56928] text-white text-[12.5px] font-bold cursor-pointer"
                >
                  Checkout group • ₹{activeGroup.total_inr}
                </button>
              )}
            </div>
          </div>

          <div className="bg-[#FAF8F3] border border-[#EAE7DF] rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <span className="text-[#777D78] truncate">
              Share URL: <code className="text-[#174D3A] font-mono">{shareUrl}</code>
            </span>
            <span className="font-mono font-bold text-[#103D2D]">
              Code: {activeGroup.share_code}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          {/* Live shared basket + per-person split */}
          <div className="lg:col-span-2 bg-white border border-[#EAE7DF] rounded-2xl p-4 space-y-4 h-fit">
            <h2 className="font-display font-bold text-[15px] text-[#202722]">
              Shared Basket ({activeGroup.item_count})
            </h2>

            {activeGroup.items.length === 0 ? (
              <p className="text-[13px] text-[#777D78] py-4 text-center">
                No items yet — enter your name and add a dish from the menu!
              </p>
            ) : (
              <div className="divide-y divide-[#EAE7DF]">
                {activeGroup.items.map((item) => (
                  <div key={item.id} className="py-2.5 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-[#202722] truncate">
                        {item.quantity} × {item.dish_name}
                      </p>
                      <p className="text-[11.5px] text-[#174D3A] font-medium">
                        {item.participant_name}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[13px] font-semibold tabular-nums">
                        ₹{item.line_total_inr}
                      </span>
                      {activeGroup.status === 'OPEN' && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="text-[#777D78] hover:text-[#C84B45] cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[16px]">close</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeGroup.participants.length > 0 && (
              <div className="bg-[#E7F0EC] rounded-xl p-3 space-y-1.5">
                <p className="text-[11.5px] font-bold text-[#103D2D] uppercase tracking-wide">
                  Bill Split (before fees/GST)
                </p>
                {activeGroup.participants.map((p) => (
                  <div key={p.name} className="flex justify-between text-[12.5px] text-[#103D2D]">
                    <span>{p.name}</span>
                    <span className="font-semibold tabular-nums">₹{p.subtotal_inr}</span>
                  </div>
                ))}
                <div className="border-t border-[#174D3A]/15 pt-1.5 flex justify-between font-bold text-[13.5px] text-[#103D2D] tabular-nums">
                  <span>Combined Total</span>
                  <span>₹{activeGroup.total_inr}</span>
                </div>
              </div>
            )}
          </div>

          {/* Menu picker */}
          <div className="lg:col-span-3 space-y-3">
            <div className="bg-white border border-[#EAE7DF] rounded-2xl p-4 flex flex-wrap items-center gap-3">
              <label className="text-[12.5px] font-semibold text-[#202722] shrink-0">
                Adding as:
              </label>
              <input
                value={participantName}
                onChange={(e) => setParticipantName(e.target.value)}
                placeholder="Your name (e.g. Priya)"
                className="flex-1 min-w-[160px] px-3 py-2 rounded-xl border border-[#EAE7DF] text-[13px] focus:outline-none focus:border-[#174D3A]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[520px] overflow-y-auto pr-1">
              {menuDishes.map((dish) => (
                <div
                  key={dish.id}
                  className="bg-white border border-[#EAE7DF] rounded-xl p-3.5 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-display font-semibold text-[13.5px] text-[#202722]">
                        {dish.name}
                      </p>
                      <span className="font-display font-bold text-[13.5px] tabular-nums shrink-0">
                        ₹{dish.price_inr}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#777D78] mt-0.5 capitalize">
                      {dish.veg_type} • Spice {dish.spice_level}/5
                      {dish.allergens.length > 0 ? ` • ${dish.allergens.join(', ')}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={activeGroup.status !== 'OPEN'}
                    onClick={() => handleAddItem(dish)}
                    className="w-full py-1.5 rounded-lg bg-[#F47A38] hover:bg-[#E56928] disabled:opacity-50 text-white text-[12px] font-semibold cursor-pointer"
                  >
                    + Add to group
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display font-bold text-[24px] text-[#202722]">Group Orders</h1>
        <p className="text-[13.5px] text-[#777D78] mt-1">
          Share a single link with friends so everyone adds dishes to one restaurant order, with
          automatic per-person bill splitting.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Start new group */}
        <form
          onSubmit={handleCreate}
          className="bg-white border border-[#EAE7DF] rounded-2xl p-5 space-y-3"
        >
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[#174D3A]">group_add</span>
            <h2 className="font-display font-bold text-[16px] text-[#202722]">
              Start a group order
            </h2>
          </div>
          <input
            value={groupTitle}
            onChange={(e) => setGroupTitle(e.target.value)}
            placeholder="Group name (e.g. Friday Team Lunch)"
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#EAE7DF] text-[13px]"
          />
          <select
            value={selectedRestId}
            onChange={(e) => setSelectedRestId(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#EAE7DF] text-[13px] bg-white"
          >
            {openRestaurants.length === 0 ? (
              <option value="">No open restaurants in {user?.city}</option>
            ) : (
              openRestaurants.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.cuisine} • {r.rating} ★)
                </option>
              ))
            )}
          </select>
          <button
            type="submit"
            disabled={loading || !selectedRestId}
            className="w-full h-10 rounded-xl bg-[#174D3A] hover:bg-[#103D2D] text-white font-semibold text-[13.5px] cursor-pointer disabled:opacity-50"
          >
            Create & get share link
          </button>
        </form>

        {/* Join via code */}
        <div className="bg-white border border-[#EAE7DF] rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[#F47A38]">link</span>
            <h2 className="font-display font-bold text-[16px] text-[#202722]">
              Join a friend&apos;s group
            </h2>
          </div>
          <p className="text-[12.5px] text-[#777D78]">
            Paste the 8-character share code (or open a shared link directly).
          </p>
          <input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            placeholder="e.g. A1B2C3D4"
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#EAE7DF] text-[13.5px] font-mono uppercase"
          />
          <button
            type="button"
            disabled={!joinCode.trim() || loading}
            onClick={() => openGroup(joinCode)}
            className="w-full h-10 rounded-xl bg-[#F47A38] hover:bg-[#E56928] text-white font-semibold text-[13.5px] cursor-pointer disabled:opacity-50"
          >
            Open shared group
          </button>
        </div>
      </div>

      {/* Hosted groups */}
      {groups.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="font-display font-bold text-[15px] text-[#202722]">
            Your hosted groups
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {groups.map((grp) => (
              <button
                key={grp.id}
                type="button"
                onClick={() => openGroup(grp.share_code)}
                className="text-left bg-white border border-[#EAE7DF] hover:border-[#174D3A] rounded-2xl p-4 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-display font-bold text-[14.5px] text-[#202722]">
                    {grp.title}
                  </p>
                  <span className="font-mono text-[11px] font-semibold bg-[#E7F0EC] text-[#103D2D] px-2 py-0.5 rounded-full">
                    {grp.share_code}
                  </span>
                </div>
                <p className="text-[12px] text-[#777D78] mt-1">
                  {grp.restaurant_name} • {grp.item_count} items • ₹{grp.total_inr}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
