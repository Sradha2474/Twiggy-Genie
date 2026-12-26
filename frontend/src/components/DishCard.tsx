import { useEffect, useState } from 'react'
import { getDishCategoryMeta, resolveDishImage, spiceLabel } from '../lib/images'
import type { Dish } from '../types'
import { AllergenBadge } from './AllergenBadge'

interface Props {
  dish: Dish
  quantityInCart: number
  isSaved: boolean
  userAllergens: string[]
  variantIndex?: number
  onAdd: (dish: Dish) => void
  onUpdateQty: (dishId: string, qty: number) => void
  onToggleSave: (dish: Dish) => void
}

function VegPill({ type }: { type: Dish['veg_type'] }) {
  const color = type === 'veg' ? '#174D3A' : type === 'egg' ? '#B45309' : '#B91C1C'
  const label = type === 'veg' ? 'Veg' : type === 'egg' ? 'Egg' : 'Non-veg'
  return (
    <span className="inline-flex items-center gap-1 bg-white/95 backdrop-blur-xs text-[11px] font-semibold px-2 py-0.5 rounded-full shadow-sm">
      <span
        className="w-3 h-3 rounded-[2px] border flex items-center justify-center shrink-0"
        style={{ borderColor: color }}
      >
        <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: color }} />
      </span>
      <span style={{ color }}>{label}</span>
    </span>
  )
}

export function DishCard({
  dish,
  quantityInCart,
  isSaved,
  userAllergens,
  variantIndex,
  onAdd,
  onUpdateQty,
  onToggleSave,
}: Props) {
  const inCart = quantityInCart > 0
  const imageSrc = resolveDishImage(dish, variantIndex)
  const categoryFallback = getDishCategoryMeta(dish.name)
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null)

  useEffect(() => {
    // Reset only when this card's resolved URL changes (keeps cards fully independent).
    setFailedSrc((prev) => (prev === imageSrc ? prev : null))
    setLoadedSrc((prev) => (prev === imageSrc ? prev : null))
  }, [imageSrc])

  const showFallback = !imageSrc || failedSrc === imageSrc
  const isLoaded = Boolean(imageSrc && loadedSrc === imageSrc)

  return (
    <article
      className={`bg-white rounded-2xl border overflow-hidden flex flex-col transition-all hover:shadow-md animate-rise ${
        inCart ? 'border-[#174D3A] ring-1 ring-[#174D3A]/15' : 'border-[#E8E6DF]'
      }`}
    >
      <div
        className="relative h-44 overflow-hidden shrink-0"
        style={{ backgroundColor: categoryFallback.bg }}
      >
        {showFallback ? (
          <div
            role="img"
            aria-label={`${dish.name} (${categoryFallback.label})`}
            className="w-full h-full flex flex-col items-center justify-center gap-1.5 select-none"
            style={{ backgroundColor: categoryFallback.bg, color: categoryFallback.fg }}
          >
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center border shadow-xs bg-white/80"
              style={{ borderColor: `${categoryFallback.accent}40` }}
            >
              <span
                className="material-symbols-outlined filled text-[26px]"
                style={{ color: categoryFallback.accent }}
              >
                {categoryFallback.icon}
              </span>
            </div>
            <span className="text-[11px] font-semibold tracking-wide opacity-85">
              {categoryFallback.label}
            </span>
          </div>
        ) : (
          <>
            {!isLoaded && (
              <div
                aria-hidden="true"
                className="absolute inset-0 animate-pulse"
                style={{ backgroundColor: categoryFallback.bg }}
              />
            )}
            <img
              src={imageSrc}
              alt={dish.name}
              loading="lazy"
              onLoad={() => setLoadedSrc(imageSrc)}
              onError={() => setFailedSrc(imageSrc)}
              className={`w-full h-full object-cover hover:scale-[1.03] transition-all duration-300 ${
                isLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </>
        )}
        <button
          type="button"
          onClick={() => onToggleSave(dish)}
          aria-label={isSaved ? 'Remove bookmark' : 'Save dish'}
          className={`absolute top-2 left-2 w-7 h-7 rounded-full flex items-center justify-center shadow-sm transition-colors cursor-pointer ${
            isSaved
              ? 'bg-[#174D3A] text-white'
              : 'bg-white/90 text-[#202522] hover:bg-[#E7F0EC]'
          }`}
        >
          <span className={`material-symbols-outlined text-[15px] ${isSaved ? 'filled' : ''}`}>
            bookmark
          </span>
        </button>
        <div className="absolute top-2 right-2">
          <VegPill type={dish.veg_type} />
        </div>
      </div>

      <div className="p-3.5 flex flex-col flex-1 gap-1.5">
        <h3 className="font-display font-bold text-[15px] leading-snug text-[#202522] truncate">
          {dish.name}
        </h3>
        <p className="text-[12px] text-[#777D78] truncate">
          {dish.restaurant_name} • <span className="text-[#202522] font-medium">★ {dish.rating.toFixed(1)}</span>
        </p>

        <div className="flex items-center gap-3 text-[12.5px] font-semibold text-[#202522] tabular-nums pt-0.5">
          <span>₹{dish.price_inr}</span>
          {dish.eta_minutes !== null && (
            <span className="inline-flex items-center gap-1 text-[#5A615C] font-medium">
              <span className="material-symbols-outlined text-[14px]">schedule</span>
              {dish.eta_minutes} mins
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <AllergenBadge
            userAllergens={userAllergens}
            dishAllergens={dish.allergens}
            conflicts={dish.allergen_conflicts}
            crossContactVerified={dish.cross_contact_verified}
            allergenState={dish.allergen_state}
          />
          {dish.spice_level >= 3 && (
            <span className="inline-flex items-center gap-0.5 text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#F3EFE6] text-[#777D78]">
              <span className="material-symbols-outlined filled text-[12px] text-[#F47A38]">
                local_fire_department
              </span>
              {spiceLabel(dish.spice_level)}
            </span>
          )}
        </div>

        <p className="text-[11.5px] text-[#777D78] leading-snug line-clamp-1 flex-1 pt-0.5">
          {dish.jain_friendly ? 'Jain-friendly • ' : ''}
          Prep {dish.prep_minutes}m • Cross-contact unverified.
        </p>

        <div className="pt-1.5 mt-auto">
          {!dish.restaurant_is_open ? (
            <button
              type="button"
              disabled
              className="w-full py-2 rounded-xl bg-[#EAE7DE] text-[#777D78] text-[12.5px] font-semibold cursor-not-allowed"
            >
              Closed
            </button>
          ) : inCart ? (
            <div className="w-full flex items-center justify-between bg-[#EEF5F0] border border-[#174D3A]/30 rounded-xl px-1 py-0.5">
              <button
                type="button"
                onClick={() => onUpdateQty(dish.id, quantityInCart - 1)}
                className="w-7 h-7 rounded-lg hover:bg-white flex items-center justify-center text-[#174D3A] cursor-pointer"
                aria-label="Decrease quantity"
              >
                <span className="material-symbols-outlined text-[16px]">remove</span>
              </button>
              <span className="text-[12px] font-semibold text-[#174D3A] tabular-nums">
                In cart ({quantityInCart})
              </span>
              <button
                type="button"
                onClick={() => onUpdateQty(dish.id, quantityInCart + 1)}
                className="w-7 h-7 rounded-lg hover:bg-white flex items-center justify-center text-[#174D3A] cursor-pointer"
                aria-label="Increase quantity"
              >
                <span className="material-symbols-outlined text-[16px]">add</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onAdd(dish)}
              className="w-full py-2 rounded-xl bg-[#F47A38] hover:bg-[#E56928] text-white text-[12.5px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <span className="material-symbols-outlined text-[16px]">shopping_cart</span>
              Add to Cart
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
