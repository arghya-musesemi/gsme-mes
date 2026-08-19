import { test, expect } from "@playwright/test"

// Blueprint M5 browser gate: "Browser tests cover Demand CRUD..."
// Row identity is anchored on the dock date, not quantity — quantities render
// through toLocaleString() (e.g. "4242" -> "4,242"), the dock date does not.
test("create, edit, and delete a demand line", async ({ page }) => {
  await page.goto("/demand")

  const dockDate = "2027-06-15"

  const createForm = page.locator("#demand-create-form")
  await createForm.locator("select[name=product_id]").selectOption({ label: "Phoenix (FG)" })
  await createForm.locator("input[name=quantity_requested]").fill("4242")
  await createForm.locator("input[name=requested_dock_date]").fill(dockDate)
  await createForm.getByRole("button", { name: "Add demand" }).click()

  const row = page.locator("tbody tr", { hasText: dockDate })
  await expect(row).toBeVisible()
  await expect(row).toContainText("4,242")

  await row.getByRole("link", { name: "Edit" }).click()
  await expect(page).toHaveURL(/\/demand\/.+\/edit$/)

  const editForm = page.locator("form[id^='demand-edit-form-']")
  await editForm.locator("input[name=quantity_requested]").fill("5151")
  await editForm.getByRole("button", { name: "Save changes" }).click()

  await expect(page).toHaveURL(/\/demand$/)
  const editedRow = page.locator("tbody tr", { hasText: dockDate })
  await expect(editedRow).toContainText("5,151")

  page.once("dialog", (dialog) => dialog.accept())
  await editedRow.getByRole("button", { name: "Delete" }).click()
  await expect(page.locator("tbody tr", { hasText: dockDate })).toHaveCount(0)
})
