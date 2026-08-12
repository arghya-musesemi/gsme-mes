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
import { demandSchema, type DemandFormValues, type DemandInput } from "@/lib/schemas"
import { useSubmitRecord } from "@/lib/use-submit-record"
import { SubmitAlert } from "@/components/forms/submit-alert"
import { mockProducts, productSelectItems } from "@/lib/mock-data"

export function DemandForm() {
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<DemandFormValues, unknown, DemandInput>({
    resolver: zodResolver(demandSchema),
    defaultValues: { product_id: "" },
  })
  const { status, submitting, submit } = useSubmitRecord("/api/demand")

  const onSubmit = (values: DemandInput) => submit(values, () => reset())

  return (
    <Card>
      <CardHeader>
        <CardTitle>New Demand</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="demand-product">Product</Label>
            <Controller
              control={control}
              name="product_id"
              render={({ field }) => (
                <Select items={productSelectItems} value={field.value ?? ""} onValueChange={field.onChange}>
                  <SelectTrigger id="demand-product" className="w-full">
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
            <Label htmlFor="demand-quantity">Quantity Requested</Label>
            <Input
              id="demand-quantity"
              type="number"
              {...register("quantity_requested")}
            />
            {errors.quantity_requested && (
              <p className="text-sm text-destructive">{errors.quantity_requested.message}</p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="demand-date">Request Date</Label>
            <Input id="demand-date" type="date" {...register("request_date")} />
            {errors.request_date && (
              <p className="text-sm text-destructive">{errors.request_date.message}</p>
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
