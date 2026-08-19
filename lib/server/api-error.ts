import "server-only"
import { NextResponse } from "next/server"
import { ZodError } from "zod"

/** Postgres error codes we map to specific HTTP responses. */
const PG_UNIQUE_VIOLATION = "23505"
const PG_FOREIGN_KEY_VIOLATION = "23503"
const PG_CHECK_VIOLATION = "23514"
const PG_NOT_NULL_VIOLATION = "23502"

type PgError = { code?: string; constraint?: string; detail?: string; table?: string }

function isPgError(err: unknown): err is PgError {
  return typeof err === "object" && err !== null && "code" in err
}

/**
 * Maps a caught error to a safe HTTP response. Never leaks SQL text,
 * connection strings, or stack traces to the browser.
 */
export function errorResponse(err: unknown): NextResponse {
  if (err instanceof ZodError) {
    return NextResponse.json(
      { success: false, error: { fields: err.flatten().fieldErrors } },
      { status: 400 },
    )
  }

  if (isPgError(err)) {
    switch (err.code) {
      case PG_UNIQUE_VIOLATION:
        return NextResponse.json(
          {
            success: false,
            error: { message: "A record with this value already exists.", constraint: err.constraint },
          },
          { status: 409 },
        )
      case PG_FOREIGN_KEY_VIOLATION:
        return NextResponse.json(
          {
            success: false,
            error: { message: "This record is referenced by other data and cannot be changed.", constraint: err.constraint },
          },
          { status: 409 },
        )
      case PG_CHECK_VIOLATION:
      case PG_NOT_NULL_VIOLATION:
        return NextResponse.json(
          { success: false, error: { message: "The submitted values are not valid.", constraint: err.constraint } },
          { status: 400 },
        )
      case "ECONNREFUSED":
      case "57P03": // cannot_connect_now
        return NextResponse.json(
          { success: false, error: { message: "Database is unavailable. Please retry." } },
          { status: 503 },
        )
    }
  }

  console.error("[api] unhandled error", err)
  return NextResponse.json({ success: false, error: { message: "Unexpected server error." } }, { status: 500 })
}

export function notFound(resource: string): NextResponse {
  return NextResponse.json({ success: false, error: { message: `${resource} not found.` } }, { status: 404 })
}
