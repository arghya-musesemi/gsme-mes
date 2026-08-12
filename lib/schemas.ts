import { z } from "zod"

// id / created_at / updated_at are DB-generated and excluded from all schemas below.
// Every DB column is nullable, but a handful of fields are marked required here
// because a record without them isn't meaningful for data entry. Relax `.min()`
// / drop `.optional()` as needed once real backend constraints are known.

export const demandSchema = z.object({
  product_id: z.string().min(1, "Product is required"),
  quantity_requested: z.coerce.number().int().positive("Must be a positive integer"),
  request_date: z.string().min(1, "Request date is required"),
})
// react-hook-form needs both the pre-coercion shape (what the form fields hold,
// e.g. quantity_requested as a raw string from an <input type="number">) and the
// post-coercion shape (what onSubmit receives after zod parses it).
export type DemandFormValues = z.input<typeof demandSchema>
export type DemandInput = z.output<typeof demandSchema>

export const productSchema = z.object({
  product_name: z.string().min(1, "Product name is required"),
  gross_die_per_wafer: z.coerce.number().nonnegative().optional(),
  cycle_time: z.coerce.number().int().nonnegative().optional(),
  buffer_qty: z.coerce.number().int().nonnegative().optional(),
  process: z.string().optional(),
  item_description: z.string().optional(),
  transit_time: z.coerce.number().int().nonnegative().optional(),
  moq: z.coerce.number().int().nonnegative().optional(),
  std_yield: z.coerce.number().nonnegative().optional(),
  is_inventory: z.boolean().optional(),
})
export type ProductFormValues = z.input<typeof productSchema>
export type ProductInput = z.output<typeof productSchema>

export const supplySchema = z.object({
  product_id: z.string().min(1, "Product is required"),
  quantity: z.coerce.number().int().positive("Must be a positive integer"),
})
export type SupplyFormValues = z.input<typeof supplySchema>
export type SupplyInput = z.output<typeof supplySchema>

export const vendorSchema = z.object({
  name: z.string().min(1, "Vendor name is required"),
  address: z.string().optional(),
})
export type VendorInput = z.infer<typeof vendorSchema>

export const wipSchema = z.object({
  product_id: z.string().min(1, "Product is required"),
  start_date: z.string().min(1, "Start date is required"),
  commit_date: z.string().optional(),
})
export type WipInput = z.infer<typeof wipSchema>

export const lotTableSchema = z.object({
  lot_number: z.string().optional(),
  fab_lot_number: z.string().optional(),
  product_id: z.string().min(1, "Product is required"),
  vendor_id: z.string().min(1, "Vendor is required"),
  current_quantity: z.coerce.number().int().nonnegative().optional(),
  start_quantity: z.coerce.number().int().nonnegative().optional(),
  start_date: z.string().optional(),
  commit_date: z.string().optional(),
  current_stage: z.string().optional(),
  is_hold: z.boolean().optional(),
})
export type LotTableFormValues = z.input<typeof lotTableSchema>
export type LotTableInput = z.output<typeof lotTableSchema>

export const vendorProductSchema = z.object({
  vendor_id: z.string().min(1, "Vendor is required"),
  product_id: z.string().min(1, "Product is required"),
  capacity: z.coerce.number().int().nonnegative().optional(),
  allocation: z.coerce.number().int().nonnegative().optional(),
  priority: z.coerce.number().int().nonnegative().optional(),
})
export type VendorProductFormValues = z.input<typeof vendorProductSchema>
export type VendorProductInput = z.output<typeof vendorProductSchema>
