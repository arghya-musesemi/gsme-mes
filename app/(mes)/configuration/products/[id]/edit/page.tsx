import Link from "next/link"
import { notFound } from "next/navigation"
import { getProduct } from "@/lib/server/dal"
import { ProductForm } from "@/components/product-form"

export const dynamic = "force-dynamic"

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const product = await getProduct(id)
  if (!product) notFound()

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/configuration" className="text-sm text-muted-foreground underline underline-offset-4">
          &larr; Configuration
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Edit {product.productName}</h1>
      </div>
      <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <ProductForm mode="edit" product={product} />
      </div>
    </div>
  )
}
