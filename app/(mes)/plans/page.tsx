import Link from "next/link"
import { listPlanRuns, listFinishedGoods } from "@/lib/server/dal"
import { GeneratePlanForm } from "@/components/generate-plan-form"

export const dynamic = "force-dynamic"

function fmt(n: string | number | null) {
  if (n === null) return "—"
  const num = typeof n === "string" ? Number(n) : n
  return Number.isNaN(num) ? String(n) : num.toLocaleString()
}

function statusColor(status: string) {
  if (status === "COMPLETE") return "text-emerald-600"
  if (status === "NEEDS_REVIEW") return "text-amber-600"
  if (status === "FAILED") return "text-red-600"
  return "text-muted-foreground"
}

export default async function PlansPage() {
  const [runs, finishedGoods] = await Promise.all([listPlanRuns(), listFinishedGoods()])

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Plan Runs</h1>
        <p className="text-sm text-muted-foreground">
          Generating a plan is explicit. CRUD changes never regenerate a plan automatically. Every submission creates
          a new immutable run.
        </p>
      </div>

      <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <GeneratePlanForm finishedGoods={finishedGoods} />
      </div>

      <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-foreground/10 text-left text-xs text-muted-foreground">
              <th className="px-4 py-2 font-medium">Run</th>
              <th className="px-4 py-2 font-medium">Scenario</th>
              <th className="px-4 py-2 font-medium">Plan date</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 font-medium">Released</th>
              <th className="px-4 py-2 font-medium">On-time %</th>
              <th className="px-4 py-2 font-medium">High flags</th>
              <th className="px-4 py-2 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.runId} className="border-b border-foreground/5 last:border-0">
                <td className="px-4 py-2 font-medium tabular-nums">#{r.runId}</td>
                <td className="px-4 py-2">{r.label}</td>
                <td className="px-4 py-2 tabular-nums">{r.planDate}</td>
                <td className={`px-4 py-2 font-medium ${statusColor(r.status)}`}>{r.status}</td>
                <td className="px-4 py-2">
                  {r.releasedAt ? <span className="text-emerald-600 font-medium">Released</span> : <span className="text-muted-foreground">—</span>}
                </td>
                <td className="px-4 py-2 tabular-nums">{r.onTimePct != null ? `${fmt(r.onTimePct)}%` : "—"}</td>
                <td className="px-4 py-2 tabular-nums">{r.highFlags ?? 0}</td>
                <td className="px-4 py-2">
                  <Link href={`/plans/${r.runId}`} className="text-sm underline underline-offset-4">
                    View
                  </Link>
                </td>
              </tr>
            ))}
            {runs.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-muted-foreground">
                  No plan runs yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
