import Link from "next/link"
import { getLatestCompletedRunId, getReleasedRunId, getPlanRun, getPlanMessages, getWorkOrders, getCapacityUtilization } from "@/lib/server/dal"

export const dynamic = "force-dynamic"

function fmt(n: string | number | null | undefined, digits = 0) {
  if (n === null || n === undefined) return "—"
  const num = typeof n === "string" ? Number(n) : n
  if (Number.isNaN(num)) return "—"
  return num.toLocaleString(undefined, { maximumFractionDigits: digits })
}

export default async function DashboardPage() {
  const releasedRunId = await getReleasedRunId()
  const runId = releasedRunId ?? (await getLatestCompletedRunId())

  if (runId == null) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground">No plan run exists yet.</p>
        <Link href="/plans" className="w-fit rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background">
          Generate a plan
        </Link>
      </div>
    )
  }

  const [run, messages, workOrders, capacity] = await Promise.all([
    getPlanRun(runId),
    getPlanMessages(runId),
    getWorkOrders(runId, 4),
    getCapacityUtilization(runId, 4),
  ])

  const highFlags = messages.filter((m) => m.severity === "HIGH")
  const peakCapacity = capacity
    .filter((c) => (c.utilizationPercent ?? 0) >= 90)
    .sort((a, b) => (b.utilizationPercent ?? 0) - (a.utilizationPercent ?? 0))
    .slice(0, 8)

  const stats: { label: string; value: string }[] = [
    { label: "Demand quantity", value: fmt(run?.demandQty) },
    { label: "On-time %", value: run?.onTimePct != null ? `${fmt(run.onTimePct, 2)}%` : "—" },
    { label: "Late quantity", value: fmt(run?.lateQty) },
    { label: "Unmet quantity", value: fmt(run?.unmetQty) },
    { label: "FAB wafer starts", value: fmt(run?.fabStartsWafers) },
    { label: "Peak utilization", value: run?.peakUtilisationPct != null ? `${fmt(run.peakUtilisationPct, 1)}%` : "—" },
    { label: "High flags", value: String(highFlags.length) },
  ]

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Run #{run?.runId} &middot; {run?.label} &middot; <StatusBadge status={run?.status ?? "?"} />
            {releasedRunId != null ? " · released run" : " · latest run (none released)"}
          </p>
        </div>
        <Link href={`/plans/${runId}`} className="text-sm underline underline-offset-4">
          View run detail
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <div className="text-xs text-muted-foreground">{s.label}</div>
            <div className="mt-1 text-xl font-semibold tabular-nums">{s.value}</div>
          </div>
        ))}
      </div>

      {highFlags.length > 0 && (
        <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="mb-2 text-sm font-semibold">High-severity flags</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {highFlags.map((f, i) => (
              <li key={i} className="text-foreground/80">
                <span className="font-medium">{f.area}:</span> {f.issue} — {f.detail}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="mb-2 text-sm font-semibold">Next 4 weeks — Work Orders</h2>
          <ReportTable
            columns={["Week", "Process", "Vendor", "Qty", "UOM"]}
            rows={workOrders.slice(0, 10).map((w) => [w.weekStart, w.process, w.vendorName ?? "—", fmt(w.releaseQuantity), w.uom])}
          />
        </div>
        <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="mb-2 text-sm font-semibold">Capacity at or above 90%</h2>
          <ReportTable
            columns={["Week", "Process", "Vendor", "Util %"]}
            rows={peakCapacity.map((c) => [c.weekStart, c.process, c.vendorName ?? "—", `${fmt(c.utilizationPercent, 1)}%`])}
          />
        </div>
      </div>
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const color =
    status === "COMPLETE" ? "text-emerald-600" : status === "NEEDS_REVIEW" ? "text-amber-600" : "text-red-600"
  return <span className={color}>{status}</span>
}

function ReportTable({ columns, rows }: { columns: string[]; rows: (string | number)[][] }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No rows.</p>
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            {columns.map((c) => (
              <th key={c} className="pb-1 pr-3 font-medium">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t border-foreground/5">
              {row.map((cell, j) => (
                <td key={j} className="py-1 pr-3 tabular-nums">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
