import { listPlanRuns, getLatestCompletedRunId } from "@/lib/server/dal"
import { ReportView } from "@/components/report-view"

export const dynamic = "force-dynamic"

const columns = [
  { key: "weekStart", label: "Week Start" },
  { key: "process", label: "Process" },
  { key: "vendorName", label: "Vendor" },
  { key: "priority", label: "Priority", numeric: true },
  { key: "allocatedQuantity", label: "Allocated", numeric: true },
  { key: "weeklyCapacity", label: "Weekly Capacity", numeric: true },
  { key: "utilizationPercent", label: "Utilization %", numeric: true },
  { key: "idleCapacity", label: "Idle Capacity", numeric: true },
  { key: "unallocatedQuantity", label: "Unallocated", numeric: true },
]

export default async function CapacityUtilizationPage({
  searchParams,
}: {
  searchParams: Promise<{ runId?: string }>
}) {
  const { runId } = await searchParams
  const [runs, latest] = await Promise.all([listPlanRuns(), getLatestCompletedRunId()])
  const initialRunId = runId ? Number(runId) : latest

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Capacity Utilization</h1>
        <p className="text-sm text-muted-foreground">Weekly allocated quantity, capacity, and utilization by vendor and process.</p>
      </div>
      <ReportView reportPath="capacity-utilization" columns={columns} runs={runs} initialRunId={initialRunId} />
    </div>
  )
}
