import { test, expect } from "@playwright/test"

// Blueprint M5 browser gate: "Browser tests cover ... Lot Hold ...".
// Held lots stay visible but are excluded from planning (badge-driven UI, no
// separate hidden state) — see components/lot-form.tsx and app/(mes)/lots/page.tsx.
test("create a held lot, see it flagged, then clear the hold", async ({ page }) => {
  await page.goto("/lots")

  const lotNumber = `E2E-HOLD-${Date.now()}`

  const createForm = page.locator("#lot-create-form")
  await createForm.locator("input[name=lot_number]").fill(lotNumber)
  await createForm.locator("select[name=product_id]").selectOption({ label: "Phoenix (FG)" })
  await createForm.getByRole("checkbox", { name: "Hold — excluded from planning" }).click()
  await createForm.getByRole("button", { name: "Add lot" }).click()

  const row = page.locator("tbody tr", { hasText: lotNumber })
  await expect(row).toBeVisible()
  await expect(row).toContainText("Excluded from planning")

  await row.getByRole("link", { name: "Edit" }).click()
  await expect(page).toHaveURL(/\/lots\/.+\/edit$/)

  const editForm = page.locator("form[id^='lot-edit-form-']")
  await editForm.getByRole("checkbox", { name: "Hold — excluded from planning" }).click()
  await editForm.getByRole("button", { name: "Save changes" }).click()

  await expect(page).toHaveURL(/\/lots$/)
  const clearedRow = page.locator("tbody tr", { hasText: lotNumber })
  await expect(clearedRow).toContainText("Active")
  await expect(clearedRow).not.toContainText("Excluded from planning")

  page.once("dialog", (dialog) => dialog.accept())
  await clearedRow.getByRole("button", { name: "Delete" }).click()
  await expect(page.locator("tbody tr", { hasText: lotNumber })).toHaveCount(0)
})
