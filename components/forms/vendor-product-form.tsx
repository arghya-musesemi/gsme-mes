"use client"

import { useForm, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  vendorProductSchema,
  type VendorProductFormValues,
  type VendorProductInput,
} from "@/lib/schemas"
import { useSubmitRecord } from "@/lib/use-submit-record"
import { SubmitAlert } from "@/components/forms/submit-alert"
import { mockProducts, mockVendors, productSelectItems, vendorSelectItems } from "@/lib/mock-data"

export function VendorProductForm() {
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<VendorProductFormValues, unknown, VendorProductInput>({
    resolver: zodResolver(vendorProductSchema),
    defaultValues: { vendor_id: "", product_id: "" },
  })
  const { status, submitting, submit } = useSubmitRecord("/api/vendor-product")

  const onSubmit = (values: VendorProductInput) => submit(values, () => reset())

  return (
    <Card>
      <CardHeader>
        <CardTitle>New Vendor Product</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="vendor-product-vendor">Vendor</Label>
            <Controller
              control={control}
              name="vendor_id"
              render={({ field }) => (
                <Select items={vendorSelectItems} value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="vendor-product-vendor" className="w-full">
                    <SelectValue placeholder="Select a vendor" />
                  </SelectTrigger>
                  <SelectContent>
                    {mockVendors.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.vendor_id && (
              <p className="text-sm text-destructive">{errors.vendor_id.message}</p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="vendor-product-product">Product</Label>
            <Controller
              control={control}
              name="product_id"
              render={({ field }) => (
                <Select items={productSelectItems} value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="vendor-product-product" className="w-full">
                    <SelectValue placeholder="Select a product" />
                  </SelectTrigger>
                  <SelectContent>
                    {mockProducts.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.product_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.product_id && (
              <p className="text-sm text-destructive">{errors.product_id.message}</p>
            )}
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="vendor-product-capacity">Capacity</Label>
              <Input id="vendor-product-capacity" type="number" {...register("capacity")} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="vendor-product-allocation">Allocation</Label>
              <Input id="vendor-product-allocation" type="number" {...register("allocation")} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="vendor-product-priority">Priority</Label>
              <Input id="vendor-product-priority" type="number" {...register("priority")} />
            </div>
          </div>

          <SubmitAlert status={status} />

          <Button type="submit" disabled={submitting} className="self-start">
            {submitting ? "Submitting..." : "Submit"}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
