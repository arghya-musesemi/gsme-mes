import { describe, expect, it } from "vitest"
import { ZodError, z } from "zod"
import { errorResponse, notFound } from "./api-error"

async function status(res: Response) {
  return res.status
}

async function body(res: Response) {
  return res.json()
}

describe("errorResponse", () => {
  it("maps a ZodError to 400 with field errors", async () => {
    const parsed = z.object({ x: z.string() }).safeParse({ x: 1 })
    const err = parsed.success ? undefined : (parsed.error as ZodError)
    const res = errorResponse(err)
    expect(await status(res)).toBe(400)
    const b = await body(res)
    expect(b.success).toBe(false)
    expect(b.error.fields).toBeDefined()
  })

  it("maps unique_violation (23505) to 409", async () => {
    const res = errorResponse({ code: "23505", constraint: "lot_table_lot_number_unique" })
    expect(await status(res)).toBe(409)
    const b = await body(res)
    expect(b.error.constraint).toBe("lot_table_lot_number_unique")
  })

  it("maps foreign_key_violation (23503) to 409", async () => {
    const res = errorResponse({ code: "23503" })
    expect(await status(res)).toBe(409)
  })

  it("maps check_violation (23514) to 400", async () => {
    const res = errorResponse({ code: "23514" })
    expect(await status(res)).toBe(400)
  })

  it("maps not_null_violation (23502) to 400", async () => {
    const res = errorResponse({ code: "23502" })
    expect(await status(res)).toBe(400)
  })

  it("maps a connection failure to 503", async () => {
    const res = errorResponse({ code: "ECONNREFUSED" })
    expect(await status(res)).toBe(503)
  })

  it("maps an unrecognized error to 500 without leaking details", async () => {
    const res = errorResponse(new Error("password=supersecret connection string leaked"))
    expect(await status(res)).toBe(500)
    const b = await body(res)
    expect(JSON.stringify(b)).not.toContain("supersecret")
  })
})

describe("notFound", () => {
  it("returns 404 naming the resource", async () => {
    const res = notFound("Demand")
    expect(await status(res)).toBe(404)
    const b = await body(res)
    expect(b.error.message).toContain("Demand")
  })
})
