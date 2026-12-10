import { linkedClientSelection } from "@/modules/clients/data"
import { getLinkedClientActivity } from "@/modules/clients/activity"
import { NextRequest, NextResponse } from "next/server"
import { db } from "@/shared/lib/db"
import { requireSession, hasSectionAccess } from "@/shared/lib/api"
import { writeLog } from "@/shared/lib/system-log"
import { AdhocDeliverableStatus, Prisma, type AdhocDeliverable } from "@prisma/client"
import { scheduleNotification } from "@/shared/lib/notify"
import { z } from "zod"

const patchBodySchema = z.object({
  customer: z.string().nullable().optional(),
  poInvoiceReference: z.string().trim().nullable().optional(),
  inventoryIssueOutDate: z.string().date().nullable().optional(),
}).passthrough()

const VALID_STATUSES = Object.values(AdhocDeliverableStatus)

const FULL_INCLUDE = {
  createdBy: { select: { id: true, name: true } },
  agreement: { select: { id: true, title: true, version: true, status: true } },
  lineItems: { orderBy: { createdAt: "asc" as const } },
  documents: {
    orderBy: { uploadedAt: "asc" as const },
    include: { uploadedBy: { select: { id: true, name: true } } },
  },
  systemLogs: {
    orderBy: { createdAt: "desc" as const },
    include: { user: { select: { id: true, name: true } } },
  },
  comments: {
    orderBy: { createdAt: "desc" as const },
    include: { author: { select: { id: true, name: true } } },
  },
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const result = await requireSession()
  if (result.error) return result.error
  if (!hasSectionAccess(result.session, "adhoc", "READ_ONLY"))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const { id } = await params
  const deliverable = await db.adhocDeliverable.findUnique({ where: { id }, include: { ...FULL_INCLUDE, client: linkedClientSelection(result.session) } })

  if (!deliverable) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({
    ...deliverable,
    clientActivity: await getLinkedClientActivity(result.session, deliverable),
    canManageClient: !deliverable.isArchived && hasSectionAccess(result.session, "clients", "FULL") &&
      hasSectionAccess(result.session, "adhoc", "FULL") &&
      (deliverable.status !== "CLOSED_FINANCE" || result.session.user.role === "ADMIN"),
  })
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** A work package that has been delivered (or closed with finance) can no longer be cancelled. */
const NON_CANCELLABLE_STATUSES = ["DELIVERED", "CLOSED_FINANCE"]

function validateBody(body: Record<string, unknown>, currentStatus: string): string | null {
  const { title, status, createdAt, partiallyApprovedAt, approvedAt, deliveredAt, closedFinanceAt, financeAmount } = body
  if (title !== undefined && (typeof title !== "string" || title.trim() === ""))
    return "Title cannot be empty"
  if ("customer" in body && body.customer !== null && typeof body.customer !== "string")
    return "Customer must be text or null"
  if (status !== undefined && !VALID_STATUSES.includes(status as AdhocDeliverableStatus))
    return "Invalid status"
  if (status === "CANCELLED" && NON_CANCELLABLE_STATUSES.includes(currentStatus))
    return "A delivered work package cannot be cancelled"
  const financeError = validateFinanceAmount(financeAmount)
  if (financeError) return financeError
  return validateDates({ createdAt, partiallyApprovedAt, approvedAt, deliveredAt, closedFinanceAt })
}

function validateFinanceAmount(value: unknown): string | null {
  if (value === undefined || value === null) return null
  const amount = Number(value)
  return value === "" || Number.isNaN(amount) || amount < 0 ? "Finance amount must be 0 or more" : null
}

function isValidDate(value: unknown): boolean {
  return typeof value === "string" && !Number.isNaN(Date.parse(value))
}

function validateDates(body: Record<string, unknown>): string | null {
  if (body.createdAt !== undefined && (body.createdAt === null || !isValidDate(body.createdAt)))
    return "createdAt must be a valid date"
  for (const field of ["partiallyApprovedAt", "approvedAt", "deliveredAt", "closedFinanceAt"]) {
    const value = body[field]
    if (value !== undefined && value !== null && !isValidDate(value))
      return `${field} must be a valid date or null`
  }
  return null
}

function buildChanges(
  body: Record<string, unknown>,
  prev: { title: string; status: string; customer: string | null }
): string[] {
  const changes: string[] = []
  if ("customer" in body) {
    const customer = (body.customer as string | null)?.trim() || null
    const customerLabel = customer ? `"${customer}"` : "cleared"
    if (customer !== prev.customer) changes.push(`customer → ${customerLabel}`)
  }
  if (body.status && body.status !== prev.status) changes.push(`status → ${body.status as string}`)
  if (body.title && (body.title as string).trim() !== prev.title)
    changes.push(`title → "${(body.title as string).trim()}"`)
  return changes
}

function parseDateField(value: unknown): Date | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  return new Date(value as string)
}

function autoStatusDates(
  newStatus: AdhocDeliverableStatus,
  prev: { status: string },
  body: Record<string, unknown>
): Record<string, Date | null> {
  const dates: Record<string, Date | null> = {}
  if (newStatus === prev.status) return dates
  const now = new Date()
  if (newStatus === "PARTIALLY_APPROVED" && !("partiallyApprovedAt" in body)) dates.partiallyApprovedAt = now
  if (newStatus === "APPROVED" && !("approvedAt" in body)) dates.approvedAt = now
  if (newStatus === "DELIVERED" && !("deliveredAt" in body)) dates.deliveredAt = now
  if (newStatus === "CLOSED_FINANCE" && !("closedFinanceAt" in body)) dates.closedFinanceAt = now
  return dates
}

async function handleApprove(
  deliverableId: string,
  rawAmount: unknown,
  approverName: unknown,
  userId: string,
  currentLineItems: { amount: unknown }[],
  deliverable: { title: string; status: AdhocDeliverableStatus; partiallyApprovedAt: Date | null; approvedAt: Date | null }
): Promise<NextResponse> {
  const amt = Number(rawAmount)
  if (rawAmount == null || Number.isNaN(amt) || amt < 0)
    return NextResponse.json({ error: "Approved amount is required and must be zero or positive" }, { status: 400 })

  const lineTotal = currentLineItems.reduce((s, li) => s + Number(li.amount), 0)
  const newStatus: AdhocDeliverableStatus = lineTotal > amt ? "PARTIALLY_APPROVED" : "APPROVED"
  const parsedApproverName = typeof approverName === "string" ? approverName.trim() || null : undefined

  const now = new Date()
  await db.adhocDeliverable.update({
    where: { id: deliverableId },
    data: {
      approvedAmount: amt,
      status: newStatus,
      ...(parsedApproverName !== undefined && { approverName: parsedApproverName }),
      partiallyApprovedAt: newStatus === "PARTIALLY_APPROVED" && !deliverable.partiallyApprovedAt ? now : undefined,
      approvedAt: newStatus === "APPROVED" && !deliverable.approvedAt ? now : undefined,
    },
  })

  const partial = newStatus === "PARTIALLY_APPROVED"
    ? ` (partial — line items ${lineTotal.toFixed(2)} exceed approved ${amt.toFixed(2)})`
    : ""
  await writeLog({
    type: "ADHOC_DELIVERABLE_UPDATED",
    message: `"${deliverable.title}" approved at ${amt.toFixed(2)}${partial}`,
    userId,
    adhocDeliverableId: deliverableId,
  })

  await scheduleNotification({
    module: "adhoc",
    itemId: deliverableId,
    actorId: userId,
    title: deliverable.title,
    changes: [`Approved at ${amt.toFixed(2)}${partial}`],
    statusChanges: deliverable.status === newStatus ? [] : [`Status → ${newStatus}`],
  }).catch(() => logNotificationFailure(deliverableId, userId))

  return NextResponse.json({ status: newStatus, approvedAmount: amt })
}

// ─── DELETE ───────────────────────────────────────────────────────────────────

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const result = await requireSession()
  if (result.error) return result.error
  const session = result.session

  if (session.user.role !== "ADMIN")
    return NextResponse.json({ error: "Admin only" }, { status: 403 })

  const { id } = await params
  const deliverable = await db.adhocDeliverable.findUnique({ where: { id } })
  if (!deliverable) return NextResponse.json({ error: "Not found" }, { status: 404 })

  await writeLog({
    type: "ADHOC_DELIVERABLE_UPDATED",
    message: `Work package "${deliverable.title}" deleted by admin`,
    userId: session.user.id,
    adhocDeliverableId: id,
  })

  await db.adhocDeliverable.delete({ where: { id } })

  return NextResponse.json({ ok: true })
}

function logNotificationFailure(deliverableId: string, userId: string) {
  return writeLog({
    type: "ADHOC_DELIVERABLE_UPDATED", message: "Could not queue work package notifications",
    userId, adhocDeliverableId: deliverableId,
  })
}

async function handleRemoveApproval(deliverableId: string, deliverable: { title: string; status: AdhocDeliverableStatus }, userId: string): Promise<NextResponse> {
  await db.adhocDeliverable.update({
    where: { id: deliverableId },
    data: { approvedAmount: 0, status: "NOT_APPROVED", approvedAt: null, partiallyApprovedAt: null },
  })
  await writeLog({
    type: "ADHOC_DELIVERABLE_UPDATED",
    message: `"${deliverable.title}" approval removed`,
    userId,
    adhocDeliverableId: deliverableId,
  })
  await scheduleNotification({
    module: "adhoc",
    itemId: deliverableId,
    actorId: userId,
    title: deliverable.title,
    changes: ["Approval removed"],
    statusChanges: deliverable.status === "NOT_APPROVED" ? [] : ["Status → NOT_APPROVED"],
  }).catch(() => logNotificationFailure(deliverableId, userId))
  return NextResponse.json({ status: "NOT_APPROVED", approvedAmount: 0 })
}

/** Final invoiced amount: an explicit value wins; otherwise default to the approved amount on
 * close, clear it when leaving Closed Finance, and leave it untouched for other edits. */
function resolveFinanceAmount(
  body: Record<string, unknown>,
  deliverable: { status: string; approvedAmount: unknown }
): { financeAmount?: number | null } {
  if (body.financeAmount !== undefined && body.financeAmount !== null)
    return { financeAmount: Number(body.financeAmount) }
  if (body.status === "CLOSED_FINANCE" && deliverable.status !== "CLOSED_FINANCE")
    return { financeAmount: Number(deliverable.approvedAmount) }
  if (deliverable.status === "CLOSED_FINANCE" && body.status !== undefined && body.status !== "CLOSED_FINANCE")
    return { financeAmount: null }
  return {}
}

function buildUpdateData(body: Record<string, unknown>, deliverable: { status: string; approvedAmount: unknown }) {
  const { title, description, status } = body
  const newStatus = status as AdhocDeliverableStatus | undefined
  return {
    ...resolveFinanceAmount(body, deliverable),
    ...(title !== undefined && { title: (title as string).trim() }),
    ...(description !== undefined && { description: (description as string | null)?.trim() || null }),
    ...("customer" in body && { customer: (body.customer as string | null)?.trim() || null }),
    ...("approverName" in body && { approverName: (body.approverName as string | null)?.trim() || null }),
    ...("deliveryNoteRef" in body && { deliveryNoteRef: (body.deliveryNoteRef as string | null)?.trim() || null }),
    ...("poInvoiceReference" in body && { poInvoiceReference: (body.poInvoiceReference as string | null)?.trim() || null }),
    ...("inventoryIssueOutDate" in body && { inventoryIssueOutDate: parseDateField(body.inventoryIssueOutDate) }),
    ...("closedFinanceNote" in body && { closedFinanceNote: (body.closedFinanceNote as string | null)?.trim() || null }),
    ...(newStatus !== undefined && { status: newStatus }),
    ...(newStatus !== undefined && autoStatusDates(newStatus, deliverable, body)),
    ...("createdAt" in body && body.createdAt !== null && { createdAt: new Date(body.createdAt as string) }),
    ...("partiallyApprovedAt" in body && { partiallyApprovedAt: parseDateField(body.partiallyApprovedAt) }),
    ...("approvedAt" in body && { approvedAt: parseDateField(body.approvedAt) }),
    ...("deliveredAt" in body && { deliveredAt: parseDateField(body.deliveredAt) }),
    ...("closedFinanceAt" in body && { closedFinanceAt: parseDateField(body.closedFinanceAt) }),
  }
}

// ─── PATCH ────────────────────────────────────────────────────────────────────

function editRestriction(body: Record<string, unknown>, currentStatus: string, role: string) {
  const deliveryFinanceFields = ["poInvoiceReference", "inventoryIssueOutDate"]
  const editsDeliveryFinance = deliveryFinanceFields.some((field) => field in body)
  const onlyDeliveryFinance = Object.keys(body).length > 0 && Object.keys(body).every((field) => deliveryFinanceFields.includes(field))
  if (editsDeliveryFinance && !["DELIVERED", "CLOSED_FINANCE"].includes(currentStatus))
    return { error: "Delivery and finance fields can only be edited after delivery", status: 400 }

  const isRevertingDelivered = currentStatus === "DELIVERED" && body.status === "APPROVED"
  const isRevertingClosedFinance = currentStatus === "CLOSED_FINANCE" && body.status === "DELIVERED"
  const isLockedStatus = currentStatus === "CLOSED_FINANCE"
  if (isLockedStatus && role !== "ADMIN" && !isRevertingDelivered && !isRevertingClosedFinance && !onlyDeliveryFinance)
    return { error: "Only admins can edit a locked work package", status: 403 }

  return null
}

async function updateArchive(id: string, body: Record<string, unknown>, deliverable: Pick<AdhocDeliverable, "title" | "isArchived">, userId: string) {
  const archive = z.object({ isArchived: z.boolean() }).strict().safeParse(body)
  if (!archive.success) return NextResponse.json({ error: "Send only isArchived as a boolean" }, { status: 400 })
  const updated = await db.adhocDeliverable.update({ where: { id }, data: archive.data })
  if (deliverable.isArchived !== archive.data.isArchived) {
    const message = archive.data.isArchived ? "Archived" : "Unarchived"
    await writeLog({ type: "ADHOC_DELIVERABLE_UPDATED", message: `"${deliverable.title}": ${message}`, userId, adhocDeliverableId: id })
  }
  return NextResponse.json(updated)
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const result = await requireSession()
  if (result.error) return result.error
  const session = result.session
  if (!hasSectionAccess(session, "adhoc", "FULL"))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const { id } = await params
  const deliverable = await db.adhocDeliverable.findUnique({
    where: { id },
    include: { lineItems: true },
  })
  if (!deliverable) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const parsedBody = patchBodySchema.safeParse(await req.json().catch(() => null))
  if (!parsedBody.success)
    return NextResponse.json({ error: parsedBody.error.issues[0].message }, { status: 400 })
  const body = parsedBody.data

  if ("isArchived" in body) return updateArchive(id, body, deliverable, session.user.id)
  if (deliverable.isArchived) return NextResponse.json({ error: "Unarchive before editing this package" }, { status: 409 })

  const restriction = editRestriction(body, deliverable.status, session.user.role)
  if (restriction) return NextResponse.json({ error: restriction.error }, { status: restriction.status })

  if (body.approve === true)
    return handleApprove(id, body.approvedAmount, body.approverName, session.user.id, deliverable.lineItems, deliverable)

  if (body.removeApproval === true)
    return handleRemoveApproval(id, deliverable, session.user.id)

  const validationError = validateBody(body, deliverable.status)
  if (validationError) return NextResponse.json({ error: validationError }, { status: 400 })

  if ("customer" in body && deliverable.clientId) {
    return NextResponse.json({ error: "Change the linked client to update this customer." }, { status: 409 })
  }

  const updated = await db.adhocDeliverable.update({
    where: { id, ...("customer" in body && { clientId: null }) },
    data: buildUpdateData(body, deliverable),
    include: FULL_INCLUDE,
  }).catch((error) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return null
    throw error
  })
  if (!updated) return NextResponse.json({ error: "The work package changed. Refresh and try again." }, { status: 409 })

  const changes = buildChanges(body, deliverable)
  const changeSuffix = changes.length ? `: ${changes.join(", ")}` : ""
  await writeLog({
    type: "ADHOC_DELIVERABLE_UPDATED",
    message: `"${updated.title}" updated${changeSuffix}`,
    userId: session.user.id,
    adhocDeliverableId: id,
  })

  if (changes.length > 0) {
    const statusChanges = changes.filter((c) => c.startsWith("status →"))
    await scheduleNotification({
      module: "adhoc",
      itemId: id,
      actorId: session.user.id,
      title: updated.title,
      changes,
      statusChanges,
    }).catch(() => logNotificationFailure(id, session.user.id))
  }

  return NextResponse.json(updated)
}
