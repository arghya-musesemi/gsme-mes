import { listPlanRuns, getLatestCompletedRunId } from "@/lib/server/dal"
import { ReportView } from "@/components/report-view"

export const dynamic = "force-dynamic"

const columns = [
  { key: "weekStart", label: "Week Start" },
  { key: "family", label: "Family" },
  { key: "process", label: "Process" },
  { key: "vendorName", label: "Vendor" },
  { key: "priority", label: "Priority", numeric: true },
  { key: "releaseQuantity", label: "Release Qty", numeric: true },
  { key: "uom", label: "UOM" },
  { key: "weeklyCapacity", label: "Weekly Capacity", numeric: true },
  { key: "unallocatedQuantity", label: "Unallocated", numeric: true },
]

export default async function WorkOrdersPage({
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
        <h1 className="text-2xl font-semibold tracking-tight">Work Orders</h1>
        <p className="text-sm text-muted-foreground">What quantity must release to each vendor or process each week.</p>
      </div>
      <ReportView reportPath="work-orders" columns={columns} runs={runs} initialRunId={initialRunId} />
    </div>
  )
}
