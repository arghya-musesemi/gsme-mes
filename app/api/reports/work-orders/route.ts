import { NextResponse, type NextRequest } from "next/server"
import { resolveReportParams } from "@/lib/server/report-params"
import { getWorkOrders } from "@/lib/server/dal"
import { errorResponse } from "@/lib/server/api-error"
import { csvResponse } from "@/lib/csv"

export const runtime = "nodejs"

export async function GET(request: NextRequest) {
  try {
    const resolved = await resolveReportParams(request)
    if (resolved instanceof NextResponse) return resolved
    const { runId, horizonWeeks } = resolved
    const data = await getWorkOrders(runId, horizonWeeks)

    if (request.nextUrl.searchParams.get("format") === "csv") {
      return csvResponse(
        `phoenix-work-orders-run-${runId}-${horizonWeeks}-weeks.csv`,
        ["Run ID", "Family", "Process", "Week Start", "Vendor", "Priority", "Release Quantity", "UOM", "Weekly Capacity", "Unallocated Quantity"],
        data.map((w) => [w.runId, w.family, w.process, w.weekStart, w.vendorName, w.priority, w.releaseQuantity, w.uom, w.weeklyCapacity, w.unallocatedQuantity]),
      )
    }

    return NextResponse.json({ data, meta: { runId, horizonWeeks, rowCount: data.length } })
  } catch (err) {
    return errorResponse(err)
  }
}
