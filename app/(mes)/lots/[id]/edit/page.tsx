import Link from "next/link"
import { notFound } from "next/navigation"
import { getLot, listProducts, listVendors } from "@/lib/server/dal"
import { LotForm } from "@/components/lot-form"

export const dynamic = "force-dynamic"

export default async function EditLotPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [lot, products, vendors] = await Promise.all([getLot(id), listProducts(), listVendors()])
  if (!lot) notFound()

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/lots" className="text-sm text-muted-foreground underline underline-offset-4">
          &larr; Lots / WIP
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Edit lot {lot.lotNumber}</h1>
      </div>
      <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <LotForm mode="edit" products={products} vendors={vendors} lot={lot} />
      </div>
    </div>
  )
}
