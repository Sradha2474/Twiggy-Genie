import type { AllergenState } from '../types'

interface Props {
  userAllergens: string[]
  dishAllergens: string[]
  conflicts: string[]
  crossContactVerified?: boolean
  unavailable?: boolean
  allergenState?: AllergenState
}

/**
 * Honest per-dish allergen display based on real dataset tags (never stuck on one example):
 * Explicit states: contains | may_contain | cross_contact_unverified | not_listed
 */
export function AllergenBadge({
  userAllergens,
  dishAllergens,
  conflicts,
  crossContactVerified = false,
  unavailable = false,
  allergenState,
}: Props) {
  const effectiveConflicts = allergenState?.conflicts?.length ? allergenState.conflicts : conflicts
  const status = allergenState?.status

  if (status === 'contains' || effectiveConflicts.length > 0) {
    return (
      <span
        role="status"
        title={`Contains allergen(s) matching your profile: ${effectiveConflicts.join(', ')}.`}
        className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FBECEB] text-[#C84B45] border border-[#C84B45]/20"
      >
        <span className="material-symbols-outlined filled text-[12px]">error</span>
        Contains {effectiveConflicts.join(', ')}
      </span>
    )
  }

  if (status === 'may_contain') {
    const mayList = allergenState?.may_contain || []
    return (
      <span
        role="status"
        title={`May contain: ${mayList.join(', ')}. Verify directly with the restaurant.`}
        className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FBF4E6] text-[#9A6B1A] border border-[#D99A36]/25"
      >
        <span className="material-symbols-outlined text-[12px] text-[#D99A36]">warning</span>
        May contain {mayList.join(', ')}
      </span>
    )
  }

  if (unavailable) {
    return (
      <span
        role="status"
        title="Allergen metadata is unavailable for this item. Please verify with the restaurant."
        className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FBF4E6] text-[#9A6B1A] border border-[#D99A36]/25"
      >
        <span className="material-symbols-outlined text-[12px]">help</span>
        Allergen info unavailable
      </span>
    )
  }

  const verified = allergenState ? allergenState.cross_contact_verified : crossContactVerified
  const tooltip = verified
    ? 'Verified against restaurant allergen declaration.'
    : userAllergens.length > 0
    ? `Checked against your profile (${userAllergens.join(', ')}). Kitchen cross-contact is not verified.`
    : 'Based on the 7 allergen tags in Twiggy dataset. Kitchen cross-contact is not verified.'

  // Always show actual dish allergens honestly rather than only repeating one example tag.
  if (dishAllergens.length > 0) {
    return (
      <span
        role="status"
        title={tooltip}
        className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#FBF4E6] text-[#7A5413] border border-[#D99A36]/25"
      >
        <span className="material-symbols-outlined text-[12px] text-[#D99A36]">info</span>
        Contains {dishAllergens.join(', ')}
      </span>
    )
  }

  if (status === 'cross_contact_unverified' || !verified) {
    return (
      <span
        role="status"
        title={tooltip}
        className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#F3EFE6] text-[#5A615C] border border-[#EAE7DF]"
      >
        <span className="material-symbols-outlined text-[12px] text-[#777D78]">verified_user</span>
        Not listed • Cross-contact unverified
      </span>
    )
  }

  return (
    <span
      role="status"
      title={tooltip}
      className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#EBF4EE] text-[#26834A] border border-[#26834A]/20"
    >
      <span className="material-symbols-outlined filled text-[12px]">check_circle</span>
      Not listed (verified)
    </span>
  )
}
