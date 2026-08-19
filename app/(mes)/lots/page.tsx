import Link from "next/link"
import { listLots, listProducts, listVendors } from "@/lib/server/dal"
import { LotForm } from "@/components/lot-form"
import { DeleteRowButton } from "@/components/delete-row-button"

export const dynamic = "force-dynamic"

function fmt(n: string | number | null) {
  if (n === null) return "—"
  const num = typeof n === "string" ? Number(n) : n
  return Number.isNaN(num) ? String(n) : num.toLocaleString()
}

export default async function LotsPage() {
  const [lots, products, vendors] = await Promise.all([listLots(), listProducts(), listVendors()])

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Lots / WIP</h1>
        <p className="text-sm text-muted-foreground">
          <code className="rounded bg-foreground/5 px-1">lot_table</code> is the sole WIP source. Held lots stay
          visible but are excluded from planning. Moving a lot to a new stage updates this same row.
        </p>
      </div>

      <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <LotForm mode="create" products={products} vendors={vendors} />
      </div>

      <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-foreground/10 text-left text-xs text-muted-foreground">
              <th className="px-4 py-2 font-medium">Lot</th>
              <th className="px-4 py-2 font-medium">Fab lot</th>
              <th className="px-4 py-2 font-medium">Product / process</th>
              <th className="px-4 py-2 font-medium">Vendor</th>
              <th className="px-4 py-2 font-medium">Current / start qty</th>
              <th className="px-4 py-2 font-medium">Commit date</th>
              <th className="px-4 py-2 font-medium">Current stage</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {lots.map((l) => (
              <tr key={l.id} className="border-b border-foreground/5 last:border-0">
                <td className="px-4 py-2 font-medium">{l.lotNumber}</td>
                <td className="px-4 py-2 text-muted-foreground">{l.fabLotNumber ?? "—"}</td>
                <td className="px-4 py-2">
                  {l.productName} <span className="text-muted-foreground">({l.process})</span>
                </td>
                <td className="px-4 py-2">{l.vendorName ?? "—"}</td>
                <td className="px-4 py-2 tabular-nums">
                  {fmt(l.currentQuantity)} / {fmt(l.startQuantity)}
                </td>
                <td className="px-4 py-2 tabular-nums">{l.commitDate ?? "—"}</td>
                <td className="px-4 py-2">{l.currentStage ?? "—"}</td>
                <td className="px-4 py-2">
                  {l.isHold ? (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                      Excluded from planning
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">Active</span>
                  )}
                </td>
                <td className="px-4 py-2">
                  <span className="inline-flex items-center gap-3">
                    <Link href={`/lots/${l.id}/edit`} className="text-xs underline underline-offset-2">
                      Edit
                    </Link>
                    <DeleteRowButton endpoint={`/api/lots/${l.id}`} confirmLabel={`lot ${l.lotNumber}`} />
                  </span>
                </td>
              </tr>
            ))}
            {lots.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-6 text-center text-muted-foreground">
                  No lots yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
