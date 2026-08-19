import Link from "next/link"
import { listDemand, listProducts } from "@/lib/server/dal"
import { DemandForm } from "@/components/demand-form"
import { DeleteRowButton } from "@/components/delete-row-button"

export const dynamic = "force-dynamic"

function fmt(n: string | number) {
  const num = typeof n === "string" ? Number(n) : n
  return Number.isNaN(num) ? String(n) : num.toLocaleString()
}

export default async function DemandPage() {
  const [demand, products] = await Promise.all([listDemand(), listProducts()])

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Demand</h1>
        <p className="text-sm text-muted-foreground">Planning-input demand lines. Requested dock date is the authoritative need-by date and drives scheduling.</p>
      </div>

      <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <DemandForm mode="create" products={products} />
      </div>

      <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-foreground/10 text-left text-xs text-muted-foreground">
              <th className="px-4 py-2 font-medium">Product</th>
              <th className="px-4 py-2 font-medium">Quantity</th>
              <th className="px-4 py-2 font-medium">Requested dock date</th>
              <th className="px-4 py-2 font-medium">Request date</th>
              <th className="px-4 py-2 font-medium">Created</th>
              <th className="px-4 py-2 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {demand.map((d) => (
              <tr key={d.id} className="border-b border-foreground/5 last:border-0">
                <td className="px-4 py-2">{d.productName}</td>
                <td className="px-4 py-2 tabular-nums">{fmt(d.quantityRequested)}</td>
                <td className="px-4 py-2 tabular-nums font-medium">{d.requestedDockDate}</td>
                <td className="px-4 py-2 tabular-nums text-muted-foreground">{d.requestDate ?? "—"}</td>
                <td className="px-4 py-2 text-muted-foreground">{new Date(d.createdAt).toLocaleDateString()}</td>
                <td className="px-4 py-2">
                  <span className="inline-flex items-center gap-3">
                    <Link href={`/demand/${d.id}/edit`} className="text-xs underline underline-offset-2">
                      Edit
                    </Link>
                    <DeleteRowButton endpoint={`/api/demands/${d.id}`} confirmLabel={`this demand line`} />
                  </span>
                </td>
              </tr>
            ))}
            {demand.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">
                  No demand lines yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
