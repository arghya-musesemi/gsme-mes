import Link from "next/link"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  listProducts,
  listVendors,
  listVendorProducts,
  listServiceTypes,
  listVendorServiceTypes,
} from "@/lib/server/dal"
import { FamilyCreateForm } from "@/components/family-create-form"
import { VendorForm } from "@/components/vendor-form"
import { VendorProductForm } from "@/components/vendor-product-form"
import { ServiceTypeCreateForm, VendorServiceTypeCreateForm } from "@/components/service-type-create-form"
import { DeleteRowButton } from "@/components/delete-row-button"

export const dynamic = "force-dynamic"

export default async function ConfigurationPage() {
  const [products, vendors, vendorProducts, serviceTypes, vendorServiceTypes] = await Promise.all([
    listProducts(),
    listVendors(),
    listVendorProducts(),
    listServiceTypes(),
    listVendorServiceTypes(),
  ])

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Configuration</h1>
        <p className="text-sm text-muted-foreground">Product families, vendors, vendor capacity, and service assignments.</p>
      </div>

      <Tabs defaultValue="products">
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4">
          <TabsTrigger value="products">Products</TabsTrigger>
          <TabsTrigger value="vendors">Vendors</TabsTrigger>
          <TabsTrigger value="capacity">Vendor Capacity</TabsTrigger>
          <TabsTrigger value="services">Services</TabsTrigger>
        </TabsList>

        <TabsContent value="products" className="flex flex-col gap-4 pt-4">
          <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="mb-2 text-sm font-semibold">New family</h2>
            <FamilyCreateForm />
          </div>
          <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-foreground/10 text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Family</th>
                  <th className="px-4 py-2 font-medium">Product</th>
                  <th className="px-4 py-2 font-medium">Process</th>
                  <th className="px-4 py-2 font-medium">Std yield</th>
                  <th className="px-4 py-2 font-medium">Cycle</th>
                  <th className="px-4 py-2 font-medium">MOQ</th>
                  <th className="px-4 py-2 font-medium">Inventory</th>
                  <th className="px-4 py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id} className="border-b border-foreground/5 last:border-0">
                    <td className="px-4 py-2 text-muted-foreground">{p.familyCode}</td>
                    <td className="px-4 py-2 font-medium">{p.productName}</td>
                    <td className="px-4 py-2">{p.process}</td>
                    <td className="px-4 py-2 tabular-nums">{p.stdYield ?? "—"}</td>
                    <td className="px-4 py-2 tabular-nums">{p.cycleTime ?? "—"}</td>
                    <td className="px-4 py-2 tabular-nums">{p.moq ?? "—"}</td>
                    <td className="px-4 py-2">{p.isInventory ? "yes" : "no"}</td>
                    <td className="px-4 py-2">
                      <span className="inline-flex items-center gap-3">
                        <Link href={`/configuration/products/${p.id}/edit`} className="text-xs underline underline-offset-2">
                          Edit
                        </Link>
                        <DeleteRowButton endpoint={`/api/products/${p.id}`} confirmLabel={p.productName} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="vendors" className="flex flex-col gap-4 pt-4">
          <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="mb-2 text-sm font-semibold">New vendor</h2>
            <VendorForm mode="create" />
          </div>
          <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-foreground/10 text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Vendor</th>
                  <th className="px-4 py-2 font-medium">Address</th>
                  <th className="px-4 py-2 font-medium">Contact</th>
                  <th className="px-4 py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {vendors.map((v) => (
                  <tr key={v.id} className="border-b border-foreground/5 last:border-0">
                    <td className="px-4 py-2 font-medium">{v.name}</td>
                    <td className="px-4 py-2 text-muted-foreground">{v.address ?? "—"}</td>
                    <td className="px-4 py-2 text-muted-foreground">{v.contact ?? "—"}</td>
                    <td className="px-4 py-2">
                      <span className="inline-flex items-center gap-3">
                        <Link href={`/configuration/vendors/${v.id}/edit`} className="text-xs underline underline-offset-2">
                          Edit
                        </Link>
                        <DeleteRowButton endpoint={`/api/vendors/${v.id}`} confirmLabel={v.name} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="capacity" className="flex flex-col gap-4 pt-4">
          <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="mb-2 text-sm font-semibold">New vendor capacity</h2>
            <VendorProductForm mode="create" products={products} vendors={vendors} />
          </div>

          <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-foreground/10 text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Process / product</th>
                  <th className="px-4 py-2 font-medium">Vendor</th>
                  <th className="px-4 py-2 font-medium">Capacity</th>
                  <th className="px-4 py-2 font-medium">Allocation %</th>
                  <th className="px-4 py-2 font-medium">Priority</th>
                  <th className="px-4 py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {vendorProducts.map((vp) => (
                  <tr key={vp.id} className="border-b border-foreground/5 last:border-0">
                    <td className="px-4 py-2">
                      {vp.productName} <span className="text-muted-foreground">({vp.process})</span>
                    </td>
                    <td className="px-4 py-2">{vp.vendorName}</td>
                    <td className="px-4 py-2 tabular-nums">{vp.capacity}</td>
                    <td className="px-4 py-2 tabular-nums">{vp.allocation}</td>
                    <td className="px-4 py-2 tabular-nums">{vp.priority}</td>
                    <td className="px-4 py-2">
                      <span className="inline-flex items-center gap-3">
                        <Link href={`/configuration/vendor-capacity/${vp.id}/edit`} className="text-xs underline underline-offset-2">
                          Edit
                        </Link>
                        <DeleteRowButton
                          endpoint={`/api/vendor-products/${vp.id}`}
                          confirmLabel={`${vp.vendorName} / ${vp.productName}`}
                        />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="services" className="flex flex-col gap-4 pt-4">
          <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="mb-2 text-sm font-semibold">New service type</h2>
            <ServiceTypeCreateForm />
          </div>
          <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-foreground/10 text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Code</th>
                  <th className="px-4 py-2 font-medium">Name</th>
                  <th className="px-4 py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {serviceTypes.map((st) => (
                  <tr key={st.id} className="border-b border-foreground/5 last:border-0">
                    <td className="px-4 py-2 font-medium">{st.code}</td>
                    <td className="px-4 py-2">{st.name}</td>
                    <td className="px-4 py-2">
                      <DeleteRowButton
                        endpoint={`/api/service-types/${st.id}`}
                        confirmLabel={`service type ${st.name} (also removes its vendor assignments)`}
                      />
                    </td>
                  </tr>
                ))}
                {serviceTypes.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-center text-muted-foreground">
                      No service types yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="mb-2 text-sm font-semibold">Assign vendor to service</h2>
            <VendorServiceTypeCreateForm vendors={vendors} serviceTypes={serviceTypes} />
          </div>
          <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-foreground/10 text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Vendor</th>
                  <th className="px-4 py-2 font-medium">Service</th>
                  <th className="px-4 py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {vendorServiceTypes.map((vst) => (
                  <tr key={`${vst.vendorId}-${vst.serviceTypeId}`} className="border-b border-foreground/5 last:border-0">
                    <td className="px-4 py-2">{vst.vendorName}</td>
                    <td className="px-4 py-2">{vst.serviceName}</td>
                    <td className="px-4 py-2">
                      <DeleteRowButton
                        endpoint={`/api/vendor-service-types/${vst.vendorId}/${vst.serviceTypeId}`}
                        confirmLabel={`${vst.vendorName} / ${vst.serviceName} assignment`}
                      />
                    </td>
                  </tr>
                ))}
                {vendorServiceTypes.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-center text-muted-foreground">
                      No vendor-service assignments yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}
