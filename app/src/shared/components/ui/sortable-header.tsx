import { ChevronUp, ChevronDown, ChevronsUpDown } from "lucide-react"
import { cn } from "@/shared/lib/utils"

export type SortDir = "asc" | "desc"

const HEADER_ALIGN = { left: "text-left", center: "text-center", right: "text-right" } as const
const CONTENT_ALIGN = { left: "", center: "justify-center w-full", right: "justify-end w-full" } as const

export function SortableHeader({
  label, sortKey, currentSort, currentDir, onSort, className, align = "left",
}: {
  readonly label: string
  readonly sortKey: string
  readonly currentSort: string
  readonly currentDir: SortDir
  readonly onSort: (key: string, dir: SortDir) => void
  readonly className?: string
  readonly align?: "left" | "center" | "right"
}) {
  const active = currentSort === sortKey
  const nextDir = active && currentDir === "asc" ? "desc" : "asc"
  const dirIcon = currentDir === "asc"
    ? <ChevronUp size={11} className="flex-shrink-0" />
    : <ChevronDown size={11} className="flex-shrink-0" />
  const sortIcon = active ? dirIcon : <ChevronsUpDown size={11} className="opacity-25 flex-shrink-0" />
  return (
    <th
      scope="col"
      aria-sort={active ? (currentDir === "asc" ? "ascending" : "descending") : undefined}
      onClick={() => onSort(sortKey, nextDir)}
      className={cn(
        "px-4 py-3 text-xs font-semibold text-gray-500 cursor-pointer select-none hover:text-gray-700 transition-colors",
        HEADER_ALIGN[align],
        className
      )}
    >
      <button type="button" className={cn("inline-flex items-center gap-1 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500", CONTENT_ALIGN[align])}>
        {label}
        {sortIcon}
      </button>
    </th>
  )
}

function compareValues(av: unknown, bv: unknown, dir: SortDir): number {
  const order = dir === "asc" ? 1 : -1
  if (av == null && bv == null) return 0
  if (av == null) return order
  if (bv == null) return -order
  if (typeof av === "string" && typeof bv === "string") {
    return dir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av)
  }
  if (dir === "asc") return av > bv ? 1 : -1
  return av < bv ? 1 : -1
}

export function sortRows<T>(data: T[], key: string, dir: SortDir, nullTiebreakKey?: string): T[] {
  return [...data].sort((a, b) => {
    const av = (a as Record<string, unknown>)[key]
    const bv = (b as Record<string, unknown>)[key]
    const primary = compareValues(av, bv, dir)
    if (primary !== 0 || !nullTiebreakKey || av != null || bv != null) return primary
    return compareValues(
      (a as Record<string, unknown>)[nullTiebreakKey],
      (b as Record<string, unknown>)[nullTiebreakKey],
      "desc"
    )
  })
}
