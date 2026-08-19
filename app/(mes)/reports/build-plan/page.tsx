import { listPlanRuns, getLatestCompletedRunId } from "@/lib/server/dal"
import { ReportView } from "@/components/report-view"

export const dynamic = "force-dynamic"

const columns = [
  { key: "weekStart", label: "Week Start" },
  { key: "family", label: "Family" },
  { key: "product", label: "Product" },
  { key: "process", label: "Process" },
  { key: "startQuantity", label: "Start Qty", numeric: true },
  { key: "expectedOutput", label: "Expected Output", numeric: true },
  { key: "requiredQuantity", label: "Required Qty", numeric: true },
  { key: "availableDate", label: "Available Date" },
]

export default async function BuildPlanPage({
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
        <h1 className="text-2xl font-semibold tracking-tight">Build Plan</h1>
        <p className="text-sm text-muted-foreground">Complete stage-by-stage weekly schedule for the selected run.</p>
      </div>
      <ReportView reportPath="build-plan" columns={columns} runs={runs} initialRunId={initialRunId} />
    </div>
  )
}
