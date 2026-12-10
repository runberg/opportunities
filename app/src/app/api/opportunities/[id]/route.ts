import { unitTypeOption } from "@/modules/opportunities/deliveries/unit-types"
import { linkedClientSelection } from "@/modules/clients/data"
import { getLinkedClientActivity } from "@/modules/clients/activity"
import { NextRequest, NextResponse } from "next/server"
import { db } from "@/shared/lib/db"
import { z } from "zod"
import { type Opportunity, Prisma, OpportunityStatus, WaitingOn } from "@prisma/client"
import { STATUS_LABELS, toDateString, WAITING_LABELS, PROJECT_CODE_REGEX } from "@/shared/lib/utils"
import { requireSession, requireAdmin, hasSectionAccess } from "@/shared/lib/api"
import { writeLog } from "@/shared/lib/system-log"
import { deleteOpportunitiesWithDeliveryNotes, deliveryErrorResponse, shipmentSummary } from "@/modules/opportunities/deliveries/server"
import { scheduleNotification } from "@/shared/lib/notify"

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!hasSectionAccess(session, "opportunities", "READ_ONLY"))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const { id } = await params
  const opportunity = await db.opportunity.findUnique({
    where: { id },
    include: {
      client: linkedClientSelection(session),
      preSalesCosts: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, item: true, estimatedAmount: true, note: true },
      },
      createdBy: { select: { id: true, name: true } },
      comments: {
        include: { author: { select: { id: true, name: true } } },
        orderBy: { createdAt: "asc" },
      },
      documents: {
        include: { uploadedBy: { select: { id: true, name: true } } },
        orderBy: { uploadedAt: "desc" },
      },
      deliveries: {
        orderBy: [{ deliveryYear: "asc" }, { deliveryMonth: "asc" }],
        include: { shipments: { orderBy: [{ deliveredOn: "desc" }, { createdAt: "desc" }], select: shipmentSummary } },
      },
    },
  })

  if (!opportunity) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const deliveryUnitTypes = await db.deliveryUnitType.findMany({ orderBy: { name: "asc" }, select: unitTypeOption })
  const { preSalesCosts, ...details } = opportunity
  return NextResponse.json({
    ...details,
    deliveryUnitTypes,
    clientActivity: await getLinkedClientActivity(session, opportunity),
    preSalesEstimate: {
      items: preSalesCosts,
      total: preSalesCosts.reduce((sum, cost) => sum.plus(cost.estimatedAmount), new Prisma.Decimal(0)).toFixed(2),
    },
    canManageClient: !opportunity.isArchived && hasSectionAccess(session, "clients", "FULL") && hasSectionAccess(session, "opportunities", "FULL"),
  })
}

const updateSchema = z.object({
  internalId: z.string().optional().nullable(),
  title: z.string().min(1).optional(),
  customer: z.string().min(1).optional(),
  reference: z.string().optional().nullable(),
  projectCode: z.string().regex(PROJECT_CODE_REGEX, "Project code must be up to 6 digits").optional().nullable(),
  rfqDate: z.iso.date().optional().nullable(),
  product: z.string().optional().nullable(),
  status: z.nativeEnum(OpportunityStatus).optional(),
  waitingOn: z.nativeEnum(WaitingOn).optional(),
  quoteSentDate: z.string().optional().nullable(),
  elRequestedDate: z.string().optional().nullable(),
  elDraftSharedDate: z.string().optional().nullable(),
  elDraftReturnedDate: z.string().optional().nullable(),
  elSignedSharedDate: z.string().optional().nullable(),
  elCountersignedDate: z.string().optional().nullable(),
  // Production fields
  advancePaymentDate: z.string().optional().nullable(),
  fatDate: z.string().optional().nullable(),
  fatPassedDate: z.string().optional().nullable(),
  satApplicable: z.boolean().optional(),
  satDate: z.string().optional().nullable(),
  satPassedDate: z.string().optional().nullable(),
  deliveredDate: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
})

type ParsedUpdate = z.infer<typeof updateSchema>
type DateFieldKey =
  | "rfqDate" | "quoteSentDate" | "elRequestedDate" | "elDraftSharedDate" | "elDraftReturnedDate" | "elSignedSharedDate"
  | "elCountersignedDate" | "advancePaymentDate" | "fatDate" | "fatPassedDate" | "satDate"
  | "satPassedDate" | "deliveredDate"
type DateFields = Pick<ParsedUpdate, DateFieldKey>
type RestFields = Omit<ParsedUpdate, DateFieldKey>

function dateOrNull(s: string | null | undefined): Date | null | undefined {
  if (s === undefined) return undefined
  return s ? new Date(s) : null
}

function changed(next: string | null | undefined, prev: string | null): boolean {
  return (next ?? null) !== prev
}

function inferAutoStatus(
  existing: Pick<Opportunity, "status" | "advancePaymentDate" | "deliveredDate">,
  dates: Pick<DateFields, "advancePaymentDate" | "deliveredDate">,
  requestedStatus: OpportunityStatus | undefined
): OpportunityStatus | undefined {
  let status = requestedStatus
  if (
    dates.advancePaymentDate &&
    dates.advancePaymentDate !== toDateString(existing.advancePaymentDate) &&
    existing.status === "PENDING_ADVANCE_PAYMENT"
  ) {
    status = "IN_PRODUCTION"
  }
  if (dates.deliveredDate && dates.deliveredDate !== toDateString(existing.deliveredDate)) {
    status = "DELIVERED"
  }
  return status
}

function elRequestedMessage(status: OpportunityStatus, date: string): string {
  return status === "QUOTE_SENT"
    ? `Quote accepted — EL requested (${date})`
    : `Quote skipped — EL requested (${date})`
}

function buildMilestoneEvents(existing: Opportunity, dates: DateFields, firstOnly = false): string[] {
  function changedMilestone(field: DateFieldKey) {
    const previous = existing[field]
    return dates[field] && (firstOnly ? !previous : dates[field] !== toDateString(previous))
  }

  const events: string[] = []
  if (changedMilestone("quoteSentDate"))
    events.push(`Quote marked as sent (${dates.quoteSentDate})`)
  if (dates.elRequestedDate && changedMilestone("elRequestedDate"))
    events.push(elRequestedMessage(existing.status, dates.elRequestedDate))
  if (changedMilestone("elCountersignedDate"))
    events.push(`EL countersigned (${dates.elCountersignedDate})`)
  if (changedMilestone("advancePaymentDate"))
    events.push(`Advance payment confirmed (${dates.advancePaymentDate})`)
  if (changedMilestone("fatPassedDate"))
    events.push(`FAT passed (${dates.fatPassedDate})`)
  if (changedMilestone("satPassedDate"))
    events.push(`SAT passed (${dates.satPassedDate})`)
  if (changedMilestone("deliveredDate"))
    events.push(`Marked as delivered (${dates.deliveredDate})`)
  return events
}

function buildSimpleFieldEvents(existing: Opportunity, rest: RestFields): string[] {
  const satMsg = rest.satApplicable ? `SAT marked as applicable` : `SAT marked as not applicable`
  const events: string[] = []
  if (rest.title !== undefined && rest.title !== existing.title)
    events.push(`Title changed to "${rest.title}"`)
  if (rest.customer !== undefined && rest.customer !== existing.customer)
    events.push(`Customer changed to "${rest.customer}"`)
  if (rest.waitingOn !== undefined && rest.waitingOn !== existing.waitingOn)
    events.push(`Waiting on set to "${WAITING_LABELS[rest.waitingOn] ?? rest.waitingOn}"`)
  if (rest.satApplicable !== undefined && rest.satApplicable !== existing.satApplicable)
    events.push(satMsg)
  return events
}

function buildNullableFieldEvents(existing: Opportunity, rest: RestFields): string[] {
  const msgs = {
    product: rest.product ? `Product set to "${rest.product}"` : `Product cleared`,
    internalId: rest.internalId ? `Internal ID set to "${rest.internalId}"` : `Internal ID cleared`,
    reference: rest.reference ? `Reference set to "${rest.reference}"` : `Reference cleared`,
    projectCode: rest.projectCode ? `Project code set to "${rest.projectCode}"` : `Project code cleared`,
    description: rest.description ? `Details updated` : `Details cleared`,
  }
  const events: string[] = []
  if (rest.product !== undefined && changed(rest.product, existing.product)) events.push(msgs.product)
  if (rest.internalId !== undefined && changed(rest.internalId, existing.internalId)) events.push(msgs.internalId)
  if (rest.reference !== undefined && changed(rest.reference, existing.reference)) events.push(msgs.reference)
  if (rest.projectCode !== undefined && changed(rest.projectCode, existing.projectCode)) events.push(msgs.projectCode)
  if (rest.description !== undefined && changed(rest.description, existing.description)) events.push(msgs.description)
  return events
}

function scheduledDateEvent(
  next: string | null | undefined,
  prev: Date | null,
  setMessage: (value: string) => string,
  clearMessage: string
): string | null {
  if (next === undefined || next === toDateString(prev)) return null
  return next ? setMessage(next) : clearMessage
}

function buildScheduledDateEvents(existing: Opportunity, dates: DateFields): string[] {
  const events = [
    scheduledDateEvent(dates.rfqDate, existing.rfqDate, (v) => `RFQ date set to ${v}`, `RFQ date cleared`),
    scheduledDateEvent(dates.elDraftSharedDate, existing.elDraftSharedDate, (v) => `EL draft shared date set to ${v}`, `EL draft shared date cleared`),
    scheduledDateEvent(dates.elDraftReturnedDate, existing.elDraftReturnedDate, (v) => `EL draft returned with comments (${v})`, `EL draft returned date cleared`),
    scheduledDateEvent(dates.elSignedSharedDate, existing.elSignedSharedDate, (v) => `EL signed shared date set to ${v}`, `EL signed shared date cleared`),
    scheduledDateEvent(dates.fatDate, existing.fatDate, (v) => `FAT scheduled for ${v}`, `FAT scheduled date cleared`),
    scheduledDateEvent(dates.satDate, existing.satDate, (v) => `SAT scheduled for ${v}`, `SAT scheduled date cleared`),
  ]
  return events.filter((e): e is string => e !== null)
}

function buildStatusNotifications(existing: Opportunity, dates: DateFields, events: string[]): string[] {
  const newElMilestones = {
    elDraftSharedDate: existing.elDraftSharedDate ? undefined : dates.elDraftSharedDate || undefined,
    elDraftReturnedDate: existing.elDraftReturnedDate ? undefined : dates.elDraftReturnedDate || undefined,
    elSignedSharedDate: existing.elSignedSharedDate ? undefined : dates.elSignedSharedDate || undefined,
  }
  return [
    ...events.filter((event) => event.startsWith("Status changed")),
    ...buildMilestoneEvents(existing, dates, true),
    ...buildScheduledDateEvents(existing, newElMilestones),
  ]
}

function buildChangeEvents(
  existing: Opportunity,
  dates: DateFields,
  rest: RestFields,
  prevStatus: OpportunityStatus,
  nextStatus: OpportunityStatus
): string[] {
  const events: string[] = []
  if (nextStatus !== prevStatus)
    events.push(`Status changed from "${STATUS_LABELS[prevStatus] ?? prevStatus}" to "${STATUS_LABELS[nextStatus] ?? nextStatus}"`)
  events.push(
    ...buildMilestoneEvents(existing, dates),
    ...buildSimpleFieldEvents(existing, rest),
    ...buildNullableFieldEvents(existing, rest),
    ...buildScheduledDateEvents(existing, dates),
  )
  return events
}

async function updateArchive(id: string, body: Record<string, unknown>, existing: Pick<Opportunity, "title" | "isArchived">, userId: string) {
  const archive = z.object({ isArchived: z.boolean() }).strict().safeParse(body)
  if (!archive.success) return NextResponse.json({ error: "Send only isArchived as a boolean" }, { status: 400 })
  const updated = await db.opportunity.update({ where: { id }, data: archive.data })
  if (existing.isArchived !== archive.data.isArchived) {
    const message = archive.data.isArchived ? "Archived" : "Unarchived"
    await writeLog({ type: "OPPORTUNITY_UPDATED", message: `"${existing.title}": ${message}`, userId, opportunityId: id })
    await db.comment.create({ data: { content: message, system: true, opportunityId: id, authorId: userId } })
  }
  return NextResponse.json(updated)
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!hasSectionAccess(session, "opportunities", "FULL"))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const { id } = await params
  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  const parsed = updateSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 })

  const existing = await db.opportunity.findUnique({ where: { id } })
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 })

  if ("isArchived" in body) return updateArchive(id, body, existing, session.user.id)
  if (existing.isArchived) return NextResponse.json({ error: "Unarchive before editing this package" }, { status: 409 })

  const {
    rfqDate, quoteSentDate, elRequestedDate, elDraftSharedDate, elDraftReturnedDate, elSignedSharedDate, elCountersignedDate,
    advancePaymentDate, fatDate, fatPassedDate, satDate, satPassedDate, deliveredDate,
    ...rest
  } = parsed.data

  if (rest.customer !== undefined && existing.clientId) {
    return NextResponse.json({ error: "Change the linked client to update this customer." }, { status: 409 })
  }

  const dates: DateFields = {
    rfqDate, quoteSentDate, elRequestedDate, elDraftSharedDate, elDraftReturnedDate, elSignedSharedDate, elCountersignedDate,
    advancePaymentDate, fatDate, fatPassedDate, satDate, satPassedDate, deliveredDate,
  }

  const prevStatus = existing.status
  const autoStatus = inferAutoStatus(existing, dates, rest.status)
  const nextStatus = autoStatus ?? existing.status

  if (existing.status === "NEW" && !["NEW", "RFQ_RECEIVED", "CANCELLED"].includes(nextStatus)) {
    return NextResponse.json({ error: "Record the RFQ before moving to a later stage." }, { status: 409 })
  }
  if (existing.status === "NEW" && nextStatus === "RFQ_RECEIVED" && !rfqDate) {
    return NextResponse.json({ error: "Enter the date the RFQ was received." }, { status: 400 })
  }
  const hasLaterMilestone = Object.entries(dates).some(([field, value]) => field !== "rfqDate" && value)
  if ((nextStatus === "NEW" && (existing.status !== "NEW" || rfqDate)) ||
      (existing.status === "NEW" && hasLaterMilestone)) {
    return NextResponse.json({ error: "An Open Opportunity starts before the RFQ and quote milestones." }, { status: 409 })
  }

  const events = buildChangeEvents(existing, dates, rest, prevStatus, nextStatus)
  const statusChanges = buildStatusNotifications(existing, dates, events)
  const updated = await db.$transaction(async (tx) => {
    const saved = await tx.opportunity.update({
      where: {
        id, ...(rest.customer !== undefined && { clientId: null }),
        updatedAt: existing.updatedAt,
      },
      data: {
        ...rest,
        rfqDate: dateOrNull(rfqDate),
        quoteSentDate: dateOrNull(quoteSentDate),
        elRequestedDate: dateOrNull(elRequestedDate),
        elDraftSharedDate: dateOrNull(elDraftSharedDate),
        elDraftReturnedDate: dateOrNull(elDraftReturnedDate),
        elSignedSharedDate: dateOrNull(elSignedSharedDate),
        elCountersignedDate: dateOrNull(elCountersignedDate),
        advancePaymentDate: dateOrNull(advancePaymentDate),
        fatDate: dateOrNull(fatDate),
        fatPassedDate: dateOrNull(fatPassedDate),
        satDate: dateOrNull(satDate),
        satPassedDate: dateOrNull(satPassedDate),
        deliveredDate: dateOrNull(deliveredDate),
        status: autoStatus ?? rest.status,
        waitingOn: rest.waitingOn,
      },
    })
    if (events.length > 0) {
      await tx.comment.createMany({
        data: events.map((content) => ({ content, system: true, opportunityId: id, authorId: session.user.id })),
      })
      await scheduleNotification({
        module: "opportunity", itemId: id, actorId: session.user.id, title: saved.title,
        internalId: saved.internalId, customer: saved.customer, changes: events, statusChanges,
      }, tx)
    }
    return saved
  }).catch((error) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2025", "P2002"].includes(error.code)) return null
    throw error
  })
  if (!updated) return NextResponse.json({ error: "The opportunity changed. Refresh and try again." }, { status: 409 })

  if (events.length > 0) {
    await writeLog({
      type: "OPPORTUNITY_UPDATED",
      message: `"${existing.title}": ${events.join("; ")}`,
      userId: session.user.id,
      opportunityId: id,
    })
  }

  return NextResponse.json(updated)
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdmin()
  if (error) return error

  const { id } = await params
  try {
    const count = await deleteOpportunitiesWithDeliveryNotes([id])
    return count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 })
  } catch (error) {
    return deliveryErrorResponse(error)
  }
}
