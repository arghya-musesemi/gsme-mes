"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { Product, Vendor, VendorProduct } from "@/lib/server/dal"

type Props =
  | { mode: "create"; products: Product[]; vendors: Vendor[]; vendorProduct?: undefined }
  | { mode: "edit"; products: Product[]; vendors: Vendor[]; vendorProduct: VendorProduct }

export function VendorProductForm({ mode, products, vendors, vendorProduct }: Props) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const formId = mode === "edit" ? `vp-edit-form-${vendorProduct.id}` : "vendor-product-create-form"

  async function onSubmit(formData: FormData) {
    setSubmitting(true)
    setError(null)
    try {
      const payload = {
        vendor_id: formData.get("vendor_id"),
        product_id: formData.get("product_id"),
        capacity: formData.get("capacity"),
        allocation: formData.get("allocation"),
        priority: formData.get("priority") || 1,
      }
      const res = await fetch(mode === "edit" ? `/api/vendor-products/${vendorProduct.id}` : "/api/vendor-products", {
        method: mode === "edit" ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error?.message ?? `Could not ${mode === "edit" ? "update" : "create"} vendor capacity row.`)
        return
      }
      if (mode === "edit") {
        router.push("/configuration")
      } else {
        router.refresh()
        ;(document.getElementById(formId) as HTMLFormElement | null)?.reset()
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form id={formId} action={onSubmit} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-vendor_id`}>Vendor</Label>
          <select
            id={`${formId}-vendor_id`}
            name="vendor_id"
            required
            defaultValue={vendorProduct?.vendorId ?? ""}
            className="h-9 w-48 rounded-md border border-input bg-transparent px-3 text-sm"
          >
            <option value="" disabled>
              Select vendor
            </option>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-product_id`}>Product / process</Label>
          <select
            id={`${formId}-product_id`}
            name="product_id"
            required
            defaultValue={vendorProduct?.productId ?? ""}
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
          <Label htmlFor={`${formId}-capacity`}>Weekly line capacity</Label>
          <Input
            id={`${formId}-capacity`}
            name="capacity"
            type="number"
            min={0}
            step="0.01"
            required
            defaultValue={vendorProduct?.capacity}
            className="w-36"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-allocation`}>Allocation %</Label>
          <Input
            id={`${formId}-allocation`}
            name="allocation"
            type="number"
            min={0}
            max={100}
            step="0.01"
            required
            defaultValue={vendorProduct?.allocation}
            className="w-28"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-priority`}>Priority</Label>
          <Input
            id={`${formId}-priority`}
            name="priority"
            type="number"
            min={1}
            defaultValue={vendorProduct?.priority ?? 1}
            className="w-20"
          />
        </div>
        <Button type="submit" disabled={submitting}>
          {submitting ? (mode === "edit" ? "Saving…" : "Adding…") : mode === "edit" ? "Save changes" : "Add capacity"}
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <p className="text-xs text-muted-foreground">
        Capacity and allocation are scoped to this product only — they do not draw from or constrain any other
        product&apos;s capacity at the same vendor.
      </p>
    </form>
  )
}
