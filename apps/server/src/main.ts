import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { setupHomeServer } from "./setup.ts";

const root = resolve(import.meta.dirname, "../../..");
const dataDir = resolve(process.env["DATA_DIR"] ?? resolve(root, "data"));
const port = Number(process.env["PORT"] ?? 3000);
/** ログインがないので、初めはこのPCからしか開けない。ほかのPCにも見せるときは HOST=0.0.0.0 */
const hostname = process.env["HOST"] ?? "127.0.0.1";
const webDir = resolve(root, "apps/web/dist");

const { app, game, close } = setupHomeServer(dataDir);
await game.getBoard(); // 初回は、今の年度の盤面と設定ファイルをここで用意する
if (existsSync(webDir)) app.use(serveStatic({ root: webDir }));

const server = serve({ fetch: app.fetch, port, hostname }, () => {
  console.log(`案件すごろく: http://${hostname === "0.0.0.0" ? "localhost" : hostname}:${port}`);
  console.log(`データの場所: ${dataDir}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    server.close();
    if ("closeAllConnections" in server) server.closeAllConnections();
    void close().then(() => process.exit(0));
  });
}
