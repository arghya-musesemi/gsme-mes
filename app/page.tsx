import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { DemandForm } from "@/components/forms/demand-form"
import { ProductForm } from "@/components/forms/product-form"
import { SupplyForm } from "@/components/forms/supply-form"
import { VendorForm } from "@/components/forms/vendor-form"
import { WipForm } from "@/components/forms/wip-form"
import { LotTableForm } from "@/components/forms/lot-table-form"
import { VendorProductForm } from "@/components/forms/vendor-product-form"

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">MES Data Entry</h1>
        <p className="text-sm text-muted-foreground">
          Create records for Demand, Product, Supply, Vendor, Vendor Product, Lot, and WIP.
        </p>
      </div>

      <Tabs defaultValue="demand">
        <TabsList className="grid w-full grid-cols-4 sm:grid-cols-7">
          <TabsTrigger value="demand">Demand</TabsTrigger>
          <TabsTrigger value="product">Product</TabsTrigger>
          <TabsTrigger value="supply">Supply</TabsTrigger>
          <TabsTrigger value="vendor">Vendor</TabsTrigger>
          <TabsTrigger value="vendor-product">Vendor Product</TabsTrigger>
          <TabsTrigger value="lot-table">Lot</TabsTrigger>
          <TabsTrigger value="wip">WIP</TabsTrigger>
        </TabsList>

        <TabsContent value="demand">
          <DemandForm />
        </TabsContent>
        <TabsContent value="product">
          <ProductForm />
        </TabsContent>
        <TabsContent value="supply">
          <SupplyForm />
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
        <TabsContent value="wip">
          <WipForm />
        </TabsContent>
      </Tabs>
    </div>
  )
}
