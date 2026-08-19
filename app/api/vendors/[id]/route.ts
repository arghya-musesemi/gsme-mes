import { NextResponse, type NextRequest } from "next/server"
import { vendorUpdateSchema } from "@/lib/contracts/source"
import { getVendor, updateVendor, deleteVendor } from "@/lib/server/dal"
import { errorResponse, notFound } from "@/lib/server/api-error"

export const runtime = "nodejs"

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params
    const data = await getVendor(id)
    if (!data) return notFound("Vendor")
    return NextResponse.json({ data })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params
    const body = await request.json()
    const parsed = vendorUpdateSchema.parse(body)
    const data = await updateVendor(id, parsed)
    if (!data) return notFound("Vendor")
    return NextResponse.json({ data })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params
    const ok = await deleteVendor(id)
    if (!ok) return notFound("Vendor")
    return NextResponse.json({ data: { id } })
  } catch (err) {
    return errorResponse(err)
  }
}
