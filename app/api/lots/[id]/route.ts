import { NextResponse, type NextRequest } from "next/server"
import { lotUpdateSchema } from "@/lib/contracts/source"
import { getLot, updateLot, deleteLot } from "@/lib/server/dal"
import { errorResponse, notFound } from "@/lib/server/api-error"

export const runtime = "nodejs"

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params
    const data = await getLot(id)
    if (!data) return notFound("Lot")
    return NextResponse.json({ data })
  } catch (err) {
    return errorResponse(err)
  }
}

// Same-row stage movement: PATCH updates this lot's existing row (product,
// stage, quantity, vendor) rather than inserting a second active row.
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params
    const body = await request.json()
    const parsed = lotUpdateSchema.parse(body)
    const data = await updateLot(id, parsed)
    if (!data) return notFound("Lot")
    return NextResponse.json({ data })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params
    const ok = await deleteLot(id)
    if (!ok) return notFound("Lot")
    return NextResponse.json({ data: { id } })
  } catch (err) {
    return errorResponse(err)
  }
}
