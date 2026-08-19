import { NextResponse, type NextRequest } from "next/server"
import { vendorProductUpdateSchema } from "@/lib/contracts/source"
import { getVendorProduct, updateVendorProduct, deleteVendorProduct } from "@/lib/server/dal"
import { errorResponse, notFound } from "@/lib/server/api-error"

export const runtime = "nodejs"

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params
    const data = await getVendorProduct(id)
    if (!data) return notFound("Vendor capacity")
    return NextResponse.json({ data })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params
    const body = await request.json()
    const parsed = vendorProductUpdateSchema.parse(body)
    const data = await updateVendorProduct(id, parsed)
    if (!data) return notFound("Vendor capacity")
    return NextResponse.json({ data })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params
    const ok = await deleteVendorProduct(id)
    if (!ok) return notFound("Vendor capacity")
    return NextResponse.json({ data: { id } })
  } catch (err) {
    return errorResponse(err)
  }
}
