"use client"

import { useEffect, useRef, useState } from "react"
import { Search, X } from "lucide-react"
import { Label } from "@/shared/components/ui/label"

type WorkKind = "opportunities" | "adhoc"

export type InventoryWorkLink = {
  kind: WorkKind
  id: string
  title: string
}

type WorkOption = InventoryWorkLink & {
  customer: string | null
  internalId: string | null
  status: string
}

const workLabels = { opportunities: "Opportunity", adhoc: "Ad Hoc package" }

export function existingWorkLinks(record: {
  readonly opportunity: Omit<InventoryWorkLink, "kind"> | null
  readonly adhocDeliverable: Omit<InventoryWorkLink, "kind"> | null
} | null): InventoryWorkLink[] {
  const links: InventoryWorkLink[] = []
  if (record?.opportunity) links.push({ ...record.opportunity, kind: "opportunities" })
  if (record?.adhocDeliverable) links.push({ ...record.adhocDeliverable, kind: "adhoc" })
  return links
}

export function appendWorkLinks(form: FormData, links: InventoryWorkLink[]) {
  form.append("opportunityId", links.find((link) => link.kind === "opportunities")?.id ?? "")
  form.append("adhocDeliverableId", links.find((link) => link.kind === "adhoc")?.id ?? "")
}

export function InventoryWorkPicker({ id, links, onSelect, onRemove, adhocOnly = false }: {
  readonly id: string
  readonly links: InventoryWorkLink[]
  readonly onSelect: (work: WorkOption) => void
  readonly onRemove: (work: InventoryWorkLink) => void
  readonly adhocOnly?: boolean
}) {
  const [query, setQuery] = useState("")
  const [search, setSearch] = useState<{ query: string; items: WorkOption[]; failed: boolean } | null>(null)
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const q = query.trim()
  const result = search?.query === q ? search : null

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", handleClick)
    return () => document.removeEventListener("mousedown", handleClick)
  }, [])

  useEffect(() => {
    if (q.length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      const kinds: WorkKind[] = adhocOnly ? ["adhoc"] : ["opportunities", "adhoc"]
      const responses = await Promise.allSettled(kinds.map(async (kind) => {
        const res = await fetch(`/api/inventory/${kind}?q=${encodeURIComponent(q)}`, { signal: controller.signal })
        if (!res.ok) throw new Error("Search failed")
        const { items }: { items: Omit<WorkOption, "kind">[] } = await res.json()
        return items.map((item) => ({ ...item, kind }))
      }))
      if (!controller.signal.aborted) {
        setSearch({
          query: q,
          items: responses.flatMap((response) => response.status === "fulfilled" ? response.value : []),
          failed: responses.some((response) => response.status === "rejected"),
        })
      }
    }, 300)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [adhocOnly, q])

  return (
    <div ref={containerRef} className="relative">
      <Label htmlFor={links.length ? undefined : id}>
        {adhocOnly ? "Ad Hoc work package" : "Linked work"} <span className="font-normal text-gray-500">(optional)</span>
      </Label>
      {links.length > 0 ? (
        <div className="space-y-2">
          {links.map((link) => (
            <div key={link.kind} className="flex items-center justify-between px-3 py-2 border border-gray-600 rounded-lg bg-gray-800 text-sm">
              <div className="min-w-0">
                {!adhocOnly && <p className="text-xs text-gray-400">{workLabels[link.kind]}</p>}
                <p className="truncate text-gray-100">{link.title}</p>
              </div>
              <button type="button" aria-label={`Remove link to ${link.title}`} onClick={() => onRemove(link)} className="text-gray-400 hover:text-gray-200 shrink-0 ml-2">
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" />
            <input
              id={id}
              type="text"
              value={query}
              onChange={(e) => {
                if (e.target.value.trim() !== q) setSearch(null)
                setQuery(e.target.value)
                setOpen(true)
              }}
              onFocus={() => setOpen(true)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && open && q.length >= 2) event.preventDefault()
                if (event.key === "Escape" && open && q.length >= 2) {
                  event.stopPropagation()
                  setOpen(false)
                }
              }}
              placeholder={adhocOnly ? "Search Ad Hoc work packages…" : "Search Opportunities and Ad Hoc packages…"}
              className="w-full pl-8 pr-3 py-2 border border-gray-600 rounded-lg text-sm bg-gray-800 text-gray-100 placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {open && q.length >= 2 && (
            <div className="absolute z-10 mt-1 w-full max-h-60 overflow-y-auto bg-gray-800 border border-gray-600 rounded-lg shadow-xl">
              {!result && <p role="status" className="px-3 py-2 text-sm text-gray-500">Searching…</p>}
              {result?.failed && <p role="status" className="px-3 py-2 text-sm text-gray-400">Some search results could not be loaded.</p>}
              {result && !result.failed && result.items.length === 0 && (
                <p className="px-3 py-2 text-sm text-gray-500">No matches</p>
              )}
              {result?.items.map((o) => (
                <button
                  key={`${o.kind}:${o.id}`}
                  type="button"
                  onClick={() => { onSelect(o); setQuery(""); setSearch(null); setOpen(false) }}
                  className="w-full flex flex-col items-start px-3 py-2 text-left text-sm hover:bg-gray-700 transition-colors"
                >
                  <span className="text-gray-100 truncate w-full">{o.title}</span>
                  <span className="text-xs text-gray-400 truncate w-full">
                    {[!adhocOnly && workLabels[o.kind], o.customer, o.internalId].filter(Boolean).join(" · ")}
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
