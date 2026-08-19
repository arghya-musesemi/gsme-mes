import { describe, expect, it } from "vitest"
import {
  demandCreateSchema,
  lotCreateSchema,
  vendorProductCreateSchema,
  familyCreateSchema,
  generatePlanSchema,
  horizonWeeksSchema,
} from "./source"

// A hand-seeded fixture id (variant nibble '5', not RFC 4122 8/9/a/b) — the
// exact shape that broke z.string().uuid() and is why the loose id() check
// exists. See lib/contracts/source.ts.
const HAND_SEEDED_ID = "55555555-5555-5555-5555-555555555555"

describe("demandCreateSchema", () => {
  it("accepts a valid demand line", () => {
    const result = demandCreateSchema.safeParse({
      product_id: HAND_SEEDED_ID,
      quantity_requested: "1000",
      requested_dock_date: "2026-12-01",
    })
    expect(result.success).toBe(true)
  })

  it("accepts hand-seeded fixture ids that fail strict RFC 4122 uuid()", () => {
    const result = demandCreateSchema.safeParse({
      product_id: HAND_SEEDED_ID,
      quantity_requested: 1,
      requested_dock_date: "2026-12-01",
    })
    expect(result.success).toBe(true)
  })

  it("requires requested_dock_date", () => {
    const result = demandCreateSchema.safeParse({
      product_id: HAND_SEEDED_ID,
      quantity_requested: 1,
    })
    expect(result.success).toBe(false)
  })

  it("rejects non-positive quantity", () => {
    const result = demandCreateSchema.safeParse({
      product_id: HAND_SEEDED_ID,
      quantity_requested: 0,
      requested_dock_date: "2026-12-01",
    })
    expect(result.success).toBe(false)
  })
})

describe("lotCreateSchema", () => {
  it("requires a non-empty lot_number", () => {
    const result = lotCreateSchema.safeParse({
      lot_number: "",
      product_id: HAND_SEEDED_ID,
    })
    expect(result.success).toBe(false)
  })

  it("allows a null vendor_id", () => {
    const result = lotCreateSchema.safeParse({
      lot_number: "PH0001.00",
      product_id: HAND_SEEDED_ID,
      vendor_id: null,
      current_quantity: 0,
      start_quantity: 0,
    })
    expect(result.success).toBe(true)
  })

  it("requires current_quantity and start_quantity, matching lot_table's NOT NULL columns", () => {
    const result = lotCreateSchema.safeParse({
      lot_number: "PH0001.00",
      product_id: HAND_SEEDED_ID,
    })
    expect(result.success).toBe(false)
  })
})

describe("vendorProductCreateSchema", () => {
  it("clamps allocation to 0-100", () => {
    const result = vendorProductCreateSchema.safeParse({
      vendor_id: HAND_SEEDED_ID,
      product_id: HAND_SEEDED_ID,
      capacity: 100,
      allocation: 150,
    })
    expect(result.success).toBe(false)
  })

  it("defaults priority to 1", () => {
    const result = vendorProductCreateSchema.parse({
      vendor_id: HAND_SEEDED_ID,
      product_id: HAND_SEEDED_ID,
      capacity: 100,
      allocation: 100,
    })
    expect(result.priority).toBe(1)
  })
})

describe("familyCreateSchema", () => {
  const stages = [{ process: "Die Bank", suffix: "DIE", is_inventory: true }]

  it("rejects a family code with punctuation", () => {
    const result = familyCreateSchema.safeParse({ family_code: "A-B", family_name: "Test", stages })
    expect(result.success).toBe(false)
  })

  it("accepts a plain alphanumeric code with at least one middle stage", () => {
    const result = familyCreateSchema.safeParse({ family_code: "AB12", family_name: "Test", stages })
    expect(result.success).toBe(true)
  })

  it("rejects zero middle stages", () => {
    const result = familyCreateSchema.safeParse({ family_code: "AB12", family_name: "Test", stages: [] })
    expect(result.success).toBe(false)
  })

  it("rejects duplicate process names among stages", () => {
    const result = familyCreateSchema.safeParse({
      family_code: "AB12",
      family_name: "Test",
      stages: [
        { process: "Test", suffix: "T1", is_inventory: false },
        { process: "Test", suffix: "T2", is_inventory: false },
      ],
    })
    expect(result.success).toBe(false)
  })

  it("rejects duplicate suffixes among stages", () => {
    const result = familyCreateSchema.safeParse({
      family_code: "AB12",
      family_name: "Test",
      stages: [
        { process: "Test A", suffix: "T", is_inventory: false },
        { process: "Test B", suffix: "T", is_inventory: false },
      ],
    })
    expect(result.success).toBe(false)
  })

  it("rejects a middle stage literally named FAB or FG", () => {
    const result = familyCreateSchema.safeParse({
      family_code: "AB12",
      family_name: "Test",
      stages: [{ process: "FAB", suffix: "F2", is_inventory: false }],
    })
    expect(result.success).toBe(false)
  })

  it("accepts a custom stage inserted between the classic ones", () => {
    const result = familyCreateSchema.safeParse({
      family_code: "AB12",
      family_name: "Test",
      stages: [
        { process: "Die Bank", suffix: "DIE", is_inventory: true },
        { process: "Assembly", suffix: "ASSY", is_inventory: false },
        { process: "Underfill", suffix: "UF", is_inventory: false },
        { process: "FT", suffix: "FT", is_inventory: false },
      ],
    })
    expect(result.success).toBe(true)
  })
})

describe("horizonWeeksSchema", () => {
  it.each([13, 26, 52])("accepts %i", (v) => {
    expect(horizonWeeksSchema.safeParse(v).success).toBe(true)
  })

  it("rejects a horizon outside 13/26/52", () => {
    expect(horizonWeeksSchema.safeParse(20).success).toBe(false)
  })
})

describe("generatePlanSchema", () => {
  it("defaults finishedGoodProductIds to undefined (all families) when omitted", () => {
    const result = generatePlanSchema.parse({ planDate: "2026-08-15" })
    expect(result.finishedGoodProductIds).toBeUndefined()
    expect(result.horizonWeeks).toBe(52)
    expect(result.bufferMode).toBe("fg_stock")
  })

  it("accepts an explicit array of finished-good ids", () => {
    const result = generatePlanSchema.parse({
      planDate: "2026-08-15",
      finishedGoodProductIds: [HAND_SEEDED_ID],
    })
    expect(result.finishedGoodProductIds).toEqual([HAND_SEEDED_ID])
  })

  it("rejects an out-of-range capacityScale", () => {
    const result = generatePlanSchema.safeParse({ planDate: "2026-08-15", capacityScale: 11 })
    expect(result.success).toBe(false)
  })
})
