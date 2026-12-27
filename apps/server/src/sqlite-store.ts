import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { HistoryEntry, ImageInfo, ImageKind, Piece, Repositories, Store } from "@anken/core";

const SCHEMA_VERSION = 1;
const SCHEMA = `
  CREATE TABLE years (year INTEGER PRIMARY KEY, config TEXT NOT NULL) STRICT;
  CREATE TABLE images (
    seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, name TEXT NOT NULL,
    type TEXT NOT NULL, current INTEGER NOT NULL
  ) STRICT;
  CREATE UNIQUE INDEX images_current ON images (kind, name) WHERE current = 1;
  CREATE TABLE pieces (
    seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, year INTEGER NOT NULL REFERENCES years (year),
    name TEXT NOT NULL, projectImageId TEXT NOT NULL REFERENCES images (id),
    skillImageId TEXT NOT NULL REFERENCES images (id), squareId INTEGER NOT NULL, carriedFrom TEXT
  ) STRICT;
  CREATE INDEX pieces_year ON pieces (year);
  CREATE UNIQUE INDEX pieces_carried ON pieces (year, carriedFrom);
  CREATE TABLE histories (
    seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, pieceId TEXT NOT NULL REFERENCES pieces (id),
    at TEXT NOT NULL, fromName TEXT NOT NULL, toName TEXT NOT NULL, comment TEXT NOT NULL
  ) STRICT;
  CREATE INDEX histories_piece ON histories (pieceId);
`;

type Row = Record<string, SQLInputValue>;

/** 境目②の自宅サーバー側：SQLite のファイル1つに保存する */
export class SqliteStore implements Store {
  readonly #db: DatabaseSync;
  readonly #repos: Repositories;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(path: string) {
    this.#db = new DatabaseSync(path);
    this.#db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
    const version = Number(this.#db.prepare("PRAGMA user_version").get()!["user_version"]);
    if (version > SCHEMA_VERSION) throw new Error("データが新しい版のアプリで作られています。アプリを更新してください");
    if (version === 0) this.#db.exec(`BEGIN; ${SCHEMA} PRAGMA user_version = ${SCHEMA_VERSION}; COMMIT;`);
    this.#repos = this.#repositories();
  }

  transaction<T>(work: (repos: Repositories) => Promise<T>): Promise<T> {
    const run = async () => {
      this.#db.exec("BEGIN IMMEDIATE");
      try {
        const result = await work(this.#repos);
        this.#db.exec("COMMIT");
        return result;
      } catch (error) {
        if (this.#db.isTransaction) this.#db.exec("ROLLBACK");
        throw error;
      }
    };
    const next = this.#queue.then(run, run);
    this.#queue = next.catch(() => {});
    return next;
  }

  async close(): Promise<void> {
    await this.#queue;
    this.#db.close();
  }

  #repositories(): Repositories {
    const all = (sql: string, ...args: SQLInputValue[]) => this.#db.prepare(sql).all(...args) as Row[];
    const get = (sql: string, ...args: SQLInputValue[]) => (this.#db.prepare(sql).get(...args) as Row | undefined) ?? null;
    const run = (sql: string, ...args: SQLInputValue[]) => { this.#db.prepare(sql).run(...args); };
    const upsert = (table: string, key: string, row: Row) => {
      const columns = Object.keys(row);
      const updates = columns.filter((c) => c !== key).map((c) => `${c} = excluded.${c}`);
      run(
        `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})
         ON CONFLICT (${key}) DO UPDATE SET ${updates.join(", ")}`,
        ...Object.values(row),
      );
    };
    const PIECE = "id, year, name, projectImageId, skillImageId, squareId, carriedFrom";
    const HISTORY = "id, pieceId, at, fromName, toName, comment";
    const IMAGE = "id, kind, name, type, current";
    const piece = (r: Row) => ({ ...r }) as unknown as Piece;
    const history = (r: Row) => ({ ...r }) as unknown as HistoryEntry;
    const image = (r: Row) => ({ ...r, current: r["current"] === 1 }) as unknown as ImageInfo;
    const map = <T>(r: Row | null, f: (r: Row) => T) => (r ? f(r) : null);

    return {
      years: {
        list: async () => all("SELECT year FROM years").map((r) => Number(r["year"])),
        get: async (year) =>
          map(get("SELECT config FROM years WHERE year = ?", year), (r) => ({ year, config: JSON.parse(String(r["config"])) })),
        save: async ({ year, config }) => upsert("years", "year", { year, config: JSON.stringify(config) }),
      },
      pieces: {
        listByYear: async (year) => all(`SELECT ${PIECE} FROM pieces WHERE year = ? ORDER BY seq`, year).map(piece),
        get: async (id) => map(get(`SELECT ${PIECE} FROM pieces WHERE id = ?`, id), piece),
        save: async (p) => upsert("pieces", "id", { ...p }),
        delete: async (id) => run("DELETE FROM pieces WHERE id = ?", id),
      },
      histories: {
        listByPiece: async (pieceId) =>
          all(`SELECT ${HISTORY} FROM histories WHERE pieceId = ? ORDER BY seq DESC`, pieceId).map(history),
        get: async (id) => map(get(`SELECT ${HISTORY} FROM histories WHERE id = ?`, id), history),
        save: async (h) => upsert("histories", "id", { ...h }),
        delete: async (id) => run("DELETE FROM histories WHERE id = ?", id),
        deleteByPiece: async (pieceId) => run("DELETE FROM histories WHERE pieceId = ?", pieceId),
      },
      images: {
        listCurrent: async (kind: ImageKind) =>
          all(`SELECT ${IMAGE} FROM images WHERE kind = ? AND current = 1`, kind).map(image),
        get: async (id) => map(get(`SELECT ${IMAGE} FROM images WHERE id = ?`, id), image),
        save: async (i) => upsert("images", "id", { ...i, current: i.current ? 1 : 0 }),
      },
    };
  }
}
