import { NextResponse, type NextRequest } from "next/server"
import { productCreateSchema } from "@/lib/contracts/source"
import { listProducts, listFinishedGoods, createProduct } from "@/lib/server/dal"
import { errorResponse } from "@/lib/server/api-error"

export const runtime = "nodejs"

export async function GET(request: NextRequest) {
  try {
    const fgOnly = request.nextUrl.searchParams.get("finishedGoods") === "true"
    const data = fgOnly ? await listFinishedGoods() : await listProducts()
    return NextResponse.json({ data })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const parsed = productCreateSchema.parse(body)
    const data = await createProduct(parsed)
    return NextResponse.json({ data }, { status: 201 })
  } catch (err) {
    return errorResponse(err)
  }
}
