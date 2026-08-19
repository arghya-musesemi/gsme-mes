"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { Product } from "@/lib/server/dal"

export function GeneratePlanForm({ finishedGoods }: { finishedGoods: Product[] }) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(formData: FormData) {
    if (submitting) return // idempotent guard against double submission
    setSubmitting(true)
    setError(null)
    try {
      const selected = formData.getAll("finishedGoodProductIds") as string[]
      const res = await fetch("/api/plan-runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenario: formData.get("scenario") || "Baseline",
          planDate: formData.get("planDate"),
          finishedGoodProductIds: selected.length > 0 ? selected : null,
          horizonWeeks: Number(formData.get("horizonWeeks")),
          bufferMode: "fg_stock",
          allocationMode: "percent",
          capacityScale: 1,
          demandScale: 1,
        }),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error?.message ?? "Could not generate plan.")
        return
      }
      router.push(`/plans/${body.data.run.runId}`)
      router.refresh()
    } finally {
      setSubmitting(false)
    }
  }

  const today = new Date().toISOString().slice(0, 10)

  return (
    <form action={onSubmit} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="scenario">Scenario</Label>
          <Input id="scenario" name="scenario" defaultValue="Baseline" className="w-48" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="planDate">Plan date</Label>
          <Input id="planDate" name="planDate" type="date" defaultValue={today} required className="w-44" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="horizonWeeks">Horizon</Label>
          <select id="horizonWeeks" name="horizonWeeks" defaultValue="52" className="h-9 w-28 rounded-md border border-input bg-transparent px-3 text-sm">
            <option value="13">13 weeks</option>
            <option value="26">26 weeks</option>
            <option value="52">52 weeks</option>
          </select>
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <Label>Finished goods (empty = all families)</Label>
        <div className="flex flex-wrap gap-3 rounded-md border border-input p-3">
          {finishedGoods.map((fg) => (
            <label key={fg.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="finishedGoodProductIds" value={fg.id} />
              {fg.productName}
            </label>
          ))}
          {finishedGoods.length === 0 && <p className="text-sm text-muted-foreground">No finished-good products found.</p>}
        </div>
        <p className="text-xs text-muted-foreground">
          Leave every box unchecked to plan all families together — the only way a vendor shared between families shows
          contention on its capacity within one run.
        </p>
      </div>

      <div>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Generating…" : "Generate plan"}
        </Button>
        {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
      </div>
    </form>
  )
}
