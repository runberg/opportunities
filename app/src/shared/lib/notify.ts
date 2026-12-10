import { db } from "./db"
import { enqueueEmails, type OutboxEmail } from "./email-outbox"
import { opportunityBasePath } from "./utils"
import { Prisma, type NotificationLevel, type PendingNotification } from "@prisma/client"

const DEFAULT_OPP_SUBJECT = "Opportunity update: {{title}}"
const DEFAULT_OPP_BODY = [
  "An opportunity has been updated:",
  "",
  "{{internalId}}{{title}}",
  "Customer: {{customer}}",
  "Changed by: {{actor}}",
  "",
  "Changes:",
  "{{changes}}",
  "",
  "{{link}}",
  "",
  "---",
  "This is an auto-generated notification. Please do not reply to this email.",
].join("\n")

const DEFAULT_ADHOC_SUBJECT = "Work package update: {{title}}"
const DEFAULT_ADHOC_BODY = [
  "A work package has been updated:",
  "",
  "{{title}}",
  "Changed by: {{actor}}",
  "",
  "Changes:",
  "{{changes}}",
  "",
  "{{link}}",
  "",
  "---",
  "This is an auto-generated notification. Please do not reply to this email.",
].join("\n")

export type NotificationModule = "opportunity" | "adhoc"

export interface NotificationEvent {
  module: NotificationModule
  itemId: string
  actorId: string
  title: string
  internalId?: string | null
  customer?: string
  changes: string[]
  statusChanges: string[]
}

/**
 * Changes are batched per actor + item: each new change pushes the send time back by the
 * configured delay, so a burst of edits becomes one email. The batch lives in the
 * PendingNotification table (not memory) so a restart or deploy doesn't lose it; the email
 * worker calls flushDueNotifications() once the delay has passed.
 */
export async function scheduleNotification(event: NotificationEvent, tx?: Prisma.TransactionClient): Promise<void> {
  if (event.changes.length === 0) return

  const client = tx ?? db
  const config = await client.smtpConfig.findUnique({ where: { id: "default" } })
  if (!config?.enabled) return

  const key = `${event.actorId}:${event.itemId}`
  const dueAt = new Date(Date.now() + config.notificationDelayMinutes * 60_000)
  const upsert = () => client.pendingNotification.upsert({
    where: { key },
    create: {
      key,
      module: event.module,
      itemId: event.itemId,
      actorId: event.actorId,
      title: event.title,
      internalId: event.internalId ?? null,
      customer: event.customer ?? "",
      changes: event.changes,
      statusChanges: event.statusChanges,
      dueAt,
    },
    update: {
      changes: { push: event.changes },
      statusChanges: { push: event.statusChanges },
      dueAt,
    },
  })

  try {
    await upsert()
  } catch (err: unknown) {
    // Two first changes racing on the same key: one create wins, the other becomes an update.
    if (!tx && err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") await upsert()
    else throw err
  }
}

/** Turns every batch whose delay has passed into outbox emails. Called by the email worker. */
export async function flushDueNotifications(): Promise<void> {
  const due = await db.pendingNotification.findMany({ where: { dueAt: { lte: new Date() } } })
  for (const entry of due) {
    try {
      const emails = await buildEmails(entry)
      await db.$transaction(async (tx) => {
        // Only consume the batch if no change was appended since it was read; otherwise
        // leave it for the next tick so the new change isn't lost.
        const { count } = await tx.pendingNotification.deleteMany({
          where: { id: entry.id, updatedAt: entry.updatedAt },
        })
        if (count === 1) await enqueueEmails(emails, tx)
      })
    } catch (err: unknown) {
      console.error(`Failed to prepare notification ${entry.key}:`, err)
    }
  }
}

/** Drops batches that were waiting when notifications were switched off. */
export async function discardPendingNotifications(): Promise<void> {
  await db.pendingNotification.deleteMany({})
}

function escapeHtml(str: string): string {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#x27;")
}

function applyTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => vars[key] ?? "")
}

function renderHtml(bodyText: string): string {
  const bodyHtml = bodyText
    .split("\n")
    .map((line) => {
      if (line.trim() === "") return "<br>"
      const escaped = escapeHtml(line)
      return `<p style="margin:0 0 4px">${escaped.replace(/(https?:\/\/[^\s<>"&]+)/g, '<a href="$1" style="color:#006fff">$1</a>')}</p>`
    })
    .join("\n")

  return `
    <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#1a1a1a">
      <div style="background:#0a1220;padding:20px 28px;border-radius:8px 8px 0 0">
        <span style="color:#60a5fa;font-size:18px;font-weight:600">Opportunities</span>
        <sup style="color:#fff;font-size:10px;font-weight:700">AI</sup>
      </div>
      <div style="background:#f9fafb;padding:28px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px;font-size:14px;line-height:1.6">
        ${bodyHtml}
      </div>
    </div>
  `
}

function getChangesForLevel(entry: PendingNotification, level: NotificationLevel): string[] | null {
  if (level === "STATUS_CHANGES") {
    return entry.statusChanges.length > 0 ? entry.statusChanges : null
  }
  return entry.changes
}

/** Resolve the destination and public customer label at notification time. */
async function resolveNotificationWork(entry: PendingNotification, appUrl: string) {
  if (entry.module === "opportunity") {
    const opportunity = await db.opportunity.findUnique({
      where: { id: entry.itemId }, select: { status: true, customer: true },
    })
    const path = opportunity ? `${opportunityBasePath(opportunity.status)}?open=${entry.itemId}` : "/opportunities"
    return { link: appUrl ? appUrl + path : "", customer: opportunity?.customer ?? entry.customer }
  }

  const deliverable = await db.adhocDeliverable.findUnique({
    where: { id: entry.itemId }, select: { agreementId: true, customer: true },
  })
  const path = deliverable ? `/adhoc?agreement=${deliverable.agreementId}&deliverable=${entry.itemId}` : "/adhoc"
  return { link: appUrl ? appUrl + path : "", customer: deliverable?.customer ?? entry.customer }
}

async function buildEmails(entry: PendingNotification): Promise<OutboxEmail[]> {
  const config = await db.smtpConfig.findUnique({ where: { id: "default" } })
  if (!config?.enabled) return []

  const isOpp = entry.module === "opportunity"

  const recipients = await db.user.findMany({
    where: {
      active: true,
      id: { not: entry.actorId },
      ...(isOpp
        ? { opportunityNotifications: { not: "NONE" }, OR: [{ role: "ADMIN" }, { opportunitiesAccess: { not: "NONE" } }] }
        : { adhocNotifications: { not: "NONE" }, OR: [{ role: "ADMIN" }, { adhocAccess: { not: "NONE" } }] }),
    },
    select: { email: true, opportunityNotifications: true, adhocNotifications: true },
  })
  if (recipients.length === 0) return []

  const appUrl = process.env.NEXTAUTH_URL ?? ""
  const subjectTemplate =
    (isOpp ? config.opportunityNotificationSubject : config.adhocNotificationSubject) ||
    (isOpp ? DEFAULT_OPP_SUBJECT : DEFAULT_ADHOC_SUBJECT)
  const bodyTemplate =
    (isOpp ? config.opportunityNotificationBody : config.adhocNotificationBody) ||
    (isOpp ? DEFAULT_OPP_BODY : DEFAULT_ADHOC_BODY)

  const [actor, work] = await Promise.all([
    db.user.findUnique({ where: { id: entry.actorId }, select: { name: true } }),
    resolveNotificationWork(entry, appUrl),
  ])

  const baseVars: Record<string, string> = {
    title: entry.title,
    internalId: entry.internalId ? `${entry.internalId} - ` : "",
    customer: work.customer,
    actor: actor?.name ?? "Someone",
    link: work.link,
  }

  const emails: OutboxEmail[] = []
  for (const recipient of recipients) {
    const level = isOpp ? recipient.opportunityNotifications : recipient.adhocNotifications
    const changes = getChangesForLevel(entry, level)
    if (!changes) continue

    const vars = { ...baseVars, changes: changes.map((c) => `• ${c}`).join("\n") }
    const subject = applyTemplate(subjectTemplate, vars)
    const text = applyTemplate(bodyTemplate, vars)
    emails.push({ to: recipient.email, subject, html: renderHtml(text), text, module: entry.module, itemId: entry.itemId })
  }
  return emails
}
