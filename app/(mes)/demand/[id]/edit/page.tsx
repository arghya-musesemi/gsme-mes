import Link from "next/link"
import { notFound } from "next/navigation"
import { getDemand, listProducts } from "@/lib/server/dal"
import { DemandForm } from "@/components/demand-form"

export const dynamic = "force-dynamic"

export default async function EditDemandPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [demand, products] = await Promise.all([getDemand(id), listProducts()])
  if (!demand) notFound()

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/demand" className="text-sm text-muted-foreground underline underline-offset-4">
          &larr; Demand
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Edit demand line</h1>
      </div>
      <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <DemandForm mode="edit" products={products} demand={demand} />
      </div>
    </div>
  )
}
