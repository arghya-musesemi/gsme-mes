import { z } from "zod"

// Wire-format schemas for the eight source/configuration entities. snake_case,
// ISO dates as plain "YYYY-MM-DD" strings, UUIDs as strings. These validate
// input; DTOs returned by the DAL are typed separately in lib/server/dal.ts
// since they include DB-generated fields (id, timestamps, joined names).

// Loose id check (36-char hyphenated) rather than z.string().uuid(), which
// enforces RFC 4122 variant bits. Some existing rows carry hand-seeded IDs
// (e.g. 55555555-5555-5555-5555-555555555555) that are syntactically UUIDs
// but fail that stricter check. The database foreign key is the real
// referential guard; this only checks shape.
const id = () => z.string().regex(/^[0-9a-fA-F-]{36}$/, "Invalid id")

export const demandCreateSchema = z.object({
  product_id: id(),
  quantity_requested: z.coerce.number().int().positive(),
  requested_dock_date: z.string().min(1, "Requested dock date is required"),
  request_date: z.string().optional(),
})
export const demandUpdateSchema = demandCreateSchema.partial()
export type DemandCreate = z.infer<typeof demandCreateSchema>

export const lotCreateSchema = z.object({
  lot_number: z.string().min(1, "Lot number is required"),
  fab_lot_number: z.string().optional(),
  product_id: id(),
  vendor_id: id().optional().nullable(),
  // NOT NULL with no default at the DB level (lot_table.current_quantity /
  // start_quantity) — required here so a missing value fails with a clear
  // field-level Zod error instead of an opaque Postgres 23502.
  current_quantity: z.coerce.number().int().nonnegative(),
  start_quantity: z.coerce.number().int().nonnegative(),
  start_date: z.string().optional().nullable(),
  commit_date: z.string().optional().nullable(),
  current_stage: z.string().optional(),
  is_hold: z.coerce.boolean().optional(),
})
export const lotUpdateSchema = lotCreateSchema.partial()
export type LotCreate = z.infer<typeof lotCreateSchema>

export const productCreateSchema = z.object({
  product_name: z.string().min(1),
  family_code: z.string().min(1),
  gross_die_per_wafer: z.coerce.number().nonnegative().optional(),
  cycle_time: z.coerce.number().int().nonnegative().optional(),
  buffer_qty: z.coerce.number().int().nonnegative().optional(),
  process: z.string().min(1),
  item_description: z.string().optional(),
  transit_time: z.coerce.number().int().nonnegative().optional(),
  moq: z.coerce.number().int().nonnegative().optional(),
  std_yield: z.coerce.number().min(0).max(100).optional(),
  is_inventory: z.coerce.boolean().optional(),
})
export type ProductCreate = z.infer<typeof productCreateSchema>
export const productUpdateSchema = productCreateSchema.partial()

export const vendorCreateSchema = z.object({
  name: z.string().min(1),
  address: z.string().optional(),
  contact: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
})
export type VendorCreate = z.infer<typeof vendorCreateSchema>
export const vendorUpdateSchema = vendorCreateSchema.partial()

export const vendorProductCreateSchema = z.object({
  vendor_id: id(),
  product_id: id(),
  capacity: z.coerce.number().nonnegative(),
  allocation: z.coerce.number().min(0).max(100),
  priority: z.coerce.number().int().positive().default(1),
})
export type VendorProductCreate = z.infer<typeof vendorProductCreateSchema>
export const vendorProductUpdateSchema = vendorProductCreateSchema.partial()

// Family creation: one form generates the family's stage products and flow
// edges from a code, name, and an ordered list of middle stages — matching
// the <CODE>-<STAGE> convention migration 001 backfilled. Prevents a repeat
// of the PHY-FT drift. FAB (first) and FG (last) are fixed by the DAL, not
// client-supplied — the planner core requires exactly that shape (first
// process FAB, last process FG). `process` must be unique within a family
// (product_family_stage_unique) since it's what the planner and reports
// group by; `suffix` drives the product_name (<CODE>-<SUFFIX>) and is
// validated for uniqueness here too so two stages can't collide on name.
const stageInputSchema = z.object({
  process: z.string().min(1).max(40),
  suffix: z.string().min(1).max(20).regex(/^[A-Za-z0-9]+$/, "Letters and digits only"),
  is_inventory: z.coerce.boolean().optional().default(false),
})
export const familyCreateSchema = z
  .object({
    family_code: z.string().min(1).max(20).regex(/^[A-Za-z0-9]+$/, "Letters and digits only"),
    family_name: z.string().min(1),
    // Middle stages only, in order — e.g. [Die Bank, Assembly, FT] for the
    // classic flow, or with a custom stage inserted anywhere between them.
    stages: z.array(stageInputSchema).min(1, "At least one stage between FAB and FG is required").max(10),
  })
  .refine(
    (v) => new Set(v.stages.map((s) => s.process.trim().toLowerCase())).size === v.stages.length,
    { message: "Each stage must have a distinct process name", path: ["stages"] },
  )
  .refine(
    (v) => new Set(v.stages.map((s) => s.suffix.trim().toUpperCase())).size === v.stages.length,
    { message: "Each stage must have a distinct product-name suffix", path: ["stages"] },
  )
  .refine(
    (v) => v.stages.every((s) => !["fab", "fg"].includes(s.process.trim().toLowerCase())),
    { message: "FAB and FG are added automatically — do not include them as a middle stage", path: ["stages"] },
  )
export type FamilyCreate = z.infer<typeof familyCreateSchema>
export type StageInput = z.infer<typeof stageInputSchema>

export const serviceTypeCreateSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
})
export type ServiceTypeCreate = z.infer<typeof serviceTypeCreateSchema>

export const vendorServiceTypeCreateSchema = z.object({
  vendor_id: id(),
  service_type_id: id(),
})
export type VendorServiceTypeCreate = z.infer<typeof vendorServiceTypeCreateSchema>

export const horizonWeeksSchema = z.coerce.number().int().refine((v) => [13, 26, 52].includes(v), {
  message: "horizonWeeks must be 13, 26, or 52",
})

// Generate-plan input. finishedGoodProductIds is an array (null/omitted = all
// families) per the amended blueprint — the planner core already supports
// several families in one run via p_families uuid[].
export const generatePlanSchema = z.object({
  scenario: z.string().min(1).default("Baseline"),
  planDate: z.string().min(1),
  finishedGoodProductIds: z.array(id()).nullable().optional(),
  horizonWeeks: z.coerce.number().int().refine((v) => [13, 26, 52].includes(v)).default(52),
  bufferMode: z.enum(["fg_stock", "all_stage", "lead_time", "none"]).default("fg_stock"),
  allocationMode: z.enum(["percent", "split", "absolute"]).default("percent"),
  capacityScale: z.coerce.number().positive().max(10).default(1),
  demandScale: z.coerce.number().positive().max(10).default(1),
})
export type GeneratePlanInput = z.infer<typeof generatePlanSchema>
