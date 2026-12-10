import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { format, formatDistanceToNow, parseISO } from "date-fns"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Returns today as YYYY-MM-DD in local (browser/server) time, safe for date inputs. */
export function todayISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/** Returns a date N days ago as YYYY-MM-DD in local time. */
export function daysAgoISO(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/** Extracts the YYYY-MM-DD portion from a Date, ISO string, or nullish value. */
export function toDateString(date: Date | string | null | undefined): string {
  if (!date) return ""
  const s = typeof date === "string" ? date : date.toISOString()
  return s.split("T")[0]
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B"
  const k = 1024
  const sizes = ["B", "KB", "MB", "GB"]
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${Number.parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
}

/** Project code: up to 6 digits, numeric only. Used for both client-side input filtering
 * and server-side Zod validation, so the constraint lives in one place. */
export const PROJECT_CODE_REGEX = /^\d{0,6}$/

/** Strips characters that are invalid in filenames on common filesystems (esp. Windows). */
export function sanitizeFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, " ").trim()
}

export function truncateFilename(name: string, maxLength = 32): string {
  if (name.length <= maxLength) return name
  const dot = name.lastIndexOf(".")
  if (dot <= 0) return name.slice(0, maxLength - 3) + "…"
  const ext = name.slice(dot)
  const keep = maxLength - ext.length - 1
  return keep > 0 ? name.slice(0, keep) + "…" + ext : name.slice(0, maxLength - 1) + "…"
}

const dateDisplayPattern = "dd MMM yyyy"

export function formatDate(date: Date | string): string {
  const value = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? parseISO(date) : new Date(date)
  return format(value, dateDisplayPattern)
}

/** Calendar fields retain the stored date regardless of the viewer’s time zone. */
export function formatCalendarDate(date: Date | string): string {
  return formatDate(toDateString(date))
}

export function formatCalendarMonth(month: string): string {
  return format(parseISO(month), "MMM yyyy")
}

export function formatDateTime(date: Date | string, includeSeconds = false): string {
  return format(new Date(date), dateDisplayPattern + (includeSeconds ? ", HH:mm:ss" : ", HH:mm"))
}

export function timeAgo(date: Date | string): string {
  return formatDistanceToNow(new Date(date), { addSuffix: true })
}

function plural(n: number, unit: string): string {
  return `${n} ${unit}${n === 1 ? "" : "s"}`
}

/** Compact, tiered "how long ago" label: "Just updated" within the hour, then hours,
 * days, weeks+days, months, and years — for showing how long a row has sat in its
 * current status at a glance. */
export function statusAgeLabel(date: Date | string): string {
  const diffMs = Math.max(0, Date.now() - new Date(date).getTime())
  const minutes = Math.floor(diffMs / 60_000)
  if (minutes < 60) return "Just updated"
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${plural(hours, "hour")} ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${plural(days, "day")} ago`
  const weeks = Math.floor(days / 7)
  if (weeks < 5) {
    const remDays = days % 7
    return remDays > 0 ? `${plural(weeks, "week")} ${plural(remDays, "day")} ago` : `${plural(weeks, "week")} ago`
  }
  const months = Math.floor(days / 30)
  if (months < 12) return `${plural(months, "month")} ago`
  const years = Math.floor(days / 365)
  return `${plural(years, "year")} ago`
}

// Which date field marks the moment an opportunity entered a given status —
// used to compute "time since current status" in table views.
export const STATUS_ENTERED_FIELD: Record<string, string> = {
  NEW: "createdAt",
  RFQ_RECEIVED: "rfqDate",
  QUOTE_SENT: "quoteSentDate",
  EL_REQUEST_RECEIVED: "elRequestedDate",
  EL_DRAFT_SHARED: "elDraftSharedDate",
  EL_DRAFT_RETURNED: "elDraftReturnedDate",
  EL_SIGNED_SHARED: "elSignedSharedDate",
  EL_FULLY_SIGNED: "elCountersignedDate",
  PENDING_ADVANCE_PAYMENT: "elCountersignedDate",
  IN_PRODUCTION: "advancePaymentDate",
  PRODUCTION: "advancePaymentDate",
  DELIVERED: "deliveredDate",
  CANCELLED: "updatedAt",
}

/** Resolves the "entered current status" timestamp for an opportunity, falling back to
 * `updatedAt` when the status-specific field isn't set (e.g. legacy/inconsistent data). */
export function statusSinceDate(status: string, fields: {
  createdAt: Date
  updatedAt: Date
  rfqDate: Date | null
  quoteSentDate: Date | null
  elRequestedDate: Date | null
  elDraftSharedDate: Date | null
  elDraftReturnedDate: Date | null
  elSignedSharedDate: Date | null
  elCountersignedDate: Date | null
  advancePaymentDate: Date | null
  deliveredDate: Date | null
}): Date {
  const field = STATUS_ENTERED_FIELD[status]
  const value = field ? (fields as unknown as Record<string, Date | null>)[field] : null
  return value ?? fields.updatedAt
}

// Statuses whose "since" date is a real timestamp rather than a pure calendar-date field —
// everything else in STATUS_ENTERED_FIELD is a date-only milestone (see dateOrNull in the
// opportunities API route: date-only strings are stored anchored at UTC midnight, which has
// no meaningful time-of-day, so diffing them against Date.now() would be skewed by the gap
// between UTC midnight and the viewer's local midnight).
const TIMESTAMP_STATUS_FIELDS = new Set(["createdAt", "updatedAt"])

/** True when a status's "since" date comes from a pure calendar-date field rather than a
 * real timestamp — determines whether to use statusAgeLabel or calendarAgeLabel. */
export function isCalendarDateStatus(status: string): boolean {
  const field = STATUS_ENTERED_FIELD[status]
  return field !== undefined && !TIMESTAMP_STATUS_FIELDS.has(field)
}

/** Compact "how long ago" label for a pure calendar-date value (no time-of-day stored) —
 * compares calendar dates instead of raw elapsed milliseconds, so it isn't skewed by the
 * gap between UTC midnight (how the date is anchored in storage) and the viewer's local
 * midnight. See isCalendarDateStatus. */
export function calendarAgeLabel(date: Date | string): string {
  const stored = new Date(date)
  const today = new Date()
  const diffDays = Math.round(
    (Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) -
      Date.UTC(stored.getUTCFullYear(), stored.getUTCMonth(), stored.getUTCDate())) / 86_400_000
  )
  if (diffDays <= 0) return "Today"
  if (diffDays === 1) return "Yesterday"
  if (diffDays < 7) return `${plural(diffDays, "day")} ago`
  const weeks = Math.floor(diffDays / 7)
  if (weeks < 5) {
    const remDays = diffDays % 7
    return remDays > 0 ? `${plural(weeks, "week")} ${plural(remDays, "day")} ago` : `${plural(weeks, "week")} ago`
  }
  const months = Math.floor(diffDays / 30)
  if (months < 12) return `${plural(months, "month")} ago`
  const years = Math.floor(diffDays / 365)
  return `${plural(years, "year")} ago`
}

export function initials(name: string): string {
  // Handle email addresses: use local part before @
  const local = name.includes("@") ? name.split("@")[0] : name
  // Split on dots, hyphens, underscores, or spaces
  const parts = local.split(/[.\-_ ]+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return local.slice(0, 2).toUpperCase()
}

/** Readable full name: passes real names through, and turns an email such as
 * "firstname.lastname@company.com" into "Firstname Lastname". */
export function displayName(name: string): string {
  if (!name.includes("@")) return name
  const parts = name.split("@")[0].split(/[.\-_ ]+/).filter(Boolean)
  return parts.map((p) => p[0].toUpperCase() + p.slice(1)).join(" ") || name
}

export const STATUS_SHORT_LABELS: Record<string, string> = {
  ARCHIVED: "Archived",
  NEW: "Open Opportunity",
  RFQ_RECEIVED: "RFQ Rcvd",
  QUOTE_SENT: "Quoted",
  EL_REQUEST_RECEIVED: "EL Req",
  EL_DRAFT_SHARED: "EL Draft",
  EL_DRAFT_RETURNED: "Draft Returned",
  EL_SIGNED_SHARED: "Signed Shared",
  EL_FULLY_SIGNED: "Countersigned",
  PENDING_ADVANCE_PAYMENT: "Adv. Payment",
  IN_PRODUCTION: "In Prod.",
  PRODUCTION: "In Prod.",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
}

export const STATUS_LABELS: Record<string, string> = {
  ARCHIVED: "Archived Opportunity",
  NEW: "Open Opportunity",
  RFQ_RECEIVED: "RFQ Received",
  QUOTE_SENT: "Quote Sent",
  EL_REQUEST_RECEIVED: "EL Requested",
  EL_DRAFT_SHARED: "EL Draft Shared",
  EL_DRAFT_RETURNED: "EL Draft Returned",
  EL_SIGNED_SHARED: "EL Signed Shared",
  EL_FULLY_SIGNED: "EL Fully Signed",
  PENDING_ADVANCE_PAYMENT: "Pending Advance Payment",
  IN_PRODUCTION: "In Production",
  PRODUCTION: "In Production",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
}

// Statuses available in each workflow stage
export const QUOTE_STATUSES = ["NEW", "RFQ_RECEIVED", "QUOTE_SENT"] as const
export const EL_STATUSES = ["EL_REQUEST_RECEIVED", "EL_DRAFT_SHARED", "EL_DRAFT_RETURNED", "EL_SIGNED_SHARED", "EL_FULLY_SIGNED"] as const
export const PRODUCTION_STATUSES = [
  "PENDING_ADVANCE_PAYMENT",
  "IN_PRODUCTION",
  "PRODUCTION", // legacy
  "DELIVERED",
] as const

/** True once an opportunity's EL is fully signed (or it's moved on to Production). */
export function isOpportunitySigned(status: string): boolean {
  return status === "EL_FULLY_SIGNED" || (PRODUCTION_STATUSES as readonly string[]).includes(status)
}

/** Which list page an opportunity's current status belongs to — used to link/navigate to
 * the right page (Quotes/ELs/Production) for a given opportunity. */
export function opportunityBasePath(status: string): string {
  if ((EL_STATUSES as readonly string[]).includes(status)) return "/els"
  if ((PRODUCTION_STATUSES as readonly string[]).includes(status)) return "/production"
  return "/opportunities"
}

// Grouped for the filter dropdowns
export const STATUS_GROUPS = [
  {
    label: "Quote",
    statuses: QUOTE_STATUSES,
  },
  {
    label: "Engagement Letter",
    statuses: [
      "EL_REQUEST_RECEIVED",
      "EL_DRAFT_SHARED",
      "EL_DRAFT_RETURNED",
      "EL_SIGNED_SHARED",
      "EL_FULLY_SIGNED",
    ],
  },
  {
    label: "Production",
    statuses: ["PENDING_ADVANCE_PAYMENT", "IN_PRODUCTION", "DELIVERED"],
  },
]

export const PENDING_LABELS: Record<string, string> = {
  INTERNAL: "Internal",
  CUSTOMER: "Customer",
  THIRD_PARTY: "Third party",
  NONE: "—",
}

export const WAITING_LABELS: Record<string, string> = {
  INTERNAL: "Internal",
  CUSTOMER: "Customer",
  THIRD_PARTY: "Third party",
  NONE: "None",
}

export const DOC_TYPE_LABELS: Record<string, string> = {
  QUOTE: "Quote",
  EL: "EL",
  FAT: "FAT",
  SAT: "SAT",
  DELIVERY: "Delivery",
  OTHER: "Other",
}

export const DOC_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Draft",
  FINAL: "Final",
}

export const ALL_STATUSES = Object.keys(STATUS_LABELS)

export const PIPELINE_STATUSES = [
  "RFQ_RECEIVED", "QUOTE_SENT",
  "EL_REQUEST_RECEIVED", "EL_DRAFT_SHARED", "EL_DRAFT_RETURNED", "EL_SIGNED_SHARED", "EL_FULLY_SIGNED",
  "PENDING_ADVANCE_PAYMENT", "IN_PRODUCTION", "DELIVERED",
] as const

export function getDropZoneCls(dragging: boolean, hasFile: boolean): string {
  if (dragging) return "border-[#006fff] bg-blue-900/10"
  if (hasFile) return "border-green-400 bg-green-900/10"
  return "border-gray-600 hover:border-gray-500"
}

export function formatAmount(amount: string | number): string {
  return Number(amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function nameFromFile(f: File): string {
  return f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim()
}

export function parseParam(val: string | undefined, fallback: number): number {
  const n = val ? Number.parseInt(val, 10) : Number.NaN
  return Number.isFinite(n) && n > 0 ? n : fallback
}

/** Builds the Prisma `where` for a status-scoped opportunity list (Quotes/ELs/Production).
 * `excludedStatuses` are statuses the user has hidden via the filter — everything else in
 * `defaultStatuses` (that page's full set of relevant statuses) stays visible. Excluding
 * nothing shows active and archived records in that workflow. Default views exclude ARCHIVED. */
export function buildOpportunityWhere(
  query: string,
  excludedStatuses: string[],
  defaultStatuses: readonly string[]
) {
  const visibleStatuses = defaultStatuses.filter((s) => !excludedStatuses.includes(s))
  return {
    AND: [
      query
        ? {
            OR: [
              { title: { contains: query, mode: "insensitive" as const } },
              { customer: { contains: query, mode: "insensitive" as const } },
              { reference: { contains: query, mode: "insensitive" as const } },
              { internalId: { contains: query, mode: "insensitive" as const } },
              { projectCode: { contains: query, mode: "insensitive" as const } },
              { product: { contains: query, mode: "insensitive" as const } },
            ],
          }
        : {},
      { OR: [
        { isArchived: false, status: { in: visibleStatuses as never[] } },
        ...(!excludedStatuses.includes("ARCHIVED") ? [{ isArchived: true, status: { in: defaultStatuses as never[] } }] : []),
      ] },
    ],
  }
}

export const ACTIVE_STATUSES = [
  "NEW",
  "RFQ_RECEIVED",
  "QUOTE_SENT",
  "EL_REQUEST_RECEIVED",
  "EL_DRAFT_SHARED",
  "EL_DRAFT_RETURNED",
  "EL_SIGNED_SHARED",
  "EL_FULLY_SIGNED",
  "PENDING_ADVANCE_PAYMENT",
  "IN_PRODUCTION",
  "PRODUCTION",
]

/** Returns a new Set with `value` removed if present, or added if absent. Never mutates
 * the input, so it is safe to use directly inside a React state updater. */
export function toggleInSet<T>(set: ReadonlySet<T>, value: T): Set<T> {
  const next = new Set(set)
  if (next.has(value)) next.delete(value)
  else next.add(value)
  return next
}
