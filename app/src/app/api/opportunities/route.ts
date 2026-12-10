import { ClientConflict, clientTransaction } from "@/modules/clients/data"
import { NextRequest, NextResponse } from "next/server"
import { deleteOpportunitiesWithDeliveryNotes, deliveryErrorResponse } from "@/modules/opportunities/deliveries/server"
import { db } from "@/shared/lib/db"
import { z } from "zod"
import { OpportunityStatus, WaitingOn } from "@prisma/client"
import { requireSession, hasSectionAccess } from "@/shared/lib/api"
import { statusSinceDate, PROJECT_CODE_REGEX } from "@/shared/lib/utils"
import { writeLog } from "@/shared/lib/system-log"

const createSchema = z.object({
  internalId: z.string().optional(),
  title: z.string().min(1),
  customer: z.string().trim().min(1).optional(),
  clientId: z.string().trim().min(1).optional(),
  reference: z.string().optional(),
  projectCode: z.string().regex(PROJECT_CODE_REGEX, "Project code must be up to 6 digits").optional(),
  rfqDate: z.union([z.iso.date(), z.literal("")]).optional(),
  quoteSentDate: z.string().optional(),
  product: z.string().optional(),
  status: z.nativeEnum(OpportunityStatus).optional(),
  waitingOn: z.nativeEnum(WaitingOn).optional(),
  description: z.string().optional(),
}).refine((data) => Boolean(data.clientId || data.customer))

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!hasSectionAccess(session, "opportunities", "READ_ONLY"))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const sp = req.nextUrl.searchParams
  const status = sp.get("status") ?? ""
  const q = sp.get("q")?.trim() ?? ""
  const page = Math.max(1, Number.parseInt(sp.get("page") ?? "1", 10) || 1)
  const perPage = Math.min(200, Math.max(10, Number.parseInt(sp.get("perPage") ?? "50", 10) || 50))

  // Date-range filter for chart drill-downs (queries by a specific date field in a range)
  const DATE_FIELDS = ["rfqDate","quoteSentDate","elRequestedDate","elDraftSharedDate","elDraftReturnedDate",
    "elSignedSharedDate","elCountersignedDate","advancePaymentDate","fatPassedDate","satPassedDate","deliveredDate"]
  const dateField = sp.get("dateField") ?? ""
  const dateFrom = sp.get("dateFrom") ?? ""
  const dateTo = sp.get("dateTo") ?? ""
  const dateCond = dateField && DATE_FIELDS.includes(dateField) && dateFrom && dateTo
    ? { [dateField]: { gte: new Date(dateFrom), lt: new Date(dateTo) } }
    : {}

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = {
    AND: [
      status === "ARCHIVED" ? { isArchived: true } : { isArchived: false, ...(status ? { status } : {}) },
      dateCond,
      q
        ? {
            OR: [
              { title: { contains: q, mode: "insensitive" as const } },
              { customer: { contains: q, mode: "insensitive" as const } },
              { reference: { contains: q, mode: "insensitive" as const } },
              { internalId: { contains: q, mode: "insensitive" as const } },
              { projectCode: { contains: q, mode: "insensitive" as const } },
              { product: { contains: q, mode: "insensitive" as const } },
            ],
          }
        : {},
    ],
  }

  const SORT_FIELDS = [
    "title", "customer", "status", "createdAt", "updatedAt",
    "rfqDate", "quoteSentDate", "elRequestedDate", "elDraftSharedDate", "elDraftReturnedDate",
    "elSignedSharedDate", "elCountersignedDate",
    "advancePaymentDate", "fatPassedDate", "satPassedDate", "deliveredDate",
  ]
  const sortBy = sp.get("sortBy") ?? "updatedAt"
  const sortDir = sp.get("sortDir") === "asc" ? "asc" : ("desc" as const)
  const orderBy = SORT_FIELDS.includes(sortBy) ? { [sortBy]: sortDir } : { updatedAt: "desc" as const }

  const [items, total] = await Promise.all([
    db.opportunity.findMany({
      where,
      select: {
        id: true, internalId: true, title: true, customer: true,
        reference: true, projectCode: true, product: true, status: true, isArchived: true,
        createdAt: true, updatedAt: true,
        rfqDate: true, quoteSentDate: true,
        elRequestedDate: true, elDraftSharedDate: true, elDraftReturnedDate: true,
        elSignedSharedDate: true, elCountersignedDate: true,
        advancePaymentDate: true, fatPassedDate: true,
        satApplicable: true, satPassedDate: true, deliveredDate: true,
        _count: { select: { comments: true, documents: true, deliveries: true } },
      },
      orderBy,
      skip: (page - 1) * perPage,
      take: perPage,
    }),
    db.opportunity.count({ where }),
  ])

  const withStatusSince = items.map((item) => ({
    ...item,
    status: item.isArchived ? "ARCHIVED" : item.status,
    statusSince: statusSinceDate(item.status, item).toISOString(),
  }))

  return NextResponse.json({ items: withStatusSince, total })
}

export async function DELETE(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const body = await req.json().catch(() => ({}))
  const ids: unknown = body.ids
  if (!Array.isArray(ids) || ids.length === 0) {
    return NextResponse.json({ error: "No IDs provided." }, { status: 400 })
  }
  const stringIds = ids.filter((id): id is string => typeof id === "string")

  try {
    return NextResponse.json({ deleted: await deleteOpportunitiesWithDeliveryNotes(stringIds) })
  } catch (error) {
    return deliveryErrorResponse(error)
  }
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!hasSectionAccess(session, "opportunities", "FULL"))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const body = await req.json().catch(() => null)
  const parsed = createSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 })
  }

  const { internalId, title, customer, clientId, reference, projectCode, rfqDate, quoteSentDate, product, status, waitingOn, description } =
    parsed.data

  if (clientId && !hasSectionAccess(session, "clients", "FULL")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  try {
    const opportunity = await clientTransaction(async (tx) => {
      const client = clientId ? await tx.client.findUniqueOrThrow({ where: { id: clientId }, select: { codeName: true } }) : null
      return tx.opportunity.create({
        data: {
          internalId: internalId || null,
          title,
          customer: client?.codeName ?? customer!,
          clientId,
          reference: reference || null,
          projectCode: projectCode || null,
          rfqDate: status !== "NEW" && rfqDate ? new Date(rfqDate) : null,
          quoteSentDate: status !== "NEW" && quoteSentDate ? new Date(quoteSentDate) : null,
          product: product || null,
          status: status ?? "RFQ_RECEIVED",
          waitingOn: waitingOn ?? "INTERNAL",
          description: description || null,
          createdById: session.user.id,
          comments: { create: { content: "Opportunity created", system: true, authorId: session.user.id } },
        },
      })
    })
    await writeLog({
      type: "OPPORTUNITY_CREATED",
      message: `"${opportunity.title}" created`,
      userId: session.user.id,
      opportunityId: opportunity.id,
    })
    if (clientId) await writeLog({
      type: "CLIENT_UPDATED", message: "Linked work to client " + JSON.stringify(opportunity.customer),
      userId: session.user.id, opportunityId: opportunity.id,
    })
    return NextResponse.json(opportunity, { status: 201 })
  } catch (err: unknown) {
    if (err instanceof ClientConflict) return NextResponse.json({ error: err.message }, { status: 409 })
    const code = (err as { code?: string })?.code
    if (clientId && code === "P2025") return NextResponse.json({ error: "The selected client no longer exists." }, { status: 404 })
    if (code === "P2003") {
      return NextResponse.json(
        { error: "Session expired — please sign out and sign back in." },
        { status: 401 }
      )
    }
    return NextResponse.json({ error: "Failed to save opportunity." }, { status: 500 })
  }
}
