import { NextResponse, type NextRequest } from "next/server"
import { demandUpdateSchema } from "@/lib/contracts/source"
import { getDemand, updateDemand, deleteDemand } from "@/lib/server/dal"
import { errorResponse, notFound } from "@/lib/server/api-error"

export const runtime = "nodejs"

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params
    const data = await getDemand(id)
    if (!data) return notFound("Demand")
    return NextResponse.json({ data })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params
    const body = await request.json()
    const parsed = demandUpdateSchema.parse(body)
    const data = await updateDemand(id, parsed)
    if (!data) return notFound("Demand")
    return NextResponse.json({ data })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params
    const ok = await deleteDemand(id)
    if (!ok) return notFound("Demand")
    return NextResponse.json({ data: { id } })
  } catch (err) {
    return errorResponse(err)
  }
}
