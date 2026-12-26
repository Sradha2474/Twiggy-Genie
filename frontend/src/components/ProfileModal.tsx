import { useState } from 'react'
import { api, ApiError } from '../lib/api'
import type { DietType, UserProfile } from '../types'

interface Props {
  user: UserProfile
  onSaved: (updated: UserProfile) => void
  onSignOut: () => void
  onClose: () => void
}

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune', 'Bhubaneswar']
const ALLERGENS = ['peanut', 'dairy', 'gluten', 'soy', 'tree_nut', 'egg', 'shellfish']

export function ProfileModal({ user, onSaved, onSignOut, onClose }: Props) {
  const [fullName, setFullName] = useState(user.full_name)
  const [diet, setDiet] = useState<DietType>(user.diet)
  const [allergens, setAllergens] = useState<string[]>(user.allergens)
  const [city, setCity] = useState(user.city)
  const [address, setAddress] = useState(user.delivery_address)
  const [budget, setBudget] = useState(user.default_budget_inr ?? 400)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggleAllergen = (a: string) =>
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]))

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const updated = await api.updateProfile({
        full_name: fullName.trim() || user.full_name,
        diet,
        allergens,
        city,
        delivery_address: address.trim(),
        default_budget_inr: budget,
      })
      onSaved(updated)
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update preferences.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#103D2D]/40 backdrop-blur-[2px] flex items-center justify-center p-4">
      <form
        onSubmit={handleSave}
        className="w-full max-w-md bg-white rounded-2xl border border-[#EAE7DF] shadow-xl overflow-hidden animate-rise"
      >
        <div className="px-6 py-4 border-b border-[#EAE7DF] flex items-center justify-between">
          <div>
            <h2 className="font-display font-bold text-[17px] text-[#202722]">
              Your Preferences
            </h2>
            <p className="text-[12px] text-[#777D78]">
              Genie filters live menus strictly using these settings.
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

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11.5px] font-semibold text-[#777D78] block mb-1">Name</label>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#EAE7DF] text-[13px]"
              />
            </div>
            <div>
              <label className="text-[11.5px] font-semibold text-[#777D78] block mb-1">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#EAE7DF] text-[13px] bg-white"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11.5px] font-semibold text-[#777D78] block mb-1">Diet</label>
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value as DietType)}
                className="w-full px-3 py-2 rounded-xl border border-[#EAE7DF] text-[13px] bg-white"
              >
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-veg</option>
              </select>
            </div>
            <div>
              <label className="text-[11.5px] font-semibold text-[#777D78] block mb-1">
                Default budget (₹)
              </label>
              <input
                type="number"
                min={50}
                max={50000}
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-[#EAE7DF] text-[13px] tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="text-[11.5px] font-semibold text-[#777D78] block mb-1">
              Delivery address
            </label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#EAE7DF] text-[13px]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[11.5px] font-semibold text-[#777D78]">
                Allergens to exclude
              </label>
              {allergens.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAllergens([])}
                  className="text-[11px] font-medium text-[#174D3A] underline cursor-pointer"
                >
                  Clear all
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ALLERGENS.map((a) => {
                const active = allergens.includes(a)
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`text-[12px] px-3 py-1 rounded-full border capitalize cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#C84B45] text-white border-[#C84B45]'
                        : 'bg-[#FAF8F3] text-[#202722] border-[#EAE7DF] hover:border-[#174D3A]'
                    }`}
                  >
                    {a.replace('_', ' ')}
                  </button>
                )
              })}
            </div>
            <p className="text-[11px] text-[#777D78] mt-1.5">
              {allergens.length === 0
                ? 'No allergen exclusions active — all dishes matching your diet can be shown.'
                : `Excluding: ${allergens.join(', ')}`}
            </p>
          </div>

          {error && (
            <p className="text-[12.5px] text-[#C84B45] bg-[#FBECEB] rounded-xl px-3 py-2">
              {error}
            </p>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-[#EAE7DF] bg-[#FAF8F3] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onClose()
              onSignOut()
            }}
            className="text-[12.5px] font-semibold text-[#777D78] hover:text-[#C84B45] cursor-pointer"
          >
            Sign out / Switch user
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-[#174D3A] hover:bg-[#103D2D] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save preferences'}
          </button>
        </div>
      </form>
    </div>
  )
}
