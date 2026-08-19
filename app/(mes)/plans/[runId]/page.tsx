import Link from "next/link"
import { notFound } from "next/navigation"
import { getPlanRun, getPlanMessages } from "@/lib/server/dal"
import { ReleaseRunButton } from "@/components/release-run-button"

export const dynamic = "force-dynamic"

function fmt(n: string | number | null) {
  if (n === null) return "—"
  const num = typeof n === "string" ? Number(n) : n
  return Number.isNaN(num) ? String(n) : num.toLocaleString()
}

const reportLinks = [
  { href: "work-orders", label: "Work Orders" },
  { href: "build-plan", label: "Build Plan" },
  { href: "supply-projection", label: "Supply Projection" },
  { href: "capacity-utilization", label: "Capacity Utilization" },
]

export default async function PlanRunDetailPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId: runIdParam } = await params
  const runId = Number(runIdParam)
  if (!Number.isInteger(runId)) notFound()

  const [run, messages] = await Promise.all([getPlanRun(runId), getPlanMessages(runId)])
  if (!run) notFound()

  const bySeverity = {
    HIGH: messages.filter((m) => m.severity === "HIGH"),
    MEDIUM: messages.filter((m) => m.severity === "MEDIUM"),
    INFO: messages.filter((m) => m.severity === "INFO"),
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Link href="/plans" className="text-sm text-muted-foreground underline underline-offset-4">
            &larr; Plan Runs
          </Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            Run #{run.runId} — {run.label}
          </h1>
          <p className="text-sm text-muted-foreground">
            {run.planDate} &middot; {run.status} &middot; started {new Date(run.startedAt).toLocaleString()}
          </p>
        </div>
        <ReleaseRunButton runId={run.runId} status={run.status} isReleased={run.releasedAt != null} />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Demand quantity", fmt(run.demandQty)],
          ["On-time %", run.onTimePct != null ? `${fmt(run.onTimePct)}%` : "—"],
          ["Late quantity", fmt(run.lateQty)],
          ["Unmet quantity", fmt(run.unmetQty)],
          ["FAB wafer starts", fmt(run.fabStartsWafers)],
          ["Peak utilization", run.peakUtilisationPct != null ? `${fmt(run.peakUtilisationPct)}%` : "—"],
          ["High flags", String(bySeverity.HIGH.length)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
          </div>
        ))}
      </div>

      <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="mb-3 text-sm font-semibold">Reports for this run</h2>
        <div className="flex flex-wrap gap-2">
          {reportLinks.map((r) => (
            <Link
              key={r.href}
              href={`/reports/${r.href}?runId=${run.runId}`}
              className="rounded-md bg-foreground/5 px-3 py-1.5 text-sm hover:bg-foreground/10"
            >
              {r.label}
            </Link>
          ))}
        </div>
      </div>

      <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="mb-3 text-sm font-semibold">Validation messages ({messages.length})</h2>
        {messages.length === 0 ? (
          <p className="text-sm text-muted-foreground">No messages.</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {(["HIGH", "MEDIUM", "INFO"] as const).flatMap((sev) =>
              bySeverity[sev].map((m, i) => (
                <li key={`${sev}-${i}`} className="flex gap-2">
                  <span
                    className={
                      sev === "HIGH"
                        ? "text-red-600 font-medium"
                        : sev === "MEDIUM"
                          ? "text-amber-600 font-medium"
                          : "text-muted-foreground font-medium"
                    }
                  >
                    {sev}
                  </span>
                  <span>
                    <span className="font-medium">{m.area}:</span> {m.issue} — {m.detail}
                  </span>
                </li>
              )),
            )}
          </ul>
        )}
      </div>
    </div>
  )
}
