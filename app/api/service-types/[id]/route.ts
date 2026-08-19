import { NextResponse, type NextRequest } from "next/server"
import { deleteServiceType } from "@/lib/server/dal"
import { errorResponse, notFound } from "@/lib/server/api-error"

export const runtime = "nodejs"

type RouteContext = { params: Promise<{ id: string }> }

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params
    const ok = await deleteServiceType(id)
    if (!ok) return notFound("Service type")
    return NextResponse.json({ data: { id } })
  } catch (err) {
    return errorResponse(err)
  }
}
