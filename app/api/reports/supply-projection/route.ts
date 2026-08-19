import { NextResponse, type NextRequest } from "next/server"
import { resolveReportParams } from "@/lib/server/report-params"
import { getSupplyProjection } from "@/lib/server/dal"
import { errorResponse } from "@/lib/server/api-error"
import { csvResponse } from "@/lib/csv"

export const runtime = "nodejs"

export async function GET(request: NextRequest) {
  try {
    const resolved = await resolveReportParams(request)
    if (resolved instanceof NextResponse) return resolved
    const { runId, horizonWeeks } = resolved
    const data = await getSupplyProjection(runId, horizonWeeks)

    if (request.nextUrl.searchParams.get("format") === "csv") {
      return csvResponse(
        `phoenix-supply-projection-run-${runId}-${horizonWeeks}-weeks.csv`,
        ["Run ID", "Supply Type", "Reference", "Product", "Quantity", "Available Date", "Available Week"],
        data.map((s) => [s.runId, s.supplyType, s.reference, s.product, s.quantity, s.availableDate, s.availableWeek]),
      )
    }

    return NextResponse.json({ data, meta: { runId, horizonWeeks, rowCount: data.length } })
  } catch (err) {
    return errorResponse(err)
  }
}
