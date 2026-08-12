"use client"

import { useState } from "react"

type Status = { type: "success" | "error"; message: string } | null

export function useSubmitRecord(endpoint: string) {
  const [status, setStatus] = useState<Status>(null)
  const [submitting, setSubmitting] = useState(false)

  async function submit(values: unknown, onSuccess?: () => void) {
    setSubmitting(true)
    setStatus(null)
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        setStatus({ type: "error", message: "Failed to submit. Check the fields and try again." })
        return
      }
      setStatus({ type: "success", message: "Record submitted." })
      onSuccess?.()
    } catch {
      setStatus({ type: "error", message: "Network error — is the dev server running?" })
    } finally {
      setSubmitting(false)
    }
  }

  return { status, submitting, submit }
}
