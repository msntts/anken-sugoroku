import { mkdirSync, watch } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { BoardConfigFiles, ImageFiles } from "@anken/core";

const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";

async function readOrNull(path: string): Promise<Buffer | null> {
  try {
    return await readFile(path);
  } catch (error) {
    if (missing(error)) return null;
    throw error;
  }
}

/** 登録された絵。ファイル名は番号なので、元のファイル名に何が入っていても安全 */
export class ImageFolder implements ImageFiles {
  readonly #dir: string;
  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.#dir = dir;
  }
  async put(id: string, _type: string, bytes: Uint8Array): Promise<void> {
    await writeFile(join(this.#dir, id), bytes);
  }
  get(id: string): Promise<Buffer | null> {
    return /^[\w-]+$/.test(id) ? readOrNull(join(this.#dir, id)) : Promise.resolve(null);
  }
}

/** 年度ごとの盤面の設定。人がエディターで書き換える */
export class BoardFolder implements BoardConfigFiles {
  readonly #dir: string;
  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.#dir = dir;
  }
  async read(year: number): Promise<string | null> {
    return (await readOrNull(this.#path(year)))?.toString("utf8") ?? null;
  }
  async write(year: number, config: unknown): Promise<void> {
    const path = this.#path(year);
    await writeFile(`${path}.tmp`, `${JSON.stringify(config, null, 2)}\n`);
    await rename(`${path}.tmp`, path);
  }
  /** 書き換えられたら知らせる。続けて起きた変更は1回にまとめる */
  watch(onChange: () => void): () => void {
    let timer: NodeJS.Timeout | undefined;
    const watcher = watch(this.#dir, () => {
      clearTimeout(timer);
      timer = setTimeout(onChange, 200);
    });
    return () => {
      clearTimeout(timer);
      watcher.close();
    };
  }
  #path(year: number): string {
    return join(this.#dir, `${year}.json`);
  }
}
