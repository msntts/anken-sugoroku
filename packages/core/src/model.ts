import { z } from "zod";

/** 業務で扱うもの。画面、API、保存先のどれにも依存しない。 */

const point = z.enum(["top", "right", "bottom", "left"]);

export const boardConfigSchema = z
  .object({
    board: z.object({ width: z.number().positive(), height: z.number().positive() }),
    /** 新しい駒と、マスがなくなった駒を置くマス。なければ一番上のマスを使う */
    initialSquareId: z.number().int().optional(),
    squares: z
      .array(
        z.object({
          id: z.number().int(),
          x: z.number(),
          y: z.number(),
          width: z.number().positive(),
          height: z.number().positive(),
          content: z.string().min(1),
          color: z.string(),
          backgroundColor: z.string(),
        }),
      )
      .min(1, "マスが1つもありません"),
    lines: z
      .array(
        z.object({
          sourceId: z.number().int(),
          sourcePoint: point,
          targetId: z.number().int(),
          targetPoint: point,
          connectType: z.enum(["direct", "curve"]),
        }),
      )
      .default([]),
  })
  .refine((c) => new Set(c.squares.map((s) => s.id)).size === c.squares.length, "マスの id が重複しています");

export type BoardConfig = z.infer<typeof boardConfigSchema>;
export type Square = BoardConfig["squares"][number];
export type Line = BoardConfig["lines"][number];
export type ConnectorPoint = z.infer<typeof point>;

export const imageKindSchema = z.enum(["project", "skill"]);
export type ImageKind = z.infer<typeof imageKindSchema>;

export const pieceInputSchema = z.object({
  name: z.string().trim().max(32, "案件名は32文字までです"),
  projectImageId: z.string().min(1, "製品の絵を選んでください"),
  skillImageId: z.string().min(1, "技術の絵を選んでください"),
});
export type PieceInput = z.infer<typeof pieceInputSchema>;

export const moveInputSchema = z.object({ toSquareId: z.number().int() });
export const commentInputSchema = z.object({ comment: z.string().max(1000, "コメントは1000文字までです") });
export const nextYearInputSchema = z.object({
  /** 画面で見ていた年度。ほかの人が先に切り替えていたら断るために使う */
  currentYear: z.number().int(),
  pieceIds: z.array(z.string()),
});
export type NextYearInput = z.infer<typeof nextYearInputSchema>;

export interface Piece {
  id: string;
  year: number;
  name: string;
  projectImageId: string;
  skillImageId: string;
  squareId: number;
  /** 前の年度から引き継いだときの、前の年度の駒 */
  carriedFrom: string | null;
}

export interface HistoryEntry {
  id: string;
  pieceId: string;
  at: string;
  fromName: string;
  toName: string;
  comment: string;
}

export interface ImageInfo {
  id: string;
  kind: ImageKind;
  name: string;
  type: string;
  /** 同じ名前で登録し直されたら false。前の年度の盤面のために残しておく */
  current: boolean;
}

export interface YearRecord {
  year: number;
  /** 最後に正しく読めた設定 */
  config: BoardConfig;
}

export interface BoardView {
  year: number;
  latestYear: number;
  years: number[];
  config: BoardConfig;
  /** 設定ファイルが読めないときの説明。このとき config は最後に正しかったもの */
  configProblem: string | null;
  pieces: Piece[];
  /** この年度から今の年度へ、まだ引き継いでいない駒 */
  carryableIds: string[];
}

export interface HistorySection {
  year: number;
  entries: HistoryEntry[];
}

/** 利用者に見せてよい、業務上の断り */
export class GameError extends Error {
  readonly kind: "invalid" | "notFound" | "conflict";
  constructor(kind: "invalid" | "notFound" | "conflict", message: string) {
    super(message);
    this.name = "GameError";
    this.kind = kind;
  }
}

export function initialSquare(config: BoardConfig): Square {
  return config.squares.find((s) => s.id === config.initialSquareId) ?? config.squares[0]!;
}

/** 日本の年度（4月始まり） */
export function fiscalYear(date: Date): number {
  return date.getMonth() < 3 ? date.getFullYear() - 1 : date.getFullYear();
}
