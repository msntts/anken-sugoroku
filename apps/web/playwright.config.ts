import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

export const DEMO = "http://127.0.0.1:3211";
export const SERVER = "http://127.0.0.1:3212";

// ブラウザはダウンロードせず、PC に入っている Edge を使う（ほかは E2E_BROWSER=chrome など）
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  fullyParallel: true,
  workers: 3,
  reporter: "list",
  use: { channel: process.env.E2E_BROWSER ?? "msedge", locale: "ja-JP", viewport: { width: 1400, height: 850 } },
  webServer: [
    { command: "pnpm exec vite preview --mode demo --outDir dist-demo --host 127.0.0.1 --port 3211 --strictPort", url: DEMO },
    {
      command: "node ../server/src/main.ts", url: SERVER,
      // 本物のデータには触らない
      env: { HOST: "127.0.0.1", PORT: "3212", DATA_DIR: mkdtempSync(join(tmpdir(), "anken-e2e-")) },
    },
  ],
});
