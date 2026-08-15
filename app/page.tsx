import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { DemandForm } from "@/components/forms/demand-form"
import { ProductForm } from "@/components/forms/product-form"
import { VendorForm } from "@/components/forms/vendor-form"
import { LotTableForm } from "@/components/forms/lot-table-form"
import { VendorProductForm } from "@/components/forms/vendor-product-form"
import { ProductSearch } from "@/components/product-search"

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">MES</h1>
      </div>

      <div className="rounded-xl bg-card p-4 text-card-foreground ring-1 ring-foreground/10">
        <h2 className="mb-2 font-heading text-base font-medium">Search Products</h2>
        <ProductSearch />
      </div>

      <Tabs defaultValue="demand">
        <TabsList className="grid w-full grid-cols-3 sm:grid-cols-5">
          <TabsTrigger value="demand">Demand</TabsTrigger>
          <TabsTrigger value="product">Product</TabsTrigger>
          <TabsTrigger value="vendor">Vendor</TabsTrigger>
          <TabsTrigger value="vendor-product">Vendor Product</TabsTrigger>
          <TabsTrigger value="lot-table">Lot</TabsTrigger>
        </TabsList>

        <TabsContent value="demand">
          <DemandForm />
        </TabsContent>
        <TabsContent value="product">
          <ProductForm />
        </TabsContent>
        <TabsContent value="vendor">
          <VendorForm />
        </TabsContent>
        <TabsContent value="vendor-product">
          <VendorProductForm />
        </TabsContent>
        <TabsContent value="lot-table">
          <LotTableForm />
        </TabsContent>
      </Tabs>
    </div>
  )
}
