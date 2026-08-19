import { NextResponse, type NextRequest } from "next/server"
import { resolveReportParams } from "@/lib/server/report-params"
import { getCapacityUtilization } from "@/lib/server/dal"
import { errorResponse } from "@/lib/server/api-error"
import { csvResponse } from "@/lib/csv"

export const runtime = "nodejs"

export async function GET(request: NextRequest) {
  try {
    const resolved = await resolveReportParams(request)
    if (resolved instanceof NextResponse) return resolved
    const { runId, horizonWeeks } = resolved
    const data = await getCapacityUtilization(runId, horizonWeeks)

    if (request.nextUrl.searchParams.get("format") === "csv") {
      return csvResponse(
        `phoenix-capacity-utilization-run-${runId}-${horizonWeeks}-weeks.csv`,
        ["Run ID", "Process", "Vendor", "Priority", "Week Start", "UOM", "Allocated Quantity", "Weekly Capacity", "Utilization Percent", "Idle Capacity", "Unallocated Quantity"],
        data.map((c) => [c.runId, c.process, c.vendorName, c.priority, c.weekStart, c.uom, c.allocatedQuantity, c.weeklyCapacity, c.utilizationPercent, c.idleCapacity, c.unallocatedQuantity]),
      )
    }

    return NextResponse.json({ data, meta: { runId, horizonWeeks, rowCount: data.length } })
  } catch (err) {
    return errorResponse(err)
  }
}
