import { NextResponse, type NextRequest } from "next/server"
import { releasePlanRun } from "@/lib/server/dal"
import { errorResponse, notFound } from "@/lib/server/api-error"

export const runtime = "nodejs"

type RouteContext = { params: Promise<{ runId: string }> }

export async function POST(_request: NextRequest, { params }: RouteContext) {
  try {
    const { runId } = await params
    const id = Number(runId)
    if (!Number.isInteger(id)) return notFound("Plan run")
    const data = await releasePlanRun(id)
    if (!data) return notFound("Plan run")
    return NextResponse.json({ data })
  } catch (err) {
    if (err instanceof Error && (err as Error & { code?: string }).code === "RELEASE_REJECTED") {
      return NextResponse.json({ success: false, error: { message: err.message } }, { status: 409 })
    }
    return errorResponse(err)
  }
}
