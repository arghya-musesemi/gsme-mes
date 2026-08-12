import { NextResponse } from "next/server"
import { vendorProductSchema } from "@/lib/schemas"

export async function POST(request: Request) {
  const body = await request.json()
  const parsed = vendorProductSchema.safeParse(body)

  if (!parsed.success) {
    return NextResponse.json({ success: false, error: parsed.error.flatten() }, { status: 400 })
  }

  console.log("[vendor_product] new record", parsed.data)
  return NextResponse.json({ success: true, data: parsed.data })
}
