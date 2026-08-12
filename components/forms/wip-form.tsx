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
import { wipSchema, type WipInput } from "@/lib/schemas"
import { useSubmitRecord } from "@/lib/use-submit-record"
import { SubmitAlert } from "@/components/forms/submit-alert"
import { mockProducts, productSelectItems } from "@/lib/mock-data"

export function WipForm() {
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<WipInput>({
    resolver: zodResolver(wipSchema),
    defaultValues: { product_id: "" },
  })
  const { status, submitting, submit } = useSubmitRecord("/api/wip")

  const onSubmit = (values: WipInput) => submit(values, () => reset())

  return (
    <Card>
      <CardHeader>
        <CardTitle>New WIP</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="wip-product">Product</Label>
            <Controller
              control={control}
              name="product_id"
              render={({ field }) => (
                <Select items={productSelectItems} value={field.value ?? ""} onValueChange={field.onChange}>
                  <SelectTrigger id="wip-product" className="w-full">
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
            <Label htmlFor="wip-start-date">Start Date</Label>
            <Input id="wip-start-date" type="date" {...register("start_date")} />
            {errors.start_date && (
              <p className="text-sm text-destructive">{errors.start_date.message}</p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="wip-commit-date">Commit Date</Label>
            <Input id="wip-commit-date" type="date" {...register("commit_date")} />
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
