"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { Vendor, ServiceType } from "@/lib/server/dal"

export function ServiceTypeCreateForm() {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(formData: FormData) {
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch("/api/service-types", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: formData.get("code"), name: formData.get("name") }),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error?.message ?? "Could not create service type.")
        return
      }
      router.refresh()
      ;(document.getElementById("service-type-create-form") as HTMLFormElement | null)?.reset()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form id="service-type-create-form" action={onSubmit} className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1">
        <Label htmlFor="st_code">Code</Label>
        <Input id="st_code" name="code" placeholder="e.g. fab" required className="w-32" />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="st_name">Name</Label>
        <Input id="st_name" name="name" placeholder="e.g. Fab" required className="w-48" />
      </div>
      <Button type="submit" disabled={submitting}>
        {submitting ? "Adding…" : "Add service type"}
      </Button>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </form>
  )
}

export function VendorServiceTypeCreateForm({ vendors, serviceTypes }: { vendors: Vendor[]; serviceTypes: ServiceType[] }) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(formData: FormData) {
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch("/api/vendor-service-types", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vendor_id: formData.get("vendor_id"),
          service_type_id: formData.get("service_type_id"),
        }),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error?.message ?? "Could not create vendor-service assignment.")
        return
      }
      router.refresh()
      ;(document.getElementById("vst-create-form") as HTMLFormElement | null)?.reset()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form id="vst-create-form" action={onSubmit} className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1">
        <Label htmlFor="vst_vendor_id">Vendor</Label>
        <select id="vst_vendor_id" name="vendor_id" required className="h-9 w-48 rounded-md border border-input bg-transparent px-3 text-sm">
          <option value="" disabled defaultChecked>Select vendor</option>
          {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="vst_service_type_id">Service</Label>
        <select id="vst_service_type_id" name="service_type_id" required className="h-9 w-48 rounded-md border border-input bg-transparent px-3 text-sm">
          <option value="" disabled defaultChecked>Select service</option>
          {serviceTypes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      <Button type="submit" disabled={submitting}>
        {submitting ? "Assigning…" : "Assign"}
      </Button>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </form>
  )
}
