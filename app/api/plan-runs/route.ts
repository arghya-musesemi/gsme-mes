import { NextResponse, type NextRequest } from "next/server"
import { generatePlanSchema } from "@/lib/contracts/source"
import { listPlanRuns, generatePlan, getPlanRun, getPlanMessages } from "@/lib/server/dal"
import { errorResponse } from "@/lib/server/api-error"

export const runtime = "nodejs"
export const maxDuration = 60 // blueprint §13 Task 11 / §6 PLAN_MAX_DURATION_SECONDS

export async function GET() {
  try {
    const data = await listPlanRuns()
    return NextResponse.json({ data })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const parsed = generatePlanSchema.parse(body)
    const { runId } = await generatePlan(parsed)
    const [run, messages] = await Promise.all([getPlanRun(runId), getPlanMessages(runId)])
    return NextResponse.json({ data: { run, messages } }, { status: 201 })
  } catch (err) {
    return errorResponse(err)
  }
}
