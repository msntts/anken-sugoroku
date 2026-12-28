import type {
  BoardConfig, BoardView, HistoryEntry, HistorySection, ImageInfo, ImageKind, NextYearInput, Piece, PieceInput, YearRecord,
} from "./model.ts";

/** 業務の操作。GameService が実装する。 */
export interface GameOperations {
  /** 年度を省くと、いちばん新しい年度 */
  getBoard(year?: number): Promise<BoardView>;
  addPiece(year: number, input: PieceInput): Promise<Piece>;
  updatePiece(pieceId: string, input: PieceInput): Promise<Piece>;
  movePiece(pieceId: string, toSquareId: number): Promise<Piece>;
  deletePiece(pieceId: string): Promise<void>;
  /** 新しい年度が先。引き継いだ駒なら前の年度の分も続く */
  getHistory(pieceId: string): Promise<HistorySection[]>;
  editComment(historyId: string, comment: string): Promise<HistoryEntry>;
  deleteHistory(historyId: string): Promise<void>;
  startNextYear(input: NextYearInput): Promise<number>;
  carryOver(pieceId: string): Promise<Piece>;
  listImages(kind: ImageKind): Promise<ImageInfo[]>;
  /** 同じ名前の絵があれば、year の盤面の駒だけ新しい絵にする */
  registerImage(year: number, kind: ImageKind, name: string, bytes: Uint8Array): Promise<ImageInfo>;
}

/**
 * 境目①：画面から見た窓口。
 * デモはブラウザの中で GameService を直接呼び、本番は HTTP で API を呼ぶ。
 */
export interface GameApi extends GameOperations {
  imageUrl(imageId: string): string;
  /** ほかの人の変更を知らせる。戻り値を呼ぶと止まる */
  subscribe(onChange: () => void): () => void;
}

/**
 * 境目②：業務ルールから見た保存先。
 * 自宅サーバーは SQLite とフォルダー、デモはブラウザの localStorage。AWS に移すときはここを足す。
 */
export interface Repositories {
  years: {
    list(): Promise<number[]>;
    get(year: number): Promise<YearRecord | null>;
    save(record: YearRecord): Promise<void>;
  };
  pieces: {
    listByYear(year: number): Promise<Piece[]>;
    get(id: string): Promise<Piece | null>;
    save(piece: Piece): Promise<void>;
    delete(id: string): Promise<void>;
  };
  histories: {
    /** 新しい順 */
    listByPiece(pieceId: string): Promise<HistoryEntry[]>;
    get(id: string): Promise<HistoryEntry | null>;
    save(entry: HistoryEntry): Promise<void>;
    delete(id: string): Promise<void>;
    deleteByPiece(pieceId: string): Promise<void>;
  };
  images: {
    listCurrent(kind: ImageKind): Promise<ImageInfo[]>;
    get(id: string): Promise<ImageInfo | null>;
    save(image: ImageInfo): Promise<void>;
  };
}

export interface Store {
  /** work が失敗したら、何も保存しない。同時には1つずつ実行する */
  transaction<T>(work: (repos: Repositories) => Promise<T>): Promise<T>;
}

export interface ImageFiles {
  put(id: string, type: string, bytes: Uint8Array): Promise<void>;
}

/** 人が書き換える盤面の設定。年度ごとに1つ */
export interface BoardConfigFiles {
  /** なければ null */
  read(year: number): Promise<string | null>;
  write(year: number, config: BoardConfig): Promise<void>;
}

export interface Environment {
  now(): Date;
  newId(): string;
}
