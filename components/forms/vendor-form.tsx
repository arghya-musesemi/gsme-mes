"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { vendorSchema, type VendorInput } from "@/lib/schemas"
import { useSubmitRecord } from "@/lib/use-submit-record"
import { SubmitAlert } from "@/components/forms/submit-alert"

export function VendorForm() {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<VendorInput>({ resolver: zodResolver(vendorSchema) })
  const { status, submitting, submit } = useSubmitRecord("/api/vendor")

  const onSubmit = (values: VendorInput) => submit(values, () => reset())

  return (
    <Card>
      <CardHeader>
        <CardTitle>New Vendor</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="vendor-name">Name</Label>
            <Input id="vendor-name" {...register("name")} />
            {errors.name && <p className="text-sm text-destructive">{errors.name.message}</p>}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="vendor-address">Address</Label>
            <Input id="vendor-address" {...register("address")} />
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
