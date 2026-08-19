import "server-only"
import { NextResponse, type NextRequest } from "next/server"
import { horizonWeeksSchema } from "@/lib/contracts/source"
import { getLatestCompletedRunId, getReleasedRunId } from "./dal"

/**
 * Resolves `runId` and `horizonWeeks` for a report route. Defaults to the
 * released run, falling back to the most recent COMPLETE/NEEDS_REVIEW run
 * when none is released.
 */
export async function resolveReportParams(
  request: NextRequest,
): Promise<{ runId: number; horizonWeeks: number } | NextResponse> {
  const params = request.nextUrl.searchParams
  const horizonWeeks = horizonWeeksSchema.catch(52).parse(params.get("horizonWeeks") ?? 52)

  const runIdParam = params.get("runId")
  let runId: number | null
  if (runIdParam) {
    runId = Number(runIdParam)
    if (!Number.isInteger(runId)) {
      return NextResponse.json({ success: false, error: { message: "runId must be an integer" } }, { status: 400 })
    }
  } else {
    runId = (await getReleasedRunId()) ?? (await getLatestCompletedRunId())
  }

  if (runId == null) {
    return NextResponse.json({ success: false, error: { message: "No completed plan run exists yet." } }, { status: 404 })
  }

  return { runId, horizonWeeks }
}
