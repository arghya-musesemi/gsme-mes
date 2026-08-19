import "server-only"
import { query, queryOne, withTransaction } from "./db"
import type {
  DemandCreate,
  LotCreate,
  ProductCreate,
  VendorCreate,
  VendorProductCreate,
  GeneratePlanInput,
  FamilyCreate,
  ServiceTypeCreate,
  VendorServiceTypeCreate,
} from "@/lib/contracts/source"

// ---------------------------------------------------------------------------
// Domain DTOs. UI components depend on these, never on raw table shapes.
// ---------------------------------------------------------------------------

export type Product = {
  id: string
  productName: string
  familyCode: string
  process: string
  grossDiePerWafer: number | null
  cycleTime: number | null
  bufferQty: number | null
  itemDescription: string | null
  transitTime: number | null
  moq: number | null
  stdYield: number | null
  isInventory: boolean | null
}

export type Vendor = {
  id: string
  name: string
  address: string | null
  contact: string | null
  phone: string | null
  email: string | null
}

export type Demand = {
  id: string
  productId: string
  productName: string
  quantityRequested: number
  requestedDockDate: string
  requestDate: string | null
  createdAt: string
}

export type Lot = {
  id: string
  lotNumber: string
  fabLotNumber: string | null
  productId: string
  productName: string
  process: string
  vendorId: string | null
  vendorName: string | null
  currentQuantity: number | null
  startQuantity: number | null
  startDate: string | null
  commitDate: string | null
  currentStage: string | null
  isHold: boolean
}

export type VendorProduct = {
  id: string
  vendorId: string
  vendorName: string
  productId: string
  productName: string
  process: string
  capacity: number
  allocation: number
  priority: number
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

const PRODUCT_SELECT = `
  select id, product_name as "productName", family_code as "familyCode", process,
         gross_die_per_wafer as "grossDiePerWafer", cycle_time as "cycleTime",
         buffer_qty as "bufferQty", item_description as "itemDescription",
         transit_time as "transitTime", moq, std_yield as "stdYield",
         is_inventory as "isInventory"
  from product
`

export async function listProducts(): Promise<Product[]> {
  return query<Product>(`${PRODUCT_SELECT} order by product_name`)
}

/** FG roots the plan can be run against — used by the plan-generation selector. */
export async function listFinishedGoods(): Promise<Product[]> {
  return query<Product>(
    `select p.id, p.product_name as "productName", p.family_code as "familyCode", p.process,
            p.gross_die_per_wafer as "grossDiePerWafer", p.cycle_time as "cycleTime",
            p.buffer_qty as "bufferQty", p.item_description as "itemDescription",
            p.transit_time as "transitTime", p.moq, p.std_yield as "stdYield",
            p.is_inventory as "isInventory"
     from fg_products() f
     join product p on p.id = f.product_id
     where p.process = 'FG'
     order by p.product_name`,
  )
}

export async function getProduct(id: string): Promise<Product | null> {
  return queryOne<Product>(`${PRODUCT_SELECT} where id = $1`, [id])
}

export async function createProduct(input: ProductCreate): Promise<Product> {
  const row = await queryOne<{ id: string }>(
    `insert into product (product_name, family_code, gross_die_per_wafer, cycle_time, buffer_qty,
       process, item_description, transit_time, moq, std_yield, is_inventory)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     returning id`,
    [
      input.product_name,
      input.family_code,
      input.gross_die_per_wafer ?? null,
      input.cycle_time ?? null,
      input.buffer_qty ?? null,
      input.process,
      input.item_description ?? null,
      input.transit_time ?? null,
      input.moq ?? null,
      input.std_yield ?? null,
      input.is_inventory ?? null,
    ],
  )
  if (!row) throw new Error("insert returned no row")
  return getProduct(row.id) as Promise<Product>
}

export async function updateProduct(id: string, input: Partial<ProductCreate>): Promise<Product | null> {
  const fields: string[] = []
  const values: unknown[] = []
  let i = 1
  const map: Record<string, unknown> = {
    product_name: input.product_name,
    family_code: input.family_code,
    gross_die_per_wafer: input.gross_die_per_wafer,
    cycle_time: input.cycle_time,
    buffer_qty: input.buffer_qty,
    process: input.process,
    item_description: input.item_description,
    transit_time: input.transit_time,
    moq: input.moq,
    std_yield: input.std_yield,
    is_inventory: input.is_inventory,
  }
  for (const [col, val] of Object.entries(map)) {
    if (val !== undefined) { fields.push(`${col} = $${i++}`); values.push(val) }
  }
  if (fields.length === 0) return getProduct(id)
  values.push(id)
  await query(`update product set ${fields.join(", ")} where id = $${i}`, values)
  return getProduct(id)
}

export async function deleteProduct(id: string): Promise<boolean> {
  const rows = await query(`delete from product where id = $1 returning id`, [id])
  return rows.length > 0
}

/**
 * Creates a product family: FAB (root) + the caller's chosen middle stages,
 * in order, + FG (carrying the family name), plus the flow edges chaining
 * them — replacing hand-typed records with one action (the hand-entry path
 * is what produced the PHY-FT naming drift migration 001 had to correct).
 * FAB and FG are fixed here, not client-supplied: the planner core
 * (generate_build_plan_core) requires the flow to start at FAB and end at
 * FG. Any number and choice of middle stages is otherwise supported — the
 * planner walks product_flow generically by stage count, it was never
 * actually hardcoded to five stages, only this function was.
 */
export async function createFamily(input: FamilyCreate): Promise<Product[]> {
  return withTransaction(async (client) => {
    const code = input.family_code.toUpperCase()
    const stages: { suffix: string; process: string; name: string; isInventory: boolean }[] = [
      { suffix: "FAB", process: "FAB", name: `${code}-FAB`, isInventory: false },
      ...input.stages.map((s) => ({
        suffix: s.suffix.toUpperCase(),
        process: s.process.trim(),
        name: `${code}-${s.suffix.toUpperCase()}`,
        isInventory: s.is_inventory ?? false,
      })),
      { suffix: "FG", process: "FG", name: input.family_name, isInventory: true },
    ]

    const ids: string[] = []
    for (const stage of stages) {
      const { rows } = await client.query<{ id: string }>(
        `insert into product (product_name, process, family_code, is_inventory,
           gross_die_per_wafer, cycle_time, buffer_qty, transit_time, moq, std_yield)
         values ($1,$2,$3,$4,0,0,0,0,0,100)
         returning id`,
        [stage.name, stage.process, code, stage.isInventory],
      )
      ids.push(rows[0].id)
    }

    // ids[0]=FAB (root, no parent); each subsequent id's parent is the one before it,
    // ending at FG — a single linear chain regardless of how many middle stages there are.
    await client.query(`insert into product_flow (product_id, parent_product_id) values ($1, NULL)`, [ids[0]])
    for (let i = 1; i < ids.length; i++) {
      await client.query(`insert into product_flow (product_id, parent_product_id) values ($1, $2)`, [ids[i], ids[i - 1]])
    }

    const { rows } = await client.query<Product>(
      `select id, product_name as "productName", family_code as "familyCode", process,
              gross_die_per_wafer as "grossDiePerWafer", cycle_time as "cycleTime",
              buffer_qty as "bufferQty", item_description as "itemDescription",
              transit_time as "transitTime", moq, std_yield as "stdYield",
              is_inventory as "isInventory"
       from product where id = any($1::uuid[]) order by array_position($1::uuid[], id)`,
      [ids],
    )
    return rows
  })
}

// ---------------------------------------------------------------------------
// Vendors
// ---------------------------------------------------------------------------

const VENDOR_SELECT = `select id, name, address, contact, phone, email from vendor`

export async function listVendors(): Promise<Vendor[]> {
  return query<Vendor>(`${VENDOR_SELECT} order by name`)
}

export async function getVendor(id: string): Promise<Vendor | null> {
  return queryOne<Vendor>(`${VENDOR_SELECT} where id = $1`, [id])
}

export async function createVendor(input: VendorCreate): Promise<Vendor> {
  const row = await queryOne<{ id: string }>(
    `insert into vendor (name, address, contact, phone, email)
     values ($1,$2,$3,$4,$5)
     returning id`,
    [input.name, input.address ?? null, input.contact ?? null, input.phone ?? null, input.email ?? null],
  )
  if (!row) throw new Error("insert returned no row")
  return getVendor(row.id) as Promise<Vendor>
}

export async function updateVendor(id: string, input: Partial<VendorCreate>): Promise<Vendor | null> {
  const fields: string[] = []
  const values: unknown[] = []
  let i = 1
  const map: Record<string, unknown> = {
    name: input.name,
    address: input.address,
    contact: input.contact,
    phone: input.phone,
    email: input.email,
  }
  for (const [col, val] of Object.entries(map)) {
    if (val !== undefined) { fields.push(`${col} = $${i++}`); values.push(val) }
  }
  if (fields.length === 0) return getVendor(id)
  values.push(id)
  await query(`update vendor set ${fields.join(", ")} where id = $${i}`, values)
  return getVendor(id)
}

export async function deleteVendor(id: string): Promise<boolean> {
  const rows = await query(`delete from vendor where id = $1 returning id`, [id])
  return rows.length > 0
}

// ---------------------------------------------------------------------------
// Vendor products (capacity)
// ---------------------------------------------------------------------------

const VENDOR_PRODUCT_SELECT = `
  select vp.id, vp.vendor_id as "vendorId", v.name as "vendorName",
         vp.product_id as "productId", p.product_name as "productName", p.process,
         vp.capacity, vp.allocation, vp.priority
  from vendor_product vp
  join vendor v on v.id = vp.vendor_id
  join product p on p.id = vp.product_id
`

export async function listVendorProducts(): Promise<VendorProduct[]> {
  return query<VendorProduct>(`${VENDOR_PRODUCT_SELECT} order by p.process, vp.priority`)
}

export async function getVendorProduct(id: string): Promise<VendorProduct | null> {
  return queryOne<VendorProduct>(`${VENDOR_PRODUCT_SELECT} where vp.id = $1`, [id])
}

export async function createVendorProduct(input: VendorProductCreate): Promise<VendorProduct> {
  // Each vendor_product row's capacity and allocation are scoped to that one
  // product. Confirmed 2026-08-16: one product's capacity never constrains
  // another product's, even at the same vendor and process — no cross-product
  // sum is checked here.
  const row = await queryOne<{ id: string }>(
    `insert into vendor_product (vendor_id, product_id, capacity, allocation, priority)
     values ($1,$2,$3,$4,$5)
     returning id`,
    [input.vendor_id, input.product_id, input.capacity, input.allocation, input.priority],
  )
  if (!row) throw new Error("insert returned no row")
  return getVendorProduct(row.id) as Promise<VendorProduct>
}

export async function updateVendorProduct(
  id: string,
  input: Partial<VendorProductCreate>,
): Promise<VendorProduct | null> {
  const fields: string[] = []
  const values: unknown[] = []
  let i = 1
  const map: Record<string, unknown> = {
    vendor_id: input.vendor_id,
    product_id: input.product_id,
    capacity: input.capacity,
    allocation: input.allocation,
    priority: input.priority,
  }
  for (const [col, val] of Object.entries(map)) {
    if (val !== undefined) { fields.push(`${col} = $${i++}`); values.push(val) }
  }
  if (fields.length === 0) return getVendorProduct(id)
  values.push(id)
  await query(`update vendor_product set ${fields.join(", ")} where id = $${i}`, values)
  return getVendorProduct(id)
}

export async function deleteVendorProduct(id: string): Promise<boolean> {
  const rows = await query(`delete from vendor_product where id = $1 returning id`, [id])
  return rows.length > 0
}

// ---------------------------------------------------------------------------
// Service types & vendor-service assignments
// ---------------------------------------------------------------------------

export type ServiceType = { id: string; code: string; name: string }

export async function listServiceTypes(): Promise<ServiceType[]> {
  return query<ServiceType>(`select id, code, name from service_type order by name`)
}

export async function createServiceType(input: ServiceTypeCreate): Promise<ServiceType> {
  const row = await queryOne<ServiceType>(
    `insert into service_type (code, name) values ($1,$2) returning id, code, name`,
    [input.code, input.name],
  )
  if (!row) throw new Error("insert returned no row")
  return row
}

// vendor_service_type.service_type_id has ON DELETE CASCADE, so deleting a
// service type also removes its vendor assignments — no separate FK guard
// needed here.
export async function deleteServiceType(id: string): Promise<boolean> {
  const rows = await query(`delete from service_type where id = $1 returning id`, [id])
  return rows.length > 0
}

// vendor_service_type is a pure join table (composite key vendor_id +
// service_type_id, no surrogate id).
export type VendorServiceType = { vendorId: string; vendorName: string; serviceTypeId: string; serviceCode: string; serviceName: string }

const VENDOR_SERVICE_TYPE_SELECT = `
  select vst.vendor_id as "vendorId", v.name as "vendorName",
         vst.service_type_id as "serviceTypeId", st.code as "serviceCode", st.name as "serviceName"
  from vendor_service_type vst
  join vendor v on v.id = vst.vendor_id
  join service_type st on st.id = vst.service_type_id
`

export async function listVendorServiceTypes(): Promise<VendorServiceType[]> {
  return query<VendorServiceType>(`${VENDOR_SERVICE_TYPE_SELECT} order by v.name, st.name`)
}

export async function createVendorServiceType(input: VendorServiceTypeCreate): Promise<VendorServiceType> {
  await query(`insert into vendor_service_type (vendor_id, service_type_id) values ($1,$2)`, [
    input.vendor_id,
    input.service_type_id,
  ])
  const withNames = await queryOne<VendorServiceType>(
    `${VENDOR_SERVICE_TYPE_SELECT} where vst.vendor_id = $1 and vst.service_type_id = $2`,
    [input.vendor_id, input.service_type_id],
  )
  if (!withNames) throw new Error("insert returned no row")
  return withNames
}

export async function deleteVendorServiceType(vendorId: string, serviceTypeId: string): Promise<boolean> {
  const rows = await query(
    `delete from vendor_service_type where vendor_id = $1 and service_type_id = $2 returning vendor_id`,
    [vendorId, serviceTypeId],
  )
  return rows.length > 0
}

// ---------------------------------------------------------------------------
// Demand
// ---------------------------------------------------------------------------

const DEMAND_SELECT = `
  select d.id, d.product_id as "productId", p.product_name as "productName",
         d.quantity_requested as "quantityRequested",
         to_char(d.requested_dock_date, 'YYYY-MM-DD') as "requestedDockDate",
         to_char(d.request_date, 'YYYY-MM-DD') as "requestDate",
         d.created_at as "createdAt"
  from demand d join product p on p.id = d.product_id
`

export async function listDemand(): Promise<Demand[]> {
  return query<Demand>(`${DEMAND_SELECT} order by d.requested_dock_date, d.created_at`)
}

export async function createDemand(input: DemandCreate): Promise<Demand> {
  const row = await queryOne<{ id: string }>(
    `insert into demand (product_id, quantity_requested, requested_dock_date, request_date)
     values ($1,$2,$3,$4) returning id`,
    [input.product_id, input.quantity_requested, input.requested_dock_date, input.request_date ?? input.requested_dock_date],
  )
  if (!row) throw new Error("insert returned no row")
  return getDemand(row.id) as Promise<Demand>
}

export async function getDemand(id: string): Promise<Demand | null> {
  return queryOne<Demand>(`${DEMAND_SELECT} where d.id = $1`, [id])
}

export async function updateDemand(id: string, input: Partial<DemandCreate>): Promise<Demand | null> {
  const fields: string[] = []
  const values: unknown[] = []
  let i = 1
  if (input.product_id !== undefined) { fields.push(`product_id = $${i++}`); values.push(input.product_id) }
  if (input.quantity_requested !== undefined) { fields.push(`quantity_requested = $${i++}`); values.push(input.quantity_requested) }
  if (input.requested_dock_date !== undefined) { fields.push(`requested_dock_date = $${i++}`); values.push(input.requested_dock_date) }
  if (input.request_date !== undefined) { fields.push(`request_date = $${i++}`); values.push(input.request_date) }
  if (fields.length === 0) return getDemand(id)
  values.push(id)
  await query(`update demand set ${fields.join(", ")} where id = $${i}`, values)
  return getDemand(id)
}

export async function deleteDemand(id: string): Promise<boolean> {
  const rows = await query(`delete from demand where id = $1 returning id`, [id])
  return rows.length > 0
}

// ---------------------------------------------------------------------------
// Lots
// ---------------------------------------------------------------------------

const LOT_SELECT = `
  select l.id, l.lot_number as "lotNumber", l.fab_lot_number as "fabLotNumber",
         l.product_id as "productId", p.product_name as "productName", p.process,
         l.vendor_id as "vendorId", v.name as "vendorName",
         l.current_quantity as "currentQuantity", l.start_quantity as "startQuantity",
         to_char(l.start_date, 'YYYY-MM-DD') as "startDate",
         to_char(l.commit_date, 'YYYY-MM-DD') as "commitDate",
         l.current_stage as "currentStage",
         coalesce(l.is_hold, false) as "isHold"
  from lot_table l
  join product p on p.id = l.product_id
  left join vendor v on v.id = l.vendor_id
`

export async function listLots(): Promise<Lot[]> {
  return query<Lot>(`${LOT_SELECT} order by l.lot_number`)
}

export async function getLot(id: string): Promise<Lot | null> {
  return queryOne<Lot>(`${LOT_SELECT} where l.id = $1`, [id])
}

export async function createLot(input: LotCreate): Promise<Lot> {
  const row = await queryOne<{ id: string }>(
    `insert into lot_table
       (lot_number, fab_lot_number, product_id, vendor_id, current_quantity,
        start_quantity, start_date, commit_date, current_stage, is_hold)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
    [
      input.lot_number,
      input.fab_lot_number ?? null,
      input.product_id,
      input.vendor_id ?? null,
      input.current_quantity ?? null,
      input.start_quantity ?? null,
      input.start_date ?? null,
      input.commit_date ?? null,
      input.current_stage ?? null,
      input.is_hold ?? false,
    ],
  )
  if (!row) throw new Error("insert returned no row")
  return getLot(row.id) as Promise<Lot>
}

/**
 * Update an existing lot. This is the same-row stage-movement path: FT -> FG
 * (or any process/product change) updates this row's product_id and other
 * fields rather than inserting a second active row for the same lot_number.
 */
export async function updateLot(id: string, input: Partial<LotCreate>): Promise<Lot | null> {
  const fields: string[] = []
  const values: unknown[] = []
  let i = 1
  const map: Record<string, unknown> = {
    lot_number: input.lot_number,
    fab_lot_number: input.fab_lot_number,
    product_id: input.product_id,
    vendor_id: input.vendor_id,
    current_quantity: input.current_quantity,
    start_quantity: input.start_quantity,
    start_date: input.start_date,
    commit_date: input.commit_date,
    current_stage: input.current_stage,
    is_hold: input.is_hold,
  }
  for (const [col, val] of Object.entries(map)) {
    if (val !== undefined) { fields.push(`${col} = $${i++}`); values.push(val) }
  }
  if (fields.length === 0) return getLot(id)
  values.push(id)
  await query(`update lot_table set ${fields.join(", ")} where id = $${i}`, values)
  return getLot(id)
}

export async function deleteLot(id: string): Promise<boolean> {
  const rows = await query(`delete from lot_table where id = $1 returning id`, [id])
  return rows.length > 0
}

// ---------------------------------------------------------------------------
// Plan generation & runs
//
// Calls the public execute_mes_plan wrapper (migration 004). It owns the
// full lifecycle: creates the RUNNING header, calls the private
// generate_build_plan_core, persists validate_run results, and sets the
// final COMPLETE/NEEDS_REVIEW/FAILED status. finishedGoodProductIds is an
// array — null selects every family, matching the planner core's existing
// p_families uuid[] support.
// ---------------------------------------------------------------------------

export type PlanRunSummary = {
  runId: number
  label: string
  planDate: string
  status: string
  demandQty: number | null
  onTimePct: number | null
  lateQty: number | null
  unmetQty: number | null
  fabStartsWafers: number | null
  peakUtilisationPct: number | null
  highFlags: number | null
  startedAt: string
  finishedAt: string | null
  releasedAt: string | null
}

export async function generatePlan(input: GeneratePlanInput): Promise<{ runId: number }> {
  const families = input.finishedGoodProductIds && input.finishedGoodProductIds.length > 0
    ? input.finishedGoodProductIds
    : null

  const result = await queryOne<{ p_run_id: number }>(
    `call execute_mes_plan(NULL, $1, $2, $3::uuid[], $4, $5, $6, $7, $8)`,
    [
      input.scenario,
      input.planDate,
      families,
      input.horizonWeeks,
      input.bufferMode,
      input.allocationMode,
      input.capacityScale,
      input.demandScale,
    ],
  )
  const runId = result?.p_run_id
  if (runId == null) throw new Error("execute_mes_plan did not return a run_id")
  return { runId }
}

const PLAN_RUN_SELECT = `
  select run_id as "runId", label, to_char(plan_date,'YYYY-MM-DD') as "planDate", status,
         demand_qty as "demandQty", on_time_pct as "onTimePct", late_qty as "lateQty",
         unmet_qty as "unmetQty", fab_starts_wafers as "fabStartsWafers",
         peak_utilisation_pct as "peakUtilisationPct", high_flags as "highFlags",
         started_at as "startedAt", finished_at as "finishedAt", released_at as "releasedAt"
  from v_summary
`

export async function listPlanRuns(): Promise<PlanRunSummary[]> {
  return query<PlanRunSummary>(`${PLAN_RUN_SELECT} order by run_id desc`)
}

export async function getPlanRun(runId: number): Promise<PlanRunSummary | null> {
  return queryOne<PlanRunSummary>(`${PLAN_RUN_SELECT} where run_id = $1`, [runId])
}

/**
 * Releases one run, clearing any previous release in the same statement (the
 * partial unique index on plan_run enforces at most one released row, but
 * the UPDATE itself must still clear the old one first or the index trips).
 * Rejected for RUNNING/FAILED runs.
 */
export async function releasePlanRun(runId: number): Promise<PlanRunSummary | null> {
  return withTransaction(async (client) => {
    const { rows: statusRows } = await client.query<{ status: string }>(
      `select status from plan_run where run_id = $1`,
      [runId],
    )
    const status = statusRows[0]?.status
    if (!status) return null
    if (status === "RUNNING" || status === "FAILED") {
      throw Object.assign(new Error(`Cannot release a ${status} run.`), { code: "RELEASE_REJECTED" })
    }
    await client.query(`update plan_run set released_at = null where released_at is not null`)
    await client.query(`update plan_run set released_at = now() where run_id = $1`, [runId])
    const { rows } = await client.query<PlanRunSummary>(`${PLAN_RUN_SELECT} where run_id = $1`, [runId])
    return rows[0] ?? null
  })
}

export async function getReleasedRunId(): Promise<number | null> {
  const row = await queryOne<{ runId: number }>(
    `select run_id as "runId" from plan_run where released_at is not null limit 1`,
  )
  return row?.runId ?? null
}

export type PlanMessage = { severity: string; area: string; issue: string; detail: string }

export async function getPlanMessages(runId: number): Promise<PlanMessage[]> {
  return query<PlanMessage>(
    `select severity, area, issue, detail from plan_message where run_id = $1
     order by case severity when 'HIGH' then 1 when 'MEDIUM' then 2 else 3 end`,
    [runId],
  )
}

export async function getLatestCompletedRunId(): Promise<number | null> {
  const row = await queryOne<{ runId: number }>(
    `select run_id as "runId" from plan_run
     where status in ('COMPLETE','NEEDS_REVIEW') order by run_id desc limit 1`,
  )
  return row?.runId ?? null
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

const weekBounds = `week_start >= (select plan_date from plan_run where run_id = $1)
  and week_start < (select plan_date from plan_run where run_id = $1) + ($2::int * 7)`

export type WorkOrderRow = {
  runId: number; family: string; process: string; workWeek: string | null; weekStart: string
  vendorName: string | null; priority: number | null; releaseQuantity: number
  uom: string; weeklyCapacity: number | null; unallocatedQuantity: number | null
}

export async function getWorkOrders(runId: number, horizonWeeks: number): Promise<WorkOrderRow[]> {
  return query<WorkOrderRow>(
    `select ca.run_id as "runId", sm.family_name as family, ca.process,
            ca.work_week as "workWeek", to_char(ca.week_start,'YYYY-MM-DD') as "weekStart",
            ca.vendor_name as "vendorName", ca.priority,
            ca.allocated_qty as "releaseQuantity", ca.uom,
            ca.weekly_capacity as "weeklyCapacity", ca.unallocated_qty as "unallocatedQuantity"
     from plan_capacity_allocation ca
     join plan_stage_model sm on sm.run_id = ca.run_id and sm.product_id = ca.product_id
     where ca.run_id = $1 and ${weekBounds}
     order by ca.week_start, sm.seq, ca.priority nulls last, ca.vendor_name`,
    [runId, horizonWeeks],
  )
}

export type BuildPlanRow = {
  runId: number; family: string; product: string; process: string; workWeek: string | null
  weekStart: string; startQuantity: number | null; expectedOutput: number | null
  requiredQuantity: number | null; availableDate: string | null; availableWeek: string | null
}

export async function getBuildPlan(runId: number, horizonWeeks: number): Promise<BuildPlanRow[]> {
  return query<BuildPlanRow>(
    `select run_id as "runId", family_name as family, product_name as product, process,
            work_week as "workWeek", to_char(week_start,'YYYY-MM-DD') as "weekStart",
            start_qty as "startQuantity", out_qty as "expectedOutput", req_qty as "requiredQuantity",
            to_char(available_date,'YYYY-MM-DD') as "availableDate", available_week as "availableWeek"
     from v_build_plan
     where run_id = $1 and ${weekBounds}
     order by week_start, seq`,
    [runId, horizonWeeks],
  )
}

export type SupplyProjectionRow = {
  runId: number; supplyType: string; reference: string; product: string
  quantity: number; availableDate: string | null; availableWeek: string | null
}

export async function getSupplyProjection(runId: number, horizonWeeks: number): Promise<SupplyProjectionRow[]> {
  return query<SupplyProjectionRow>(
    `select run_id as "runId", 'WIP' as "supplyType", lot_number as reference, current_stage as product,
            fg_equiv_qty as quantity, to_char(fg_available_date,'YYYY-MM-DD') as "availableDate",
            fg_available_week as "availableWeek"
     from plan_wip_flush
     where run_id = $1 and included = true
       and fg_available_date >= (select plan_date from plan_run where run_id = $1)
       and fg_available_date < (select plan_date from plan_run where run_id = $1) + ($2::int * 7)
     union all
     select run_id, 'NEW_BUILD' as "supplyType",
            'BUILD-' || run_id || '-' || to_char(week_start,'YYYY-MM-DD') as reference,
            product_name as product, out_qty as quantity,
            to_char(available_date,'YYYY-MM-DD') as "availableDate", available_week as "availableWeek"
     from plan_build
     where run_id = $1 and process = 'FG' and ${weekBounds}
     order by 5`,
    [runId, horizonWeeks],
  )
}

export type CapacityUtilizationRow = {
  runId: number; process: string; vendorName: string | null; priority: number | null
  workWeek: string | null; weekStart: string; uom: string
  allocatedQuantity: number; weeklyCapacity: number | null
  utilizationPercent: number | null; idleCapacity: number | null; unallocatedQuantity: number | null
}

export async function getCapacityUtilization(runId: number, horizonWeeks: number): Promise<CapacityUtilizationRow[]> {
  return query<CapacityUtilizationRow>(
    `select run_id as "runId", process, vendor_name as "vendorName", priority,
            work_week as "workWeek", to_char(week_start,'YYYY-MM-DD') as "weekStart", uom,
            allocated_qty as "allocatedQuantity", weekly_capacity as "weeklyCapacity",
            utilisation_pct as "utilizationPercent", idle_capacity as "idleCapacity",
            unallocated_qty as "unallocatedQuantity"
     from v_capacity_allocation
     where run_id = $1 and ${weekBounds}
     order by week_start, process, priority nulls last, vendor_name`,
    [runId, horizonWeeks],
  )
}
