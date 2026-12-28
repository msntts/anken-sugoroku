import { expect, test } from "@playwright/test";
import { DEMO } from "../playwright.config.ts";
import { center, drag, panel, piece, PNG, square } from "./helpers.ts";

test.beforeEach(async ({ page }) => { await page.goto(DEMO); });

test("T50 駒をドラッグして動かすと、履歴に名前で残り、開き直しても同じマスにいる", async ({ page }) => {
  await drag(page, piece(page, "写真の自動補正"), square(page, "GOAL"));
  await expect(square(page, "GOAL").getByRole("button", { name: "写真の自動補正" })).toBeVisible();
  await page.reload();
  await square(page, "GOAL").getByRole("button", { name: "写真の自動補正" }).click();
  await expect(panel(page).getByRole("listitem").first()).toContainText(/オンスケ.*→ GOAL/);
});

test("T51 マスの外で離すと、元のマスに残る", async ({ page }) => {
  await drag(page, piece(page, "写真の自動補正"), page.getByRole("heading", { name: "案件すごろく" }));
  await expect(square(page, "オンスケ（予定よりも進んでいる場合もここ）").getByRole("button")).toHaveCount(1);
});

test("T52 駒を置き、名前を変え、確認してから削除する", async ({ page }) => {
  await page.getByRole("button", { name: "駒を置く" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("案件名").fill("試しの案件");
  const submit = dialog.getByRole("button", { name: "駒を置く" });
  await expect(submit).toBeDisabled(); // 絵を選ぶまで置けない
  await dialog.getByRole("radio", { name: "カメラ" }).check({ force: true });
  await dialog.getByRole("radio", { name: "AI" }).check({ force: true });
  await submit.click();
  await expect(square(page, "START").getByRole("button", { name: "試しの案件" })).toBeVisible();

  await panel(page).getByRole("button", { name: "名前と絵を変える" }).click();
  await dialog.getByLabel("案件名").fill("名前を変えた案件");
  await dialog.getByRole("button", { name: "変更する" }).click();
  await expect(piece(page, "名前を変えた案件")).toBeVisible();

  await panel(page).getByRole("button", { name: "削除" }).click();
  await dialog.getByRole("button", { name: "やめる" }).click();
  await expect(piece(page, "名前を変えた案件")).toBeVisible();
  await panel(page).getByRole("button", { name: "削除" }).click();
  await dialog.getByRole("button", { name: "削除する" }).click();
  await expect(piece(page, "名前を変えた案件")).toHaveCount(0);
});

test("T53 履歴にコメントを書き、履歴を1行消す", async ({ page }) => {
  await piece(page, "写真の自動補正").click();
  const rows = panel(page).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await rows.first().getByRole("button", { name: "コメントを書く" }).click();
  await rows.first().getByLabel("コメント").fill("順調");
  await rows.first().getByRole("button", { name: "保存" }).click();
  await expect(rows.first()).toContainText("順調");
  await rows.last().getByRole("button", { name: "削除" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "削除する" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("順調");
});

test("T54 年度を切り替え、選んだ駒と、選び忘れた駒をあとから引き継ぐ", async ({ page }) => {
  const year = Number(await page.getByLabel("年度").inputValue());
  await page.getByRole("button", { name: "次の年度を始める" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: "写真の自動補正" }).check();
  await dialog.getByRole("button", { name: "1個を引き継いで始める" }).click();
  await expect(page.getByLabel("年度")).toHaveValue(String(year + 1));
  await expect(page.locator("[data-piece]")).toHaveCount(1);
  await expect(square(page, "オンスケ（予定よりも進んでいる場合もここ）").getByRole("button")).toHaveCount(1);

  await page.getByLabel("年度").selectOption(String(year));
  await expect(page.locator("[data-piece]")).toHaveCount(4); // 前の年度はそのまま
  await piece(page, "故障の予測").click();
  await panel(page).getByRole("button", { name: `${year + 1}年度に引き継ぐ` }).click();
  await expect(panel(page).getByRole("button", { name: `${year + 1}年度に引き継ぐ` })).toHaveCount(0);
  await page.getByLabel("年度").selectOption(String(year + 1));
  await piece(page, "故障の予測").click();
  await expect(panel(page).getByRole("heading", { name: `${year}年度` })).toBeVisible(); // 前の年度の履歴もたどれる
});

test("T44 前の年度の盤面で絵を登録し直すと、前の年度の駒だけ絵が変わる", async ({ page }) => {
  const image = () => piece(page, "遠隔監視の試作").locator("image, img").first().evaluate((e) => e.getAttribute("href") ?? e.getAttribute("src"));
  const year = Number(await page.getByLabel("年度").inputValue());
  const latest = await image();
  await page.getByLabel("年度").selectOption(String(year - 1));
  await expect(page.getByText(`${year - 1}年度の盤面です。`)).toBeVisible();
  const before = await image();
  await piece(page, "遠隔監視の試作").click();
  await panel(page).getByRole("button", { name: "名前と絵を変える" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(`${year - 1}年度の盤面の駒の絵も入れ替わります`).first()).toBeVisible();
  await dialog.getByRole("group", { name: "製品の絵" }).locator("input[type=file]")
    .setInputFiles({ name: "センサー", mimeType: "image/png", buffer: PNG });
  await expect.poll(image).not.toBe(before);
  await dialog.getByRole("button", { name: "やめる" }).click();
  await page.getByLabel("年度").selectOption(String(year));
  await expect(page.locator("[data-piece]")).toHaveCount(4);
  expect(await image()).toBe(latest);
});

test("T59 キーボードだけで動かせる", async ({ page }) => {
  await piece(page, "写真の自動補正").focus();
  await page.keyboard.press("Enter");
  const select = panel(page).getByLabel("今のマス");
  await select.focus();
  await page.keyboard.press("End"); // 一番下のマス
  await expect(square(page, "問題が発生し計画の見直しが必要").getByRole("button", { name: "写真の自動補正" })).toBeVisible();
});

test("T60 引き継ぐ駒を選ぶ画面でやめれば、年度は切り替わらない", async ({ page }) => {
  const year = await page.getByLabel("年度").inputValue();
  await page.getByRole("button", { name: "次の年度を始める" }).click();
  await page.getByRole("dialog").getByRole("checkbox").first().check();
  await page.getByRole("dialog").getByRole("button", { name: "やめる" }).click();
  await page.reload();
  await expect(page.getByLabel("年度")).toHaveValue(year);
  await expect(page.getByLabel("年度").getByRole("option")).toHaveCount(2);
});

test("T61 マスの名前の HTML タグは、安全なものだけ効き、設定で切れる", async ({ page }) => {
  const year = await page.getByLabel("年度").inputValue();
  const content = "<b>太字</b><img src=x onerror=\"document.title='危険'\"><script>document.title='危険'</script>";
  await page.evaluate(([y, c]) => {
    const key = `anken-sugoroku-demo:board:${y}`;
    const board = JSON.parse(localStorage.getItem(key)!);
    board.squares[0].content = c;
    localStorage.setItem(key, JSON.stringify(board));
  }, [year, content]);
  await page.reload();
  const heading = page.locator(".square h3").first();
  await expect(heading.locator("b")).toHaveText("太字");
  await expect(heading.locator("img, script")).toHaveCount(0);
  await expect(page).toHaveTitle("案件すごろく");
  await page.getByRole("button", { name: "表示の設定" }).click();
  await page.getByRole("checkbox", { name: /HTML タグ/ }).uncheck();
  await expect(heading).toHaveText(content);
});

for (const [width, height] of [[1400, 850], [808, 842], [375, 812]] as const) {
  for (const size of ["小", "大"]) {
    test(`T55 幅${width}・文字${size}で、文字も駒もマスからはみ出さない`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.getByRole("button", { name: "表示の設定" }).click();
      await page.getByRole("radio", { name: size }).check();
      await page.getByRole("dialog").getByRole("button", { name: "閉じる" }).click();
      const problems = await page.locator(".square").evaluateAll((squares) => squares.flatMap((s) => {
        const outer = s.getBoundingClientRect();
        const name = s.getAttribute("aria-label");
        const out = [...s.querySelectorAll("h3, .piece")]
          .filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > outer.bottom + 1 || r.right > outer.right + 1; })
          .map((e) => `${name}: ${e.tagName} がはみ出している`);
        const text = parseFloat(getComputedStyle(s).fontSize) * (outer.width / (s as HTMLElement).offsetWidth);
        const tiny = [...s.querySelectorAll(".piece")].filter((e) => e.getBoundingClientRect().width < 16);
        return [...out, ...(text < 9 ? [`${name}: 文字が ${text}px`] : []), ...(tiny.length ? [`${name}: 駒が小さすぎる`] : [])];
      }));
      expect(problems).toEqual([]);
    });
  }
}

test.describe("スマホ", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  test("T56 指でドラッグして動かせる", async ({ page }) => {
    const a = await center(piece(page, "写真のバックアップ"));
    const b = await center(square(page, "計画合意に向け活動中"));
    const touch = await page.context().newCDPSession(page);
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [a] });
    for (let i = 1; i <= 8; i++) {
      const point = { x: a.x + ((b.x - a.x) * i) / 8, y: a.y + ((b.y - a.y) * i) / 8 };
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
    }
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(square(page, "計画合意に向け活動中").getByRole("button", { name: "写真のバックアップ" })).toBeVisible();
  });
});
