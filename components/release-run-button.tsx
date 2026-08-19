"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"

export function ReleaseRunButton({
  runId,
  status,
  isReleased,
}: {
  runId: number
  status: string
  isReleased: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const disabled = isPending || isReleased || status === "RUNNING" || status === "FAILED"

  function onRelease() {
    setError(null)
    startTransition(async () => {
      const res = await fetch(`/api/plan-runs/${runId}/release`, { method: "POST" })
      if (!res.ok) {
        const body = await res.json().catch(() => null)
        setError(body?.error?.message ?? "Could not release this run.")
        return
      }
      router.refresh()
    })
  }

  if (isReleased) {
    return <span className="rounded-full bg-emerald-100 px-3 py-1.5 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">Released</span>
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={onRelease}
        disabled={disabled}
        className="rounded-md bg-foreground px-3 py-1.5 text-sm font-medium text-background disabled:opacity-40"
      >
        {isPending ? "Releasing…" : "Release this run"}
      </button>
      {error && <span role="alert" className="text-sm text-red-600">{error}</span>}
    </span>
  )
}
