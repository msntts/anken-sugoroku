import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { boardConfigSchema, GameService, type BoardConfig, type Environment } from "@anken/core";
import defaultBoard from "@anken/core/default-board.json" with { type: "json" };
import { Changes, createApp } from "./app.ts";
import { BoardFolder, ImageFolder } from "./files.ts";
import { SqliteStore } from "./sqlite-store.ts";

/** 自宅サーバー版の部品を組み立てる。AWS に移すときは、これに当たるものをもう1つ作る */
export function setupHomeServer(
  dataDir: string,
  options: { env?: Environment; defaultConfig?: BoardConfig } = {},
) {
  mkdirSync(dataDir, { recursive: true });
  const store = new SqliteStore(join(dataDir, "anken.sqlite"));
  const images = new ImageFolder(join(dataDir, "images"));
  const boards = new BoardFolder(join(dataDir, "boards"));
  const changes = new Changes();
  const game = new GameService({
    store,
    images,
    configs: boards,
    env: options.env ?? { now: () => new Date(), newId: randomUUID },
    defaultConfig: options.defaultConfig ?? boardConfigSchema.parse(defaultBoard),
  });
  const stopWatching = boards.watch(() => changes.notify());
  return {
    app: createApp(game, images, changes),
    game,
    changes,
    async close() {
      stopWatching();
      await store.close();
    },
  };
}
