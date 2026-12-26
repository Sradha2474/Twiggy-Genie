import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import type { DatasetCoverage, PlaygroundScenario } from '../types'

interface Props {
  city: string
  diet: string
  allergens: string[]
  onLaunchPrompt: (prompt: string) => void
  onExploreMenu: () => void
}

const CATEGORY_COLORS: Record<string, { bg: string; text: string }> = {
  Discovery: { bg: '#E7F0EC', text: '#174D3A' },
  Filtering: { bg: '#FFF0E6', text: '#B54B14' },
  Honesty: { bg: '#FBF4E6', text: '#7A5413' },
  Cart: { bg: '#EBF4EE', text: '#26834A' },
  Safety: { bg: '#FBECEB', text: '#C84B45' },
  Checkout: { bg: '#EEF5F0', text: '#103D2D' },
  Lifecycle: { bg: '#F3EFE6', text: '#5A615C' },
}

export function DemoPlaygroundView({
  city,
  diet,
  allergens,
  onLaunchPrompt,
  onExploreMenu,
}: Props) {
  const [scenarios, setScenarios] = useState<PlaygroundScenario[]>([])
  const [coverage, setCoverage] = useState<DatasetCoverage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    Promise.all([api.getPlayground(), api.getCoverage()])
      .then(([pg, cov]) => {
        if (!active) return
        setScenarios(pg.scenarios)
        setCoverage(cov)
      })
      .catch(() => {
        if (active) setError('Could not load live scenarios from the catalog right now.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [city, diet, allergens.join(',')])

  const cityStats = coverage?.cities?.[city]

  return (
    <div className="space-y-6 pb-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#F47A38] bg-[#FFF0E6] px-2.5 py-1 rounded-full">
            <span className="material-symbols-outlined text-[14px]">science</span>
            Try Genie • Demo Playground
          </span>
          <h1 className="font-display font-bold text-[24px] text-[#103D2D] mt-2">
            Dataset-validated scenarios for {city}
          </h1>
          <p className="text-[13.5px] text-[#5A615C] mt-1 max-w-2xl">
            Every prompt below is generated live from actual records in the Twiggy database and
            matches your current profile ({diet}
            {allergens.length > 0 ? `, excluding ${allergens.join(', ')}` : ''}). Click any card to
            run it through Genie and inspect the real MCP tool execution.
          </p>
        </div>

        <button
          type="button"
          onClick={onExploreMenu}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-[#EAE7DF] hover:border-[#174D3A] text-[#174D3A] text-[13px] font-semibold cursor-pointer transition-colors"
        >
          <span className="material-symbols-outlined text-[17px]">restaurant_menu</span>
          Explore Menu
        </button>
      </div>

      {coverage && (
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white border border-[#EAE7DF] rounded-2xl p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#777D78]">
              Dataset Catalog
            </p>
            <p className="font-display font-bold text-[22px] text-[#103D2D] mt-1 tabular-nums">
              {coverage.total_restaurants}
            </p>
            <p className="text-[12px] text-[#5A615C]">
              restaurants ({coverage.open_restaurants} open)
            </p>
          </div>
          <div className="bg-white border border-[#EAE7DF] rounded-2xl p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#777D78]">
              Dishes Seeded
            </p>
            <p className="font-display font-bold text-[22px] text-[#103D2D] mt-1 tabular-nums">
              {coverage.total_dishes.toLocaleString()}
            </p>
            <p className="text-[12px] text-[#5A615C]">
              {coverage.base_dish_families} dish families
            </p>
          </div>
          <div className="bg-white border border-[#EAE7DF] rounded-2xl p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#777D78]">
              In {city}
            </p>
            <p className="font-display font-bold text-[22px] text-[#103D2D] mt-1 tabular-nums">
              {cityStats ? cityStats.open_restaurants : 0}
            </p>
            <p className="text-[12px] text-[#5A615C]">
              open kitchens • {cityStats ? cityStats.dish_count : 0} dishes
            </p>
          </div>
          <div className="bg-white border border-[#EAE7DF] rounded-2xl p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#777D78]">
              Price Range
            </p>
            <p className="font-display font-bold text-[22px] text-[#103D2D] mt-1 tabular-nums">
              ₹{coverage.price_range_inr.min}–₹{coverage.price_range_inr.max}
            </p>
            <p className="text-[12px] text-[#5A615C]">7 allergen tags only</p>
          </div>
        </section>
      )}

      {loading ? (
        <div className="bg-white border border-[#EAE7DF] rounded-2xl p-8 text-center text-[13.5px] text-[#777D78]">
          Building live test scenarios from the {city} catalog…
        </div>
      ) : error ? (
        <div className="bg-[#FBECEB] border border-[#C84B45]/25 rounded-2xl p-5 text-[13.5px] text-[#C84B45]">
          {error}
        </div>
      ) : scenarios.length === 0 ? (
        <div className="bg-white border border-[#EAE7DF] rounded-2xl p-8 text-center space-y-2">
          <span className="material-symbols-outlined text-[#174D3A] text-[30px]">location_off</span>
          <p className="font-display font-bold text-[16px] text-[#202722]">
            No live scenarios available for {city}
          </p>
          <p className="text-[13px] text-[#777D78] max-w-md mx-auto">
            The current dataset covers Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune. Switch
            city in the top header to launch verified scenarios.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {scenarios.map((sc) => {
            const colors = CATEGORY_COLORS[sc.category] || { bg: '#F3EFE6', text: '#5A615C' }
            return (
              <article
                key={sc.id}
                className="bg-white border border-[#EAE7DF] hover:border-[#174D3A]/45 rounded-2xl p-4 flex flex-col gap-3 transition-all hover:shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full"
                    style={{ backgroundColor: colors.bg, color: colors.text }}
                  >
                    {sc.category}
                  </span>
                  <span className="text-[11px] font-mono text-[#777D78] bg-[#FAF8F3] px-2 py-0.5 rounded-md border border-[#EAE7DF]">
                    {sc.record_ref}
                  </span>
                </div>

                <div>
                  <h3 className="font-display font-bold text-[15.5px] text-[#202722]">
                    {sc.title}
                  </h3>
                  <p className="mt-1.5 text-[13px] font-medium text-[#103D2D] bg-[#EEF5F0] border border-[#D4E4DA] rounded-xl px-3 py-2">
                    &ldquo;{sc.prompt}&rdquo;
                  </p>
                </div>

                <p className="text-[12.5px] text-[#5A615C] leading-snug flex-1">
                  <span className="font-semibold text-[#202722]">Expected: </span>
                  {sc.expected}
                </p>

                <button
                  type="button"
                  onClick={() => onLaunchPrompt(sc.prompt)}
                  className="w-full py-2.5 rounded-xl bg-[#174D3A] hover:bg-[#103D2D] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">play_arrow</span>
                  Launch in Genie
                </button>
              </article>
            )
          })}
        </div>
      )}

      {coverage && (
        <div className="bg-[#FBF4E6] border border-[#D99A36]/25 rounded-2xl p-4 text-[12.5px] text-[#7A5413] flex items-start gap-2.5">
          <span className="material-symbols-outlined text-[18px] text-[#D99A36] shrink-0 mt-0.5">
            info
          </span>
          <p>
            <strong>Honest data note:</strong> {coverage.allergen_disclaimer} Items absent from the
            catalog (such as plain roti or naan) are never fabricated by Genie.
          </p>
        </div>
      )}
    </div>
  )
}
