import type { Session } from "next-auth"
import { linkedClientSelection } from "@/modules/clients/data"
import { db } from "@/shared/lib/db"
import { scheduleNotification } from "@/shared/lib/notify"
import { writeLog } from "@/shared/lib/system-log"

export function findAllAgreements(session: Session) {
  return db.adhocAgreement.findMany({
    orderBy: { createdAt: "asc" },
    include: {
      createdBy: { select: { id: true, name: true } },
      deliverables: {
        select: {
          id: true,
          internalId: true,
          createdAt: true,
          title: true,
          status: true,
          isArchived: true,
          approvedAmount: true,
          financeAmount: true,
          approverName: true,
          approvedAt: true,
          deliveredAt: true,
          deliveryNoteRef: true,
          customer: true,
          client: linkedClientSelection(session),
          lineItems: { select: { amount: true } },
          documents: { select: { id: true } },
        },
      },
      documents: {
        orderBy: { uploadedAt: "asc" },
        include: { uploadedBy: { select: { id: true, name: true } } },
      },
    },
  })
}

/**
 * After a line item is added, updated, or deleted, check whether the deliverable
 * should be downgraded because line items now exceed the approved amount.
 *
 * Partial items become APPROVED when line items are covered by the approved amount.
 * Downgrades apply when status is APPROVED or DELIVERED:
 *   - lineTotal > approvedAmount and approvedAmount > 0  → PARTIALLY_APPROVED
 *   - lineTotal > approvedAmount and approvedAmount == 0 → NOT_APPROVED
 * Also clears deliveredAt when downgrading from DELIVERED.
 */
export async function recomputeApprovalStatus(
  deliverableId: string,
  userId: string
): Promise<void> {
  const del = await db.adhocDeliverable.findUnique({
    where: { id: deliverableId },
    include: { lineItems: true },
  })
  if (del?.isArchived) return
  if (del?.status !== "APPROVED" && del?.status !== "DELIVERED" && del?.status !== "PARTIALLY_APPROVED") return

  const lineTotal = del.lineItems.reduce((s, li) => s + Number(li.amount), 0)
  const approvedAmount = Number(del.approvedAmount)
  const covered = lineTotal <= approvedAmount
  if (covered && del.status !== "PARTIALLY_APPROVED") return
  const newStatus = covered ? "APPROVED" : approvedAmount > 0 ? "PARTIALLY_APPROVED" : "NOT_APPROVED"
  if (newStatus === del.status) return

  const statusChange = `Status → ${newStatus}`
  const applied = await db.$transaction(async (tx) => {
    const { count } = await tx.adhocDeliverable.updateMany({
      where: { id: deliverableId, updatedAt: del.updatedAt, isArchived: false },
      data: {
        status: newStatus,
        ...(covered && { approvedAt: del.approvedAt ?? new Date() }),
        ...(del.status === "DELIVERED" && { deliveredAt: null }),
      },
    })
    if (count) await scheduleNotification({
      module: "adhoc", itemId: deliverableId, actorId: userId, title: del.title,
      changes: [statusChange], statusChanges: [statusChange],
    }, tx)
    return count > 0
  })
  if (!applied) return

  const label = newStatus === "NOT_APPROVED" ? "Not Approved" : "Partially Approved"
  const reason = approvedAmount > 0
    ? `line items (${lineTotal.toFixed(2)}) exceed approved amount (${approvedAmount.toFixed(2)})`
    : `line items (${lineTotal.toFixed(2)}) added with no approved amount`
  await writeLog({
    type: "ADHOC_DELIVERABLE_UPDATED",
    message: covered
      ? `"${del.title}" approved — line items are covered by approved amount`
      : `"${del.title}" downgraded to ${label} — ${reason}`,
    userId,
    adhocDeliverableId: deliverableId,
  })
}
