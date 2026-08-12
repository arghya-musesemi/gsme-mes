"use client"

import { useForm, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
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
import { lotTableSchema, type LotTableFormValues, type LotTableInput } from "@/lib/schemas"
import { useSubmitRecord } from "@/lib/use-submit-record"
import { SubmitAlert } from "@/components/forms/submit-alert"
import { mockProducts, mockVendors, productSelectItems, vendorSelectItems } from "@/lib/mock-data"

export function LotTableForm() {
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<LotTableFormValues, unknown, LotTableInput>({
    resolver: zodResolver(lotTableSchema),
    defaultValues: { product_id: "", vendor_id: "" },
  })
  const { status, submitting, submit } = useSubmitRecord("/api/lot-table")

  const onSubmit = (values: LotTableInput) => submit(values, () => reset())

  return (
    <Card>
      <CardHeader>
        <CardTitle>New Lot</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="lot-number">Lot Number</Label>
              <Input id="lot-number" {...register("lot_number")} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="lot-fab-number">Fab Lot Number</Label>
              <Input id="lot-fab-number" {...register("fab_lot_number")} />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="lot-product">Product</Label>
            <Controller
              control={control}
              name="product_id"
              render={({ field }) => (
                <Select items={productSelectItems} value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="lot-product" className="w-full">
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

          <div className="flex flex-col gap-2">
            <Label htmlFor="lot-vendor">Vendor</Label>
            <Controller
              control={control}
              name="vendor_id"
              render={({ field }) => (
                <Select items={vendorSelectItems} value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="lot-vendor" className="w-full">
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

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="lot-start-quantity">Start Quantity</Label>
              <Input id="lot-start-quantity" type="number" {...register("start_quantity")} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="lot-current-quantity">Current Quantity</Label>
              <Input id="lot-current-quantity" type="number" {...register("current_quantity")} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="lot-start-date">Start Date</Label>
              <Input id="lot-start-date" type="date" {...register("start_date")} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="lot-commit-date">Commit Date</Label>
              <Input id="lot-commit-date" type="date" {...register("commit_date")} />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="lot-current-stage">Current Stage</Label>
            <Input id="lot-current-stage" {...register("current_stage")} />
          </div>

          <div className="flex items-center gap-2">
            <Controller
              control={control}
              name="is_hold"
              render={({ field }) => (
                <Checkbox
                  id="lot-is-hold"
                  checked={field.value ?? false}
                  onCheckedChange={field.onChange}
                />
              )}
            />
            <Label htmlFor="lot-is-hold">On Hold</Label>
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
