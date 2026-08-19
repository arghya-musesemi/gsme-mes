"use client"

import { startTransition, useEffect, useState } from "react"
import type { PlanRunSummary } from "@/lib/server/dal"

type Column = { key: string; label: string; numeric?: boolean }

const HORIZONS = [13, 26, 52] as const

export function ReportView({
  reportPath,
  columns,
  runs,
  initialRunId,
}: {
  reportPath: string
  columns: Column[]
  runs: PlanRunSummary[]
  initialRunId: number | null
}) {
  const [runId, setRunId] = useState<number | null>(initialRunId)
  const [horizonWeeks, setHorizonWeeks] = useState<(typeof HORIZONS)[number]>(52)
  const [rows, setRows] = useState<Record<string, unknown>[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (runId == null) return
    let cancelled = false
    startTransition(() => {
      setLoading(true)
      setError(null)
    })
    fetch(`/api/reports/${reportPath}?runId=${runId}&horizonWeeks=${horizonWeeks}`)
      .then(async (res) => {
        const body = await res.json()
        if (cancelled) return
        if (!res.ok) {
          setError(body.error?.message ?? "Could not load report.")
          setRows([])
          return
        }
        setRows(body.data)
      })
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [reportPath, runId, horizonWeeks])

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm">
          Run
          <select
            value={runId ?? ""}
            onChange={(e) => setRunId(Number(e.target.value))}
            className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
          >
            {runs.map((r) => (
              <option key={r.runId} value={r.runId}>
                #{r.runId} — {r.label} ({r.status})
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-center gap-1 rounded-md border border-input p-0.5 text-sm">
          {HORIZONS.map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => setHorizonWeeks(h)}
              className={`rounded px-2.5 py-1 ${horizonWeeks === h ? "bg-foreground text-background" : "text-muted-foreground"}`}
            >
              {h}w
            </button>
          ))}
        </div>

        <span className="text-xs text-muted-foreground">{loading ? "Loading…" : `${rows.length} rows`}</span>

        {runId != null && (
          <a
            href={`/api/reports/${reportPath}?runId=${runId}&horizonWeeks=${horizonWeeks}&format=csv`}
            className="ml-auto text-sm underline underline-offset-4"
          >
            Download CSV
          </a>
        )}
      </div>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-foreground/10 text-left text-xs text-muted-foreground">
              {columns.map((c) => (
                <th key={c.key} className="px-4 py-2 font-medium">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="border-b border-foreground/5 last:border-0">
                {columns.map((c) => (
                  <td key={c.key} className={`px-4 py-2 ${c.numeric ? "tabular-nums" : ""}`}>
                    {String(row[c.key] ?? "—")}
                  </td>
                ))}
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="px-4 py-6 text-center text-muted-foreground">
                  No rows for this run and horizon.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
