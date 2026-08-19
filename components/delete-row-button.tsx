"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"

export function DeleteRowButton({ endpoint, confirmLabel }: { endpoint: string; confirmLabel: string }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function onDelete() {
    if (!window.confirm(`Delete ${confirmLabel}? This cannot be undone.`)) return
    setError(null)
    startTransition(async () => {
      const res = await fetch(endpoint, { method: "DELETE" })
      if (!res.ok) {
        const body = await res.json().catch(() => null)
        setError(body?.error?.message ?? "Could not delete — it may be referenced elsewhere.")
        return
      }
      router.refresh()
    })
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={onDelete}
        disabled={isPending}
        className="text-xs text-red-600 underline underline-offset-2 disabled:opacity-50"
      >
        {isPending ? "Deleting…" : "Delete"}
      </button>
      {error && <span role="alert" className="text-xs text-red-600">{error}</span>}
    </span>
  )
}
