// Stand-in for a real products API until the backend exists.
// Demand / Supply / WIP forms use this to populate their product_id selector.
export const mockProducts: { id: string; product_name: string }[] = [
  { id: "11111111-1111-1111-1111-111111111111", product_name: "ABC-123 Die" },
  { id: "22222222-2222-2222-2222-222222222222", product_name: "XYZ-456 Wafer" },
  { id: "33333333-3333-3333-3333-333333333333", product_name: "QRS-789 Package" },
  { id: "44444444-4444-4444-4444-444444444444", product_name: "LMN-321 Module" },
]
