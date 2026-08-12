import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { DemandForm } from "@/components/forms/demand-form"
import { ProductForm } from "@/components/forms/product-form"
import { SupplyForm } from "@/components/forms/supply-form"
import { VendorForm } from "@/components/forms/vendor-form"
import { WipForm } from "@/components/forms/wip-form"

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">MES Data Entry</h1>
        <p className="text-sm text-muted-foreground">
          Create records for Demand, Product, Supply, Vendor, and WIP.
        </p>
      </div>

      <Tabs defaultValue="demand">
        <TabsList className="grid w-full grid-cols-5">
          <TabsTrigger value="demand">Demand</TabsTrigger>
          <TabsTrigger value="product">Product</TabsTrigger>
          <TabsTrigger value="supply">Supply</TabsTrigger>
          <TabsTrigger value="vendor">Vendor</TabsTrigger>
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
        <TabsContent value="wip">
          <WipForm />
        </TabsContent>
      </Tabs>
    </div>
  )
}
