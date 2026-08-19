import { NextResponse, type NextRequest } from "next/server"
import { vendorCreateSchema } from "@/lib/contracts/source"
import { listVendors, createVendor } from "@/lib/server/dal"
import { errorResponse } from "@/lib/server/api-error"

export const runtime = "nodejs"

export async function GET() {
  try {
    const data = await listVendors()
    return NextResponse.json({ data })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const parsed = vendorCreateSchema.parse(body)
    const data = await createVendor(parsed)
    return NextResponse.json({ data }, { status: 201 })
  } catch (err) {
    return errorResponse(err)
  }
}
