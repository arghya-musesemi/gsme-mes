import { test, expect } from "@playwright/test"

// Blueprint M5 browser gate: "Browser tests cover ... Generate Plan, selecting
// a historical run ...". Every submission creates a new immutable run
// (app/(mes)/plans/page.tsx), so this test only asserts the new run appears
// and is navigable — it never asserts specific metric values, which belong
// to the golden-run business review, not an automated smoke test.
test("generate a plan and see it appear as a new immutable run", async ({ page }) => {
  await page.goto("/plans")
  const runRowsBefore = await page.locator("tbody tr[class*='border-b']").count()

  await page.getByLabel("Plan date").fill("2026-08-15")
  await page.getByRole("button", { name: "Generate plan" }).click()

  await expect(page).toHaveURL(/\/plans\/\d+$/, { timeout: 20_000 })
  await expect(page.getByRole("heading", { name: /^Run #\d+/ })).toBeVisible()
  await expect(page.getByText(/RUNNING|COMPLETE|NEEDS_REVIEW|FAILED/)).toBeVisible()

  await page.getByRole("link", { name: "← Plan Runs" }).click()
  await expect(page).toHaveURL(/\/plans$/)
  const runRowsAfter = await page.locator("tbody tr[class*='border-b']").count()
  expect(runRowsAfter).toBeGreaterThan(runRowsBefore)
})

test("select a historical run from a report page", async ({ page }) => {
  await page.goto("/reports/work-orders")

  const runSelect = page.locator("label", { hasText: "Run" }).locator("select")
  const options = await runSelect.locator("option").allTextContents()
  test.skip(options.length < 2, "Need at least two plan runs to test historical selection.")

  const firstValue = await runSelect.inputValue()
  await runSelect.selectOption({ index: 1 })
  await expect(runSelect).not.toHaveValue(firstValue)
})
