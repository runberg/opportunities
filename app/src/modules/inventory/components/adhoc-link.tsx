import Link from "next/link"
import { InventoryWorkPicker } from "./work-picker"

export type AdhocLink = { id: string; title: string; agreementId: string }
type Selection = Pick<AdhocLink, "id" | "title">

export function AdhocPicker({ id, value, onChange }: {
  readonly id: string
  readonly value: Selection | null
  readonly onChange: (value: Selection | null) => void
}) {
  return (
    <InventoryWorkPicker id={id} adhocOnly links={value ? [{ ...value, kind: "adhoc" }] : []}
      onSelect={(work) => onChange({ id: work.id, title: work.title })} onRemove={() => onChange(null)} />
  )
}

export function AdhocWorkPackageLink({ workPackage }: { readonly workPackage: AdhocLink }) {
  return (
    <Link
      href={{ pathname: "/adhoc", query: { agreement: workPackage.agreementId, deliverable: workPackage.id } }}
      className="block truncate text-sm text-blue-700 hover:underline"
      title={workPackage.title}
    >
      Ad Hoc · {workPackage.title}
    </Link>
  )
}
