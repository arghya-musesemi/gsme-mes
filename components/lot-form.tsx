"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import type { Product, Vendor, Lot } from "@/lib/server/dal"

type Props =
  | { mode: "create"; products: Product[]; vendors: Vendor[]; lot?: undefined }
  | { mode: "edit"; products: Product[]; vendors: Vendor[]; lot: Lot }

export function LotForm({ mode, products, vendors, lot }: Props) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isHold, setIsHold] = useState(lot?.isHold ?? false)
  const formId = mode === "edit" ? `lot-edit-form-${lot.id}` : "lot-create-form"

  async function onSubmit(formData: FormData) {
    setSubmitting(true)
    setError(null)
    try {
      const payload = {
        lot_number: formData.get("lot_number"),
        fab_lot_number: formData.get("fab_lot_number") || undefined,
        product_id: formData.get("product_id"),
        vendor_id: formData.get("vendor_id") || null,
        current_quantity: formData.get("current_quantity") || undefined,
        start_quantity: formData.get("start_quantity") || undefined,
        start_date: formData.get("start_date") || null,
        commit_date: formData.get("commit_date") || null,
        current_stage: formData.get("current_stage") || undefined,
        is_hold: isHold,
      }
      const res = await fetch(mode === "edit" ? `/api/lots/${lot.id}` : "/api/lots", {
        method: mode === "edit" ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error?.message ?? `Could not ${mode === "edit" ? "update" : "create"} lot.`)
        return
      }
      if (mode === "edit") {
        router.push("/lots")
      } else {
        router.refresh()
        ;(document.getElementById(formId) as HTMLFormElement | null)?.reset()
        setIsHold(false)
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form id={formId} action={onSubmit} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-lot_number`}>Lot number</Label>
          <Input id={`${formId}-lot_number`} name="lot_number" required defaultValue={lot?.lotNumber} className="w-40" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-fab_lot_number`}>Fab lot number</Label>
          <Input id={`${formId}-fab_lot_number`} name="fab_lot_number" defaultValue={lot?.fabLotNumber ?? undefined} className="w-40" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-product_id`}>Product / stage</Label>
          <select
            id={`${formId}-product_id`}
            name="product_id"
            required
            defaultValue={lot?.productId ?? ""}
            className="h-9 w-56 rounded-md border border-input bg-transparent px-3 text-sm"
          >
            <option value="" disabled>
              Select product
            </option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.productName} ({p.process})
              </option>
            ))}
          </select>
          {mode === "edit" && (
            <p className="text-xs text-muted-foreground">Changing this moves the lot to a new stage — same row, same UUID.</p>
          )}
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-vendor_id`}>Vendor</Label>
          <select
            id={`${formId}-vendor_id`}
            name="vendor_id"
            defaultValue={lot?.vendorId ?? ""}
            className="h-9 w-48 rounded-md border border-input bg-transparent px-3 text-sm"
          >
            <option value="">None</option>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-current_quantity`}>Current quantity</Label>
          <Input
            id={`${formId}-current_quantity`}
            name="current_quantity"
            type="number"
            min={0}
            required
            defaultValue={lot?.currentQuantity ?? 0}
            className="w-32"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-start_quantity`}>Start quantity</Label>
          <Input
            id={`${formId}-start_quantity`}
            name="start_quantity"
            type="number"
            min={0}
            required
            defaultValue={lot?.startQuantity ?? 0}
            className="w-32"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-start_date`}>Start date</Label>
          <Input id={`${formId}-start_date`} name="start_date" type="date" defaultValue={lot?.startDate ?? undefined} className="w-40" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-commit_date`}>Commit date</Label>
          <Input id={`${formId}-commit_date`} name="commit_date" type="date" defaultValue={lot?.commitDate ?? undefined} className="w-40" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-current_stage`}>Current stage (vendor step)</Label>
          <Input id={`${formId}-current_stage`} name="current_stage" defaultValue={lot?.currentStage ?? undefined} className="w-36" />
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <Checkbox checked={isHold} onCheckedChange={(checked) => setIsHold(checked)} />
          Hold — excluded from planning
        </label>
        <Button type="submit" disabled={submitting}>
          {submitting ? (mode === "edit" ? "Saving…" : "Adding…") : mode === "edit" ? "Save changes" : "Add lot"}
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </form>
  )
}
