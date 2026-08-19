import { listPlanRuns, getLatestCompletedRunId } from "@/lib/server/dal"
import { ReportView } from "@/components/report-view"

export const dynamic = "force-dynamic"

const columns = [
  { key: "availableDate", label: "Available Date" },
  { key: "supplyType", label: "Supply Type" },
  { key: "reference", label: "Reference" },
  { key: "product", label: "Product / Stage" },
  { key: "quantity", label: "Quantity", numeric: true },
  { key: "availableWeek", label: "Available Week" },
]

export default async function SupplyProjectionPage({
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
        <h1 className="text-2xl font-semibold tracking-tight">Supply Projection</h1>
        <p className="text-sm text-muted-foreground">
          Read-only union of usable WIP supply and expected new-build completions.
        </p>
      </div>
      <ReportView reportPath="supply-projection" columns={columns} runs={runs} initialRunId={initialRunId} />
    </div>
  )
}
