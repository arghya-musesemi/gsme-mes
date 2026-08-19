"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import type { Product } from "@/lib/server/dal"

type Props = { mode: "create"; product?: undefined } | { mode: "edit"; product: Product }

export function ProductForm({ mode, product }: Props) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isInventory, setIsInventory] = useState(product?.isInventory ?? false)
  const formId = mode === "edit" ? `product-edit-form-${product.id}` : "product-create-form"

  async function onSubmit(formData: FormData) {
    setSubmitting(true)
    setError(null)
    try {
      const payload = {
        product_name: formData.get("product_name"),
        family_code: formData.get("family_code"),
        process: formData.get("process"),
        gross_die_per_wafer: formData.get("gross_die_per_wafer") || undefined,
        cycle_time: formData.get("cycle_time") || undefined,
        buffer_qty: formData.get("buffer_qty") || undefined,
        transit_time: formData.get("transit_time") || undefined,
        moq: formData.get("moq") || undefined,
        std_yield: formData.get("std_yield") || undefined,
        item_description: formData.get("item_description") || undefined,
        is_inventory: isInventory,
      }
      const res = await fetch(mode === "edit" ? `/api/products/${product.id}` : "/api/products", {
        method: mode === "edit" ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error?.message ?? `Could not ${mode === "edit" ? "update" : "create"} product.`)
        return
      }
      if (mode === "edit") {
        router.push("/configuration")
      } else {
        router.refresh()
        ;(document.getElementById(formId) as HTMLFormElement | null)?.reset()
        setIsInventory(false)
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form id={formId} action={onSubmit} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-product_name`}>Product name</Label>
          <Input id={`${formId}-product_name`} name="product_name" required defaultValue={product?.productName} className="w-48" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-family_code`}>Family code</Label>
          <Input id={`${formId}-family_code`} name="family_code" required defaultValue={product?.familyCode} className="w-28" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-process`}>Process</Label>
          <Input id={`${formId}-process`} name="process" required defaultValue={product?.process} className="w-36" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-std_yield`}>Std yield %</Label>
          <Input id={`${formId}-std_yield`} name="std_yield" type="number" min={0} max={100} step="0.01" defaultValue={product?.stdYield ?? undefined} className="w-24" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-cycle_time`}>Cycle (days)</Label>
          <Input id={`${formId}-cycle_time`} name="cycle_time" type="number" min={0} defaultValue={product?.cycleTime ?? undefined} className="w-24" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-buffer_qty`}>Buffer (days)</Label>
          <Input id={`${formId}-buffer_qty`} name="buffer_qty" type="number" min={0} defaultValue={product?.bufferQty ?? undefined} className="w-24" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-transit_time`}>Transit (days)</Label>
          <Input id={`${formId}-transit_time`} name="transit_time" type="number" min={0} defaultValue={product?.transitTime ?? undefined} className="w-24" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-moq`}>MOQ</Label>
          <Input id={`${formId}-moq`} name="moq" type="number" min={0} defaultValue={product?.moq ?? undefined} className="w-28" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${formId}-gross_die_per_wafer`}>Gross die/wafer</Label>
          <Input id={`${formId}-gross_die_per_wafer`} name="gross_die_per_wafer" type="number" min={0} step="0.01" defaultValue={product?.grossDiePerWafer ?? undefined} className="w-28" />
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <Checkbox checked={isInventory} onCheckedChange={(checked) => setIsInventory(checked)} />
          Inventory stage
        </label>
        <Button type="submit" disabled={submitting}>
          {submitting ? (mode === "edit" ? "Saving…" : "Adding…") : mode === "edit" ? "Save changes" : "Add product"}
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </form>
  )
}
