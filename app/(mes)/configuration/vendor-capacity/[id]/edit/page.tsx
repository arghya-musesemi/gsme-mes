import Link from "next/link"
import { notFound } from "next/navigation"
import { getVendorProduct, listProducts, listVendors } from "@/lib/server/dal"
import { VendorProductForm } from "@/components/vendor-product-form"

export const dynamic = "force-dynamic"

export default async function EditVendorCapacityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [vendorProduct, products, vendors] = await Promise.all([getVendorProduct(id), listProducts(), listVendors()])
  if (!vendorProduct) notFound()

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/configuration" className="text-sm text-muted-foreground underline underline-offset-4">
          &larr; Configuration
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          Edit capacity — {vendorProduct.vendorName} / {vendorProduct.productName}
        </h1>
      </div>
      <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <VendorProductForm mode="edit" products={products} vendors={vendors} vendorProduct={vendorProduct} />
      </div>
    </div>
  )
}
