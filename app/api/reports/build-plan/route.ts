import { NextResponse, type NextRequest } from "next/server"
import { resolveReportParams } from "@/lib/server/report-params"
import { getBuildPlan } from "@/lib/server/dal"
import { errorResponse } from "@/lib/server/api-error"
import { csvResponse } from "@/lib/csv"

export const runtime = "nodejs"

export async function GET(request: NextRequest) {
  try {
    const resolved = await resolveReportParams(request)
    if (resolved instanceof NextResponse) return resolved
    const { runId, horizonWeeks } = resolved
    const data = await getBuildPlan(runId, horizonWeeks)

    if (request.nextUrl.searchParams.get("format") === "csv") {
      return csvResponse(
        `phoenix-build-plan-run-${runId}-${horizonWeeks}-weeks.csv`,
        ["Run ID", "Family", "Product", "Process", "Week Start", "Start Quantity", "Expected Output", "Required Quantity", "Available Date"],
        data.map((b) => [b.runId, b.family, b.product, b.process, b.weekStart, b.startQuantity, b.expectedOutput, b.requiredQuantity, b.availableDate]),
      )
    }

    return NextResponse.json({ data, meta: { runId, horizonWeeks, rowCount: data.length } })
  } catch (err) {
    return errorResponse(err)
  }
}
