import { useState } from 'react'
import type { ToolTraceStep } from '../types'

interface Props {
  steps: ToolTraceStep[]
  streaming?: boolean
}

const STEP_LABELS: Record<string, { running: string; done: string }> = {
  search_restaurants: {
    running: 'Searching restaurants nearby…',
    done: 'Searching restaurants',
  },
  get_menu: {
    running: 'Checking dietary preferences & allergen tags…',
    done: 'Checking dietary preferences & allergen tags',
  },
  add_to_cart: {
    running: 'Updating your cart safely…',
    done: 'Updating your cart',
  },
  view_cart: {
    running: 'Checking your current cart…',
    done: 'Checking your current cart',
  },
  preview_order: {
    running: 'Validating prices, ETA & confirmation token…',
    done: 'Validating order preview',
  },
  place_order: {
    running: 'Placing your confirmed order…',
    done: 'Placing confirmed order',
  },
  track_order: {
    running: 'Fetching live order status…',
    done: 'Fetching order status',
  },
  cancel_order: {
    running: 'Processing cancellation…',
    done: 'Processing cancellation',
  },
}

/**
 * Translate MCP tool inputs into plain, human-friendly checks (no scary raw JSON).
 */
function buildHumanChecks(step: ToolTraceStep): Array<{ label: string; value: string }> {
  const args = step.arguments || {}
  const checks: Array<{ label: string; value: string }> = []

  if (step.tool_name === 'search_restaurants') {
    if (args.city) checks.push({ label: 'Location', value: String(args.city) })
    if (args.cuisine) checks.push({ label: 'Cuisine filter', value: String(args.cuisine) })
    if (args.max_eta_minutes)
      checks.push({ label: 'Max delivery time', value: `${args.max_eta_minutes} mins` })
    if (args.open_only !== undefined)
      checks.push({ label: 'Open kitchens only', value: args.open_only ? 'Yes' : 'No' })
    if (args.min_rating) checks.push({ label: 'Minimum rating', value: `${args.min_rating} ★` })
    if (args.query) checks.push({ label: 'Keyword', value: String(args.query) })
  } else if (step.tool_name === 'get_menu') {
    if (args.respect_profile !== false)
      checks.push({ label: 'Dietary & allergen filter', value: 'Applied from your profile' })
    if (args.max_price_inr)
      checks.push({ label: 'Budget ceiling', value: `Under ₹${args.max_price_inr}` })
    if (args.min_spice !== undefined && args.min_spice !== null)
      checks.push({ label: 'Spice preference', value: `Level ${args.min_spice}+ out of 5` })
    if (Array.isArray(args.exclude_allergens) && args.exclude_allergens.length > 0)
      checks.push({
        label: 'Excluded allergens',
        value: args.exclude_allergens.join(', '),
      })
    checks.push({ label: 'Cross-contact note', value: 'Not tracked in dataset' })
  } else if (step.tool_name === 'add_to_cart') {
    if (args.quantity) checks.push({ label: 'Quantity', value: String(args.quantity) })
    checks.push({
      label: 'Safety checks',
      value: step.is_error
        ? 'Blocked by Twiggy guardrails'
        : 'Open kitchen, diet & allergen checks passed',
    })
  } else if (step.tool_name === 'preview_order') {
    checks.push({ label: 'Confirmation lock', value: 'Single-use ID created (5 min expiry)' })
  } else if (step.tool_name === 'place_order') {
    checks.push({
      label: 'High-value confirmation',
      value: args.high_value_confirmed ? 'Confirmed' : 'Standard order',
    })
  }

  if (step.summary) {
    checks.push({ label: 'Result', value: step.summary })
  }
  return checks
}

export function ToolExecutionCard({ steps, streaming = false }: Props) {
  const [expandedKey, setExpandedKey] = useState<string | null>(null)

  if (!steps.length) return null

  // Deduplicate defensively by execution_id if present.
  const seen = new Set<string>()
  const uniqueSteps = steps.filter((step, idx) => {
    const key = step.execution_id || `${step.tool_name}-${idx}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })

  const anyRunning = uniqueSteps.some((s) => s.status === 'running')

  return (
    <div className="bg-[#EEF5F0] border border-[#D4E4DA] rounded-2xl px-4 py-3 mt-2.5 animate-rise">
      <div className="space-y-1">
        {uniqueSteps.map((step, idx) => {
          const stepKey = step.execution_id || `${step.tool_name}-${idx}`
          const isOpen = expandedKey === stepKey
          const labels = STEP_LABELS[step.tool_name] || {
            running: `${step.tool_name}…`,
            done: step.tool_name,
          }
          const isRunning = step.status === 'running'
          const isError = step.status === 'error'
          const secs =
            step.duration_ms != null ? `${(step.duration_ms / 1000).toFixed(1)}s` : null
          const humanChecks = buildHumanChecks(step)

          return (
            <div key={stepKey}>
              <button
                type="button"
                onClick={() => setExpandedKey(isOpen ? null : stepKey)}
                className="w-full flex items-center justify-between gap-3 py-1.5 px-2 -mx-2 rounded-xl hover:bg-white/60 transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {isRunning ? (
                    <span className="w-4.5 h-4.5 rounded-full border-2 border-[#174D3A]/30 border-t-[#174D3A] animate-spin shrink-0" />
                  ) : (
                    <span
                      className={`material-symbols-outlined filled text-[18px] shrink-0 ${
                        isError ? 'text-[#F47A38]' : 'text-[#1F7A4D]'
                      }`}
                    >
                      {isError ? 'error' : 'check_circle'}
                    </span>
                  )}
                  <span
                    className={`text-[13px] font-medium truncate ${
                      isRunning ? 'text-[#202522]' : 'text-[#2C3A33]'
                    }`}
                  >
                    {isRunning ? labels.running : labels.done}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 text-[12px] tabular-nums">
                  {isRunning ? (
                    <span className="text-[#5A615C] italic">In progress…</span>
                  ) : isError ? (
                    <span className="text-[#8A360B] font-medium">Blocked</span>
                  ) : (
                    <span className="text-[#1F7A4D] font-medium">
                      ✓ Done{secs ? ` • ${secs}` : ''}
                    </span>
                  )}
                  <span className="material-symbols-outlined text-[16px] text-[#777D78]">
                    {isOpen ? 'expand_less' : 'expand_more'}
                  </span>
                </div>
              </button>

              {isOpen && (
                <div className="ml-7 mt-1 mb-2 bg-white/85 border border-[#D4E4DA] rounded-xl px-3.5 py-2.5 space-y-1.5">
                  {humanChecks.map((row, ri) => (
                    <div key={ri} className="flex items-start justify-between gap-3 text-[12px]">
                      <span className="text-[#5A615C] shrink-0">{row.label}</span>
                      <span className="text-[#202522] font-medium text-right">{row.value}</span>
                    </div>
                  ))}

                  {step.result !== undefined && (
                    <details className="pt-1.5 mt-1 border-t border-[#E8E6DF]">
                      <summary className="cursor-pointer text-[11px] font-medium text-[#777D78] hover:text-[#174D3A] select-none">
                        Developer view (raw MCP response)
                      </summary>
                      <pre className="mt-1.5 max-h-36 overflow-auto text-[10.5px] font-mono bg-[#FAF9F6] border border-[#E8E6DF] rounded-lg p-2 whitespace-pre-wrap break-words">
                        {JSON.stringify(step.result, null, 2)}
                      </pre>
                    </details>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {(anyRunning || streaming) && (
        <div className="flex items-center gap-2 pt-2 mt-1 border-t border-[#D4E4DA]/70 text-[12px] text-[#5A615C]">
          <span className="material-symbols-outlined filled text-[#F47A38] text-[15px] animate-pulse">
            auto_awesome
          </span>
          <span>Finding the best options for you…</span>
        </div>
      )}
    </div>
  )
}
