import { useEffect, useState } from 'react'
import { api, ApiError } from '../lib/api'
import type { DemoUserSummary, DietType, UserProfile } from '../types'

interface Props {
  onAuthenticated: (token: string, user: UserProfile) => void
  serverWaking?: boolean
}

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune', 'Bhubaneswar']
const ALLERGENS = ['peanut', 'dairy', 'gluten', 'soy', 'tree_nut', 'egg', 'shellfish']

export function AuthModal({ onAuthenticated, serverWaking = false }: Props) {
  const [mode, setMode] = useState<'demo' | 'login' | 'register'>('demo')
  const [demoUsers, setDemoUsers] = useState<DemoUserSummary[]>([])
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [city, setCity] = useState('Bengaluru')
  const [diet, setDiet] = useState<DietType>('veg')
  const [allergens, setAllergens] = useState<string[]>([])
  const [address, setAddress] = useState('')
  const [budget, setBudget] = useState(400)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // Re-fetch demo users immediately once Render finishes waking up (no blank modal!).
    if (serverWaking && demoUsers.length > 0) return
    let active = true
    api
      .demoUsers()
      .then((res) => {
        if (active) setDemoUsers(res.demo_users)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [serverWaking])

  const toggleAllergen = (a: string) =>
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]))

  const handleDemoSelect = async (demo: DemoUserSummary) => {
    setLoading(true)
    setError(null)
    try {
      const { token } = await api.createEvalToken({
        diet: demo.diet,
        allergens: demo.allergens,
        city: demo.city,
        budget: demo.default_budget_inr,
      })
      const profile = await api.me(token)
      onAuthenticated(token, {
        ...profile,
        full_name: demo.full_name,
        email: demo.email,
      })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not start demo session.')
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      if (mode === 'login') {
        const res = await api.login(email, password)
        onAuthenticated(res.token, res.user)
      } else {
        const res = await api.register({
          email,
          password,
          full_name: fullName,
          diet,
          allergens,
          city,
          delivery_address: address,
          default_budget_inr: budget,
        })
        onAuthenticated(res.token, res.user)
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-[#E8E6DF] rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-xl bg-[#174D3A] flex items-center justify-center">
            <span className="material-symbols-outlined text-white text-[24px]">room_service</span>
          </div>
          <div>
            <h1 className="font-display font-bold text-[20px] text-[#202522] leading-tight">
              Twiggy
            </h1>
            <p className="text-[12.5px] font-medium text-[#174D3A]">Genie AI Food Concierge</p>
          </div>
        </div>

        <div className="flex bg-[#F2F0E9] p-1 rounded-xl mb-5 text-[12.5px] font-medium">
          {(['demo', 'login', 'register'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setMode(tab)
                setError(null)
              }}
              className={`flex-1 py-2 rounded-lg capitalize transition-colors cursor-pointer ${
                mode === tab ? 'bg-white text-[#202522] shadow-xs' : 'text-[#5A615C]'
              }`}
            >
              {tab === 'demo' ? 'Quick Demo' : tab === 'login' ? 'Sign In' : 'Sign Up'}
            </button>
          ))}
        </div>

        {mode === 'demo' ? (
          <div className="space-y-2.5">
            <p className="text-[12.5px] text-[#5A615C] mb-3">
              Pick a pre-seeded dietary profile to launch an isolated JWT-authenticated Genie session instantly:
            </p>
            {demoUsers.length === 0 && (
              <div className="space-y-2.5" aria-busy="true">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-[68px] rounded-xl bg-[#F3EFE6] border border-[#EAE7DF] animate-pulse"
                  />
                ))}
                <p className="text-[11.5px] text-center text-[#777D78] pt-1">
                  Connecting to Twiggy server…
                </p>
              </div>
            )}
            {demoUsers.map((demo) => (
              <button
                key={demo.email}
                type="button"
                disabled={loading}
                onClick={() => handleDemoSelect(demo)}
                className="w-full text-left border border-[#E8E6DF] hover:border-[#174D3A] hover:bg-[#FAF9F6] rounded-xl p-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer disabled:opacity-60"
              >
                <div>
                  <p className="font-display font-semibold text-[14px] text-[#202522]">
                    {demo.full_name}
                  </p>
                  <p className="text-[12px] text-[#5A615C] mt-0.5 capitalize">
                    {demo.diet} • {demo.city} • Budget ₹{demo.default_budget_inr}
                  </p>
                  {demo.allergens.length > 0 && (
                    <span className="inline-block mt-1.5 text-[11px] font-medium bg-[#E7F0EC] text-[#113A2B] px-2 py-0.5 rounded-full">
                      No {demo.allergens.join(', ')}
                    </span>
                  )}
                </div>
                <span className="material-symbols-outlined text-[#174D3A]">arrow_forward</span>
              </button>
            ))}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            {mode === 'register' && (
              <input
                required
                placeholder="Full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E6DF] text-[13.5px] focus:outline-none focus:border-[#174D3A]"
              />
            )}
            <input
              required
              type="email"
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E6DF] text-[13.5px] focus:outline-none focus:border-[#174D3A]"
            />
            <input
              required
              type="password"
              minLength={mode === 'register' ? 8 : 1}
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E6DF] text-[13.5px] focus:outline-none focus:border-[#174D3A]"
            />

            {mode === 'register' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="px-3 py-2.5 rounded-xl border border-[#E8E6DF] text-[13px] bg-white"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as DietType)}
                    className="px-3 py-2.5 rounded-xl border border-[#E8E6DF] text-[13px] bg-white"
                  >
                    <option value="veg">Vegetarian</option>
                    <option value="jain">Jain</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-veg</option>
                  </select>
                </div>
                <input
                  placeholder="Delivery address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E6DF] text-[13.5px]"
                />
                <input
                  type="number"
                  min={50}
                  max={50000}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  placeholder="Default budget (₹)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E6DF] text-[13.5px]"
                />
                <div>
                  <p className="text-[12px] text-[#5A615C] mb-1.5">Allergens to exclude:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {ALLERGENS.map((a) => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAllergen(a)}
                        className={`text-[11.5px] px-2.5 py-1 rounded-full border cursor-pointer ${
                          allergens.includes(a)
                            ? 'bg-[#174D3A] text-white border-[#174D3A]'
                            : 'bg-[#FAF9F6] text-[#5A615C] border-[#E8E6DF]'
                        }`}
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-xl bg-[#174D3A] hover:bg-[#113A2B] text-white font-display font-semibold text-[14px] cursor-pointer disabled:opacity-60"
            >
              {loading ? 'Please wait…' : mode === 'login' ? 'Sign in to Twiggy' : 'Create account'}
            </button>
          </form>
        )}

        {error && (
          <p className="mt-4 text-[12.5px] text-[#8A360B] bg-[#FFF0E6] border border-[#F47A38]/40 rounded-xl px-3.5 py-2.5">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
