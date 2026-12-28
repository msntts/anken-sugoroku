import { expect, test } from "@playwright/test";
import { SERVER } from "../playwright.config.ts";
import { drag, piece, square } from "./helpers.ts";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64",
);

test("T57 絵を登録して置いた駒と、その移動が、ほかの人の画面にも出る", async ({ page, browser }) => {
  const other = await (await browser.newContext()).newPage();
  await other.goto(SERVER);
  await page.goto(SERVER);
  await page.getByRole("button", { name: "最初の駒を置く" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("案件名").fill("みんなで見る案件");
  for (const [label, name] of [["案件の絵", "製品.png"], ["技術の絵", "技術.png"]] as const) {
    const group = dialog.getByRole("group", { name: label });
    await group.locator("input[type=file]").setInputFiles({ name, mimeType: "image/png", buffer: PNG });
    await expect(group.getByRole("radio")).toBeChecked(); // 登録した絵がそのまま選ばれる
  }
  await dialog.getByRole("button", { name: "駒を置く" }).click();
  await expect(piece(other, "みんなで見る案件")).toBeVisible();
  await drag(page, piece(page, "みんなで見る案件"), square(page, "GOAL"));
  await expect(square(other, "GOAL").getByRole("button", { name: "みんなで見る案件" })).toBeVisible();
});
