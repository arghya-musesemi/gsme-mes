"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"

type StageRow = { key: number; process: string; suffix: string; isInventory: boolean; custom: boolean }

const PRESETS: { process: string; suffix: string; isInventory: boolean }[] = [
  { process: "Die Bank", suffix: "DIE", isInventory: true },
  { process: "Assembly", suffix: "ASSY", isInventory: false },
  { process: "FT", suffix: "FT", isInventory: false },
  { process: "Burn-in", suffix: "BURN", isInventory: false },
  { process: "Test", suffix: "TEST", isInventory: false },
  { process: "Marking", suffix: "MARK", isInventory: false },
  { process: "Packaging", suffix: "PACK", isInventory: false },
  { process: "Inspection", suffix: "INSP", isInventory: false },
]

let nextKey = 1
function newRow(preset?: (typeof PRESETS)[number]): StageRow {
  return {
    key: nextKey++,
    process: preset?.process ?? "",
    suffix: preset?.suffix ?? "",
    isInventory: preset?.isInventory ?? false,
    custom: !preset,
  }
}

// The classic flow, pre-filled as an editable starting point — not a fixed
// shape. Insert, remove, reorder, or rename any middle stage (e.g. a stage
// between Assembly and FT); FAB and FG stay fixed at the ends because the
// planner core requires the flow to start at FAB and end at FG.
function defaultStages(): StageRow[] {
  return [newRow(PRESETS[0]), newRow(PRESETS[1]), newRow(PRESETS[2])]
}

export function FamilyCreateForm() {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stages, setStages] = useState<StageRow[]>(defaultStages)

  function updateStage(key: number, patch: Partial<StageRow>) {
    setStages((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  }

  function moveStage(key: number, dir: -1 | 1) {
    setStages((rows) => {
      const i = rows.findIndex((r) => r.key === key)
      const j = i + dir
      if (i < 0 || j < 0 || j >= rows.length) return rows
      const next = rows.slice()
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  }

  function removeStage(key: number) {
    setStages((rows) => rows.filter((r) => r.key !== key))
  }

  function addStage() {
    setStages((rows) => [...rows, newRow()])
  }

  async function onSubmit(formData: FormData) {
    setSubmitting(true)
    setError(null)
    try {
      const payload = {
        family_code: formData.get("family_code"),
        family_name: formData.get("family_name"),
        stages: stages.map((s) => ({ process: s.process, suffix: s.suffix, is_inventory: s.isInventory })),
      }
      const res = await fetch("/api/families", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error?.message ?? body.error?.fields?.stages?.[0] ?? "Could not create family.")
        return
      }
      router.refresh()
      ;(document.getElementById("family-create-form") as HTMLFormElement | null)?.reset()
      setStages(defaultStages())
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form id="family-create-form" action={onSubmit} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="family_code">Family code</Label>
          <Input id="family_code" name="family_code" placeholder="e.g. AB" required className="w-32" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="family_name">Family name</Label>
          <Input id="family_name" name="family_name" placeholder="e.g. Apollo" required className="w-56" />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label>Manufacturing flow</Label>
        <div className="flex flex-col gap-2 rounded-md border border-input p-3">
          <div className="rounded-md bg-foreground/5 px-3 py-1.5 text-sm text-muted-foreground">1. FAB (fixed — every flow starts here)</div>

          {stages.map((stage, i) => (
            <div key={stage.key} className="flex flex-wrap items-end gap-2 rounded-md border border-dashed border-input p-2">
              <div className="flex flex-col gap-1">
                <Label htmlFor={`stage-${stage.key}-process`}>Process</Label>
                <select
                  id={`stage-${stage.key}-process`}
                  value={stage.custom ? "__custom" : stage.process}
                  onChange={(e) => {
                    if (e.target.value === "__custom") {
                      updateStage(stage.key, { custom: true, process: "", suffix: "" })
                      return
                    }
                    const preset = PRESETS.find((p) => p.process === e.target.value)
                    updateStage(stage.key, { custom: false, process: preset?.process ?? "", suffix: preset?.suffix ?? "", isInventory: preset?.isInventory ?? false })
                  }}
                  className="h-9 w-40 rounded-md border border-input bg-transparent px-3 text-sm"
                >
                  <option value="" disabled>
                    Select process
                  </option>
                  {PRESETS.map((p) => (
                    <option key={p.process} value={p.process}>
                      {p.process}
                    </option>
                  ))}
                  <option value="__custom">Other…</option>
                </select>
              </div>
              {stage.custom && (
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`stage-${stage.key}-custom-process`}>Custom process name</Label>
                  <Input
                    id={`stage-${stage.key}-custom-process`}
                    value={stage.process}
                    onChange={(e) => updateStage(stage.key, { process: e.target.value })}
                    placeholder="e.g. Underfill"
                    className="w-40"
                  />
                </div>
              )}
              <div className="flex flex-col gap-1">
                <Label htmlFor={`stage-${stage.key}-suffix`}>Product code suffix</Label>
                <Input
                  id={`stage-${stage.key}-suffix`}
                  value={stage.suffix}
                  onChange={(e) => updateStage(stage.key, { suffix: e.target.value.toUpperCase() })}
                  placeholder="e.g. UF"
                  className="w-24"
                />
              </div>
              <label className="flex items-center gap-2 pb-2 text-sm">
                <Checkbox
                  checked={stage.isInventory}
                  onCheckedChange={(checked) => updateStage(stage.key, { isInventory: checked === true })}
                />
                Inventory point
              </label>
              <div className="ml-auto flex items-center gap-1 pb-1">
                <Button type="button" variant="outline" size="sm" disabled={i === 0} onClick={() => moveStage(stage.key, -1)}>
                  ↑
                </Button>
                <Button type="button" variant="outline" size="sm" disabled={i === stages.length - 1} onClick={() => moveStage(stage.key, 1)}>
                  ↓
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => removeStage(stage.key)}>
                  Remove
                </Button>
              </div>
            </div>
          ))}

          <Button type="button" variant="outline" size="sm" onClick={addStage} className="w-fit">
            + Insert stage
          </Button>

          <div className="rounded-md bg-foreground/5 px-3 py-1.5 text-sm text-muted-foreground">
            {stages.length + 2}. FG (fixed — named &quot;{"{family name}"}&quot; above)
          </div>
        </div>
      </div>

      <div>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Creating…" : "Create family"}
        </Button>
        {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
        <p className="mt-2 max-w-2xl text-xs text-muted-foreground">
          Generates one product per stage (&lt;CODE&gt;-&lt;SUFFIX&gt;, and the FG row named above) plus the flow
          edges connecting them in order, so nobody has to hand-type the records. FAB and FG are always the first
          and last stage — everything between them is yours to configure.
        </p>
      </div>
    </form>
  )
}
