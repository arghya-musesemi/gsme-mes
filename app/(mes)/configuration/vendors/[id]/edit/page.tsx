import Link from "next/link"
import { notFound } from "next/navigation"
import { getVendor } from "@/lib/server/dal"
import { VendorForm } from "@/components/vendor-form"

export const dynamic = "force-dynamic"

export default async function EditVendorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const vendor = await getVendor(id)
  if (!vendor) notFound()

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/configuration" className="text-sm text-muted-foreground underline underline-offset-4">
          &larr; Configuration
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Edit {vendor.name}</h1>
      </div>
      <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <VendorForm mode="edit" vendor={vendor} />
      </div>
    </div>
  )
}
