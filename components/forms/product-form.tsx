"use client"

import { useForm, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { productSchema, type ProductFormValues, type ProductInput } from "@/lib/schemas"
import { useSubmitRecord } from "@/lib/use-submit-record"
import { SubmitAlert } from "@/components/forms/submit-alert"
import { mockProducts } from "@/lib/mock-data"

const productNameSelectItems = mockProducts.map((p) => ({
  value: p.product_name,
  label: p.product_name,
}))

export function ProductForm() {
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ProductFormValues, unknown, ProductInput>({
    resolver: zodResolver(productSchema),
    defaultValues: { product_name: "" },
  })
  const { status, submitting, submit } = useSubmitRecord("/api/product")

  const onSubmit = (values: ProductInput) => submit(values, () => reset())

  return (
    <Card>
      <CardHeader>
        <CardTitle>New Product</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="product-name">Product Name</Label>
            <Controller
              control={control}
              name="product_name"
              render={({ field }) => (
                <Select
                  items={productNameSelectItems}
                  value={field.value}
                  onValueChange={field.onChange}
                >
                  <SelectTrigger id="product-name" className="w-full">
                    <SelectValue placeholder="Select an existing product" />
                  </SelectTrigger>
                  <SelectContent>
                    {mockProducts.map((p) => (
                      <SelectItem key={p.id} value={p.product_name}>
                        {p.product_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.product_name && (
              <p className="text-sm text-destructive">{errors.product_name.message}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="product-gross-die">Gross Die / Wafer</Label>
              <Input id="product-gross-die" type="number" step="any" {...register("gross_die_per_wafer")} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="product-cycle-time">Cycle Time</Label>
              <Input id="product-cycle-time" type="number" {...register("cycle_time")} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="product-buffer-qty">Buffer Qty</Label>
              <Input id="product-buffer-qty" type="number" {...register("buffer_qty")} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="product-transit-time">Transit Time</Label>
              <Input id="product-transit-time" type="number" {...register("transit_time")} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="product-moq">MOQ</Label>
              <Input id="product-moq" type="number" {...register("moq")} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="product-std-yield">Std Yield</Label>
              <Input id="product-std-yield" type="number" step="any" {...register("std_yield")} />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="product-process">Process</Label>
            <Input id="product-process" {...register("process")} />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="product-description">Item Description</Label>
            <Textarea id="product-description" {...register("item_description")} />
          </div>

          <div className="flex items-center gap-2">
            <Controller
              control={control}
              name="is_inventory"
              render={({ field }) => (
                <Checkbox
                  id="product-is-inventory"
                  checked={field.value ?? false}
                  onCheckedChange={field.onChange}
                />
              )}
            />
            <Label htmlFor="product-is-inventory">Is Inventory</Label>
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
