/** Subtle loading skeleton cards shown while Genie runs MCP discovery tools. */
export function DishSkeletonGrid({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3 pl-0 sm:pl-11 animate-rise" aria-busy="true" aria-label="Loading recommendations">
      <div className="h-4 w-48 rounded-full bg-[#EAE7DF] animate-pulse" />
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {Array.from({ length: count }).map((_, i) => (
          <div
            key={i}
            className="bg-white rounded-2xl border border-[#EAE7DF] overflow-hidden animate-pulse"
          >
            <div className="h-32 bg-[#F3EFE6]" />
            <div className="p-4 space-y-2.5">
              <div className="h-4 w-3/4 rounded bg-[#EAE7DF]" />
              <div className="h-3 w-1/2 rounded bg-[#F3EFE6]" />
              <div className="flex gap-3 pt-1">
                <div className="h-3.5 w-12 rounded bg-[#EAE7DF]" />
                <div className="h-3.5 w-16 rounded bg-[#F3EFE6]" />
              </div>
              <div className="h-5 w-28 rounded-full bg-[#E7F0EC]" />
              <div className="h-8 w-full rounded-xl bg-[#F3EFE6] mt-2" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
