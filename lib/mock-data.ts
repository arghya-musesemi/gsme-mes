// Stand-in for a real products/vendors API until the backend exists.
// Demand / Supply / WIP / Lot / Vendor-Product forms use these to populate
// their product_id / vendor_id selectors.
export const mockProducts: { id: string; product_name: string }[] = [
  { id: "11111111-1111-1111-1111-111111111111", product_name: "ABC-123 Die" },
  { id: "22222222-2222-2222-2222-222222222222", product_name: "XYZ-456 Wafer" },
  { id: "33333333-3333-3333-3333-333333333333", product_name: "QRS-789 Package" },
  { id: "44444444-4444-4444-4444-444444444444", product_name: "LMN-321 Module" },
]

export const mockVendors: { id: string; name: string }[] = [
  { id: "55555555-5555-5555-5555-555555555555", name: "Acme Foundry" },
  { id: "66666666-6666-6666-6666-666666666666", name: "Globex Assembly" },
  { id: "77777777-7777-7777-7777-777777777777", name: "Initech Packaging" },
]

// Base UI's <Select> needs an explicit value/label map to render the selected
// item's label in the trigger (unlike Radix, it can't read it off the mounted
// SelectItem once the popup is closed) — pass these as the Select root's `items` prop.
export const productSelectItems = mockProducts.map((p) => ({ value: p.id, label: p.product_name }))
export const vendorSelectItems = mockVendors.map((v) => ({ value: v.id, label: v.name }))
