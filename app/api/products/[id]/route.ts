import { NextResponse, type NextRequest } from "next/server"
import { productUpdateSchema } from "@/lib/contracts/source"
import { getProduct, updateProduct, deleteProduct } from "@/lib/server/dal"
import { errorResponse, notFound } from "@/lib/server/api-error"

export const runtime = "nodejs"

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params
    const data = await getProduct(id)
    if (!data) return notFound("Product")
    return NextResponse.json({ data })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params
    const body = await request.json()
    const parsed = productUpdateSchema.parse(body)
    const data = await updateProduct(id, parsed)
    if (!data) return notFound("Product")
    return NextResponse.json({ data })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params
    const ok = await deleteProduct(id)
    if (!ok) return notFound("Product")
    return NextResponse.json({ data: { id } })
  } catch (err) {
    return errorResponse(err)
  }
}
