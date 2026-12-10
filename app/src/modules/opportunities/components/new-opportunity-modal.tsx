"use client"

import { useState } from "react"
import { X } from "lucide-react"
import { QUOTE_STATUSES, STATUS_LABELS, todayISO } from "@/shared/lib/utils"
import { ClientLinkPicker, type ClientChoice } from "@/shared/components/clients/client-work-link"
import { Button } from "@/shared/components/ui/button"
import { FormField } from "@/shared/components/ui/form-field"
import { DatePicker } from "@/shared/components/ui/date-picker"
import { useAutoFocus } from "@/shared/lib/use-autofocus"
import { FORM_INPUT_CLS, FORM_TEXTAREA_CLS } from "@/shared/components/ui/form-styles"

interface NewOpportunityModalProps {
  readonly canLinkClient: boolean
  readonly onClose: () => void
  readonly onCreated: (newId: string) => void
}

interface NewForm {
  title: string
  status: string
  internalId: string
  reference: string
  projectCode: string
  customer: string
  product: string
  rfqDate: string
  description: string
}

export function NewOpportunityModal({ canLinkClient, onClose, onCreated }: NewOpportunityModalProps) {
  const [form, setForm] = useState<NewForm>({
    title: "",
    status: "RFQ_RECEIVED",
    internalId: "",
    reference: "",
    projectCode: "",
    customer: "",
    product: "",
    rfqDate: todayISO(),
    description: "",
  })
  const [client, setClient] = useState<ClientChoice | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const canCreate = Boolean(form.title.trim() && (client || form.customer.trim()))
  const titleRef = useAutoFocus<HTMLInputElement>()

  function setField(field: keyof NewForm, value: string) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function handleCreate() {
    if (!canCreate) return
    setSaving(true)
    setError("")

    try {
      const res = await fetch("/api/opportunities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, ...(client && { clientId: client.id, customer: undefined }), rfqDate: form.status === "NEW" ? undefined : form.rfqDate }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data.error ?? "Failed to create opportunity.")
        return
      }
      const data = await res.json()
      onCreated(data.id)
    } catch {
      setError("Could not reach the portal. Check the opportunities list before retrying.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close"
        className="fixed inset-0 bg-black/40 cursor-default"
        onClick={onClose}
      />

      {/* Modal panel */}
      <div className="relative bg-gray-800 rounded-2xl shadow-2xl w-full max-w-3xl overflow-y-auto max-h-[90vh]">
          {/* Top bar */}
          <div className="flex items-center justify-between px-6 py-3 border-b border-gray-700">
            <span className="text-xs text-gray-500 font-medium tracking-wide uppercase">
              New Opportunity
            </span>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-gray-400 hover:text-gray-300 hover:bg-gray-700 rounded-lg transition-colors"
            >
              <X size={17} />
            </button>
          </div>

          {/* Body */}
          <div className="px-6 py-6">
            {/* Title */}
            <div className="mb-5">
              <input
                ref={titleRef}
                value={form.title}
                onChange={(e) => setField("title", e.target.value)}
                placeholder="Opportunity title"
                className="w-full text-2xl font-semibold text-gray-100 bg-gray-700 border border-gray-600 rounded-md px-3 py-2 focus:outline-none focus:border-[#006fff] focus:bg-gray-600 leading-tight placeholder-gray-500 transition-colors"
              />

              {/* Status + Pending + ID + Ref inline */}
              <div className="flex flex-wrap items-center gap-2 mt-3">
                <select
                  aria-label="Starting stage"
                  value={form.status}
                  onChange={(e) => setField("status", e.target.value)}
                  className="px-3 py-1 border border-gray-600 rounded-full text-xs font-medium bg-gray-700 text-gray-100 focus:outline-none focus:ring-1 focus:ring-gray-500"
                >
                  {QUOTE_STATUSES.map((s) => (
                    <option key={s} value={s}>{STATUS_LABELS[s]}</option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5 px-3 py-1 border border-gray-600 rounded-full bg-gray-700 field-focus-within cursor-text">
                  <span className="text-xs text-gray-500 shrink-0">ID</span>
                  <input
                    value={form.internalId}
                    onChange={(e) => setField("internalId", e.target.value)}
                    maxLength={10}
                    placeholder="0000"
                    className="text-xs font-medium text-gray-100 bg-transparent outline-none w-14"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 px-3 py-1 border border-gray-600 rounded-full bg-gray-700 field-focus-within cursor-text">
                  <span className="text-xs text-gray-500 shrink-0">Ref.</span>
                  <input
                    value={form.reference}
                    onChange={(e) => setField("reference", e.target.value)}
                    placeholder="BTL-XXXXXXXX"
                    className="text-xs font-medium text-gray-100 bg-transparent outline-none w-28"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 px-3 py-1 border border-gray-600 rounded-full bg-gray-700 field-focus-within cursor-text">
                  <span className="text-xs text-gray-500 shrink-0">Project Code</span>
                  <input
                    value={form.projectCode}
                    onChange={(e) => setField("projectCode", e.target.value.replace(/\D/g, "").slice(0, 6))}
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="000000"
                    className="text-xs font-medium text-gray-100 bg-transparent outline-none w-16"
                  />
                </label>
              </div>
            </div>

            {/* Info fields */}
            <div className="flex flex-col gap-4 mb-5">
              <FormField label="Customer" required>
                <input
                  value={client?.codeName ?? form.customer}
                  readOnly={Boolean(client)}
                  aria-label="Customer"
                  onChange={(e) => setField("customer", e.target.value)}
                  placeholder="Customer name"
                  className={FORM_INPUT_CLS}
                  required
                />
                {canLinkClient && <ClientLinkPicker clientId={client?.id ?? null} onSelect={setClient}
                  onRemove={() => setClient(null)} disabled={saving} />}
              </FormField>

              <FormField label="Product / Service">
                <input
                  value={form.product}
                  onChange={(e) => setField("product", e.target.value)}
                  placeholder="Requested product or service"
                  className={FORM_INPUT_CLS}
                />
              </FormField>

              {form.status !== "NEW" && (
                <FormField label="RFQ Date">
                  <DatePicker
                    value={form.rfqDate}
                    onChange={(v) => setField("rfqDate", v)}
                    triggerClassName={FORM_INPUT_CLS + " flex items-center"}
                  />
                </FormField>
              )}

              <FormField label="Details">
                <textarea
                  value={form.description}
                  onChange={(e) => setField("description", e.target.value)}
                  rows={3}
                  placeholder="Additional context, requirements, or background…"
                  className={FORM_TEXTAREA_CLS}
                />
              </FormField>
            </div>

            {error && (
              <p className="mb-4 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <div className="flex items-center gap-3 pt-5 border-t border-gray-100">
              <Button
                onClick={handleCreate}
                disabled={saving || !canCreate}
              >
                {saving ? "Creating…" : "Create Opportunity"}
              </Button>
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
            </div>
          </div>
        </div>
      </div>
  )

}

// ─── Helpers ─────────────────────────────────────────────────────────────────

