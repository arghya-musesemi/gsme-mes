import { NextResponse, type NextRequest } from "next/server"
import { getPlanRun, getPlanMessages } from "@/lib/server/dal"
import { errorResponse, notFound } from "@/lib/server/api-error"

export const runtime = "nodejs"

type RouteContext = { params: Promise<{ runId: string }> }

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { runId } = await params
    const id = Number(runId)
    if (!Number.isInteger(id)) return notFound("Plan run")
    const [run, messages] = await Promise.all([getPlanRun(id), getPlanMessages(id)])
    if (!run) return notFound("Plan run")
    return NextResponse.json({ data: { run, messages } })
  } catch (err) {
    return errorResponse(err)
  }
}
