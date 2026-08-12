import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"

type Status = { type: "success" | "error"; message: string } | null

export function SubmitAlert({ status }: { status: Status }) {
  if (!status) return null

  return (
    <Alert variant={status.type === "error" ? "destructive" : "default"}>
      <AlertTitle>{status.type === "error" ? "Error" : "Success"}</AlertTitle>
      <AlertDescription>{status.message}</AlertDescription>
    </Alert>
  )
}
