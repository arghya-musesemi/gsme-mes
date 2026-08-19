import { NextResponse, type NextRequest } from "next/server"
import { familyCreateSchema } from "@/lib/contracts/source"
import { createFamily } from "@/lib/server/dal"
import { errorResponse } from "@/lib/server/api-error"

export const runtime = "nodejs"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const parsed = familyCreateSchema.parse(body)
    const data = await createFamily(parsed)
    return NextResponse.json({ data }, { status: 201 })
  } catch (err) {
    return errorResponse(err)
  }
}
