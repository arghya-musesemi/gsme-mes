import { afterEach, describe, expect, it } from "vitest"
import {
  createDemand,
  deleteDemand,
  getDemand,
  updateDemand,
  createLot,
  deleteLot,
  getLot,
  updateLot,
  listProducts,
  createServiceType,
  deleteServiceType,
  listServiceTypes,
  createVendorServiceType,
  deleteVendorServiceType,
  listVendorServiceTypes,
  createVendor,
  deleteVendor,
} from "@/lib/server/dal"

const PHOENIX_FG_ID = "55555555-5555-5555-5555-555555555555"
const PHOENIX_FT_ID = "44444444-4444-4444-4444-444444444444"

describe("demand CRUD", () => {
  let createdId: string | null = null

  afterEach(async () => {
    if (createdId) {
      await deleteDemand(createdId).catch(() => {})
      createdId = null
    }
  })

  it("creates a demand line with requested_dock_date required", async () => {
    const demand = await createDemand({
      product_id: PHOENIX_FG_ID,
      quantity_requested: 500,
      requested_dock_date: "2026-12-15",
    })
    createdId = demand.id
    expect(demand.requestedDockDate).toBe("2026-12-15")
    expect(demand.productName).toBe("Phoenix")
  })

  it("round-trips through get and update", async () => {
    const demand = await createDemand({
      product_id: PHOENIX_FG_ID,
      quantity_requested: 100,
      requested_dock_date: "2026-11-01",
    })
    createdId = demand.id

    const fetched = await getDemand(demand.id)
    expect(fetched?.quantityRequested).toBe(100)

    const updated = await updateDemand(demand.id, { quantity_requested: 200 })
    expect(updated?.quantityRequested).toBe(200)
    expect(updated?.requestedDockDate).toBe("2026-11-01") // unchanged
  })

  it("returns null for a nonexistent id", async () => {
    const result = await getDemand("00000000-0000-0000-0000-000000000000")
    expect(result).toBeNull()
  })
})

describe("lot CRUD — same-row stage movement", () => {
  let createdId: string | null = null

  afterEach(async () => {
    if (createdId) {
      await deleteLot(createdId).catch(() => {})
      createdId = null
    }
  })

  it("updates the same row's product/stage rather than creating a second row", async () => {
    const lot = await createLot({
      lot_number: "INTEGRATION-TEST-001",
      product_id: PHOENIX_FT_ID,
      current_quantity: 1000,
      start_quantity: 1000,
      current_stage: "WIP",
    })
    createdId = lot.id

    const moved = await updateLot(lot.id, {
      product_id: PHOENIX_FG_ID,
      current_stage: "INV",
    })

    expect(moved?.id).toBe(lot.id) // same row, same UUID
    expect(moved?.productName).toBe("Phoenix")
    expect(moved?.currentStage).toBe("INV")
  })

  it("held lots stay visible with is_hold true", async () => {
    const lot = await createLot({
      lot_number: "INTEGRATION-TEST-002",
      product_id: PHOENIX_FT_ID,
      current_quantity: 500,
      start_quantity: 500,
      is_hold: true,
    })
    createdId = lot.id

    const fetched = await getLot(lot.id)
    expect(fetched?.isHold).toBe(true)
  })
})

describe("listProducts", () => {
  it("every product carries a non-empty family_code", async () => {
    const products = await listProducts()
    expect(products.length).toBeGreaterThan(0)
    for (const p of products) {
      expect(p.familyCode).toBeTruthy()
    }
  })
})

describe("service type CRUD", () => {
  it("creates, lists, and deletes a service type", async () => {
    const code = `E2E-${Date.now()}`
    const created = await createServiceType({ code, name: "E2E Test Service" })

    const listed = await listServiceTypes()
    expect(listed.some((s) => s.id === created.id)).toBe(true)

    const deleted = await deleteServiceType(created.id)
    expect(deleted).toBe(true)

    const listedAfter = await listServiceTypes()
    expect(listedAfter.some((s) => s.id === created.id)).toBe(false)
  })

  it("deleting a service type cascades its vendor assignments (ON DELETE CASCADE)", async () => {
    const vendor = await createVendor({ name: "E2E Service Vendor" })
    const serviceType = await createServiceType({ code: `E2E-${Date.now()}`, name: "E2E Cascade Service" })
    await createVendorServiceType({ vendor_id: vendor.id, service_type_id: serviceType.id })

    expect(
      (await listVendorServiceTypes()).some(
        (a) => a.vendorId === vendor.id && a.serviceTypeId === serviceType.id,
      ),
    ).toBe(true)

    await deleteServiceType(serviceType.id)

    expect(
      (await listVendorServiceTypes()).some(
        (a) => a.vendorId === vendor.id && a.serviceTypeId === serviceType.id,
      ),
    ).toBe(false)

    await deleteVendor(vendor.id)
  })

  it("deletes a vendor-service assignment by its composite key", async () => {
    const vendor = await createVendor({ name: "E2E Assignment Vendor" })
    const serviceType = await createServiceType({ code: `E2E-${Date.now()}`, name: "E2E Assignment Service" })
    await createVendorServiceType({ vendor_id: vendor.id, service_type_id: serviceType.id })

    const deleted = await deleteVendorServiceType(vendor.id, serviceType.id)
    expect(deleted).toBe(true)

    expect(
      (await listVendorServiceTypes()).some(
        (a) => a.vendorId === vendor.id && a.serviceTypeId === serviceType.id,
      ),
    ).toBe(false)

    await deleteServiceType(serviceType.id)
    await deleteVendor(vendor.id)
  })
})
