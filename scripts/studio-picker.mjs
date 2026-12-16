/** Exercise the actual app picker, including its portal, instead of assigning field values. */
export async function chooseOption(field, choice) {
  await field.click();
  const id = await field.and(field.page().locator("[data-studio-select]")).getAttribute("aria-controls");
  if (!id) throw new Error("Option menu did not open for " + field);
  const list = field
    .page()
    .locator('[role="listbox"][id=' + JSON.stringify(id) + "]");
  const option =
    typeof choice !== "object"
      ? list.locator(
          '[role="option"][data-value=' + JSON.stringify(String(choice)) + "]",
        )
      : choice.label !== undefined
        ? list.getByRole("option", { name: choice.label, exact: true })
        : list.getByRole("option").nth(choice.index);
  await option.click();
  await list.waitFor({ state: "hidden" });
}
