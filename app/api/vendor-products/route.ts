import { NextResponse, type NextRequest } from "next/server"
import { vendorProductCreateSchema } from "@/lib/contracts/source"
import { listVendorProducts, createVendorProduct } from "@/lib/server/dal"
import { errorResponse } from "@/lib/server/api-error"

export const runtime = "nodejs"

export async function GET() {
  try {
    const data = await listVendorProducts()
    return NextResponse.json({ data })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const parsed = vendorProductCreateSchema.parse(body)
    const data = await createVendorProduct(parsed)
    return NextResponse.json({ data }, { status: 201 })
  } catch (err) {
    return errorResponse(err)
  }
}
