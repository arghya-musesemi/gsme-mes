"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { Product, Demand } from "@/lib/server/dal"

type Props =
  | { mode: "create"; products: Product[]; demand?: undefined }
  | { mode: "edit"; products: Product[]; demand: Demand }

export function DemandForm({ mode, products, demand }: Props) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const formId = mode === "edit" ? `demand-edit-form-${demand.id}` : "demand-create-form"

  async function onSubmit(formData: FormData) {
    setSubmitting(true)
    setError(null)
    try {
      const payload = {
        product_id: formData.get("product_id"),
        quantity_requested: formData.get("quantity_requested"),
        requested_dock_date: formData.get("requested_dock_date"),
        request_date: formData.get("request_date") || undefined,
      }
      const res = await fetch(mode === "edit" ? `/api/demands/${demand.id}` : "/api/demands", {
        method: mode === "edit" ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error?.message ?? `Could not ${mode === "edit" ? "update" : "create"} demand.`)
        return
      }
      if (mode === "edit") {
        router.push("/demand")
      } else {
        router.refresh()
        ;(document.getElementById(formId) as HTMLFormElement | null)?.reset()
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form id={formId} action={onSubmit} className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${formId}-product_id`}>Product</Label>
        <select
          id={`${formId}-product_id`}
          name="product_id"
          required
          defaultValue={demand?.productId ?? ""}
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
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${formId}-quantity_requested`}>Quantity</Label>
        <Input
          id={`${formId}-quantity_requested`}
          name="quantity_requested"
          type="number"
          min={1}
          required
          defaultValue={demand?.quantityRequested}
          className="w-32"
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${formId}-requested_dock_date`}>Requested dock date</Label>
        <Input
          id={`${formId}-requested_dock_date`}
          name="requested_dock_date"
          type="date"
          required
          defaultValue={demand?.requestedDockDate}
          className="w-44"
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${formId}-request_date`}>Request date (optional)</Label>
        <Input
          id={`${formId}-request_date`}
          name="request_date"
          type="date"
          defaultValue={demand?.requestDate ?? undefined}
          className="w-44"
        />
      </div>
      <Button type="submit" disabled={submitting}>
        {submitting ? (mode === "edit" ? "Saving…" : "Adding…") : mode === "edit" ? "Save changes" : "Add demand"}
      </Button>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </form>
  )
}
