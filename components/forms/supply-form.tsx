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
import { supplySchema, type SupplyFormValues, type SupplyInput } from "@/lib/schemas"
import { useSubmitRecord } from "@/lib/use-submit-record"
import { SubmitAlert } from "@/components/forms/submit-alert"
import { mockProducts, productSelectItems } from "@/lib/mock-data"

export function SupplyForm() {
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SupplyFormValues, unknown, SupplyInput>({
    resolver: zodResolver(supplySchema),
    defaultValues: { product_id: "" },
  })
  const { status, submitting, submit } = useSubmitRecord("/api/supply")

  const onSubmit = (values: SupplyInput) => submit(values, () => reset())

  return (
    <Card>
      <CardHeader>
        <CardTitle>New Supply</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="supply-product">Product</Label>
            <Controller
              control={control}
              name="product_id"
              render={({ field }) => (
                <Select items={productSelectItems} value={field.value ?? ""} onValueChange={field.onChange}>
                  <SelectTrigger id="supply-product" className="w-full">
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
            <Label htmlFor="supply-quantity">Quantity</Label>
            <Input id="supply-quantity" type="number" {...register("quantity")} />
            {errors.quantity && (
              <p className="text-sm text-destructive">{errors.quantity.message}</p>
            )}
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
