"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { Vendor } from "@/lib/server/dal"

type Props = { mode: "create"; vendor?: undefined } | { mode: "edit"; vendor: Vendor }

export function VendorForm({ mode, vendor }: Props) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const formId = mode === "edit" ? `vendor-edit-form-${vendor.id}` : "vendor-create-form"

  async function onSubmit(formData: FormData) {
    setSubmitting(true)
    setError(null)
    try {
      const payload = {
        name: formData.get("name"),
        address: formData.get("address") || undefined,
        contact: formData.get("contact") || undefined,
        phone: formData.get("phone") || undefined,
        email: formData.get("email") || undefined,
      }
      const res = await fetch(mode === "edit" ? `/api/vendors/${vendor.id}` : "/api/vendors", {
        method: mode === "edit" ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error?.message ?? `Could not ${mode === "edit" ? "update" : "create"} vendor.`)
        return
      }
      if (mode === "edit") {
        router.push("/configuration")
      } else {
        router.refresh()
        ;(document.getElementById(formId) as HTMLFormElement | null)?.reset()
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form id={formId} action={onSubmit} className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${formId}-name`}>Vendor name</Label>
        <Input id={`${formId}-name`} name="name" required defaultValue={vendor?.name} className="w-56" />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${formId}-address`}>Address</Label>
        <Input id={`${formId}-address`} name="address" defaultValue={vendor?.address ?? undefined} className="w-64" />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${formId}-contact`}>Contact</Label>
        <Input id={`${formId}-contact`} name="contact" defaultValue={vendor?.contact ?? undefined} className="w-40" />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${formId}-phone`}>Phone</Label>
        <Input id={`${formId}-phone`} name="phone" defaultValue={vendor?.phone ?? undefined} className="w-36" />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${formId}-email`}>Email</Label>
        <Input id={`${formId}-email`} name="email" type="email" defaultValue={vendor?.email ?? undefined} className="w-48" />
      </div>
      <Button type="submit" disabled={submitting}>
        {submitting ? (mode === "edit" ? "Saving…" : "Adding…") : mode === "edit" ? "Save changes" : "Add vendor"}
      </Button>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </form>
  )
}
