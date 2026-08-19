import { NextResponse, type NextRequest } from "next/server"
import { deleteVendorServiceType } from "@/lib/server/dal"
import { errorResponse, notFound } from "@/lib/server/api-error"

export const runtime = "nodejs"

type RouteContext = { params: Promise<{ vendorId: string; serviceTypeId: string }> }

// vendor_service_type has no surrogate id — a composite-key route matches
// the DAL's composite-key delete rather than inventing an id that isn't there.
export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const { vendorId, serviceTypeId } = await params
    const ok = await deleteVendorServiceType(vendorId, serviceTypeId)
    if (!ok) return notFound("Vendor service assignment")
    return NextResponse.json({ data: { vendorId, serviceTypeId } })
  } catch (err) {
    return errorResponse(err)
  }
}
