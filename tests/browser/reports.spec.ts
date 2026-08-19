import { test, expect } from "@playwright/test"

// Blueprint M5 browser gate: "Browser tests cover ... all four report pages,
// and CSV download."
const reports = [
  { path: "/reports/work-orders", heading: "Work Orders" },
  { path: "/reports/build-plan", heading: "Build Plan" },
  { path: "/reports/supply-projection", heading: "Supply Projection" },
  { path: "/reports/capacity-utilization", heading: "Capacity Utilization" },
]

for (const report of reports) {
  test(`${report.heading} report renders with a table and horizon controls`, async ({ page }) => {
    await page.goto(report.path)
    await expect(page.getByRole("heading", { name: report.heading, level: 1 })).toBeVisible()
    await expect(page.getByRole("table")).toBeVisible()
    for (const weeks of ["13w", "26w", "52w"]) {
      await expect(page.getByRole("button", { name: weeks })).toBeVisible()
    }
  })
}

test("downloads a CSV with matching headers for the selected report", async ({ page }) => {
  await page.goto("/reports/capacity-utilization")
  await page.getByRole("button", { name: "13w" }).click()
  await expect(page.getByText(/rows$/)).toBeVisible()

  const downloadLink = page.getByRole("link", { name: "Download CSV" })
  await expect(downloadLink).toBeVisible()
  const href = await downloadLink.getAttribute("href")
  expect(href).toContain("format=csv")
  expect(href).toContain("horizonWeeks=13")

  const response = await page.request.get(href!)
  expect(response.status()).toBe(200)
  expect(response.headers()["content-type"]).toContain("text/csv")
  const body = await response.text()
  expect(body.split("\n")[0].trimEnd()).toBe(
    "Run ID,Process,Vendor,Priority,Week Start,UOM,Allocated Quantity,Weekly Capacity,Utilization Percent,Idle Capacity,Unallocated Quantity",
  )
})
