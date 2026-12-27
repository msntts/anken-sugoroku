import { describe, expect, it } from "vitest";
import defaultBoard from "../src/default-board.json" with { type: "json" };
import { boardConfigSchema, fiscalYear } from "../src/index.ts";
import { gameContract } from "./contract.ts";
import { memoryHarness } from "./memory-harness.ts";

gameContract("業務ルール（メモリー）", memoryHarness);

describe("年度と設定", () => {
  it("年度は4月に変わる", () => {
    expect(fiscalYear(new Date(2027, 2, 31))).toBe(2026);
    expect(fiscalYear(new Date(2027, 3, 1))).toBe(2027);
  });
  it("最初の盤面の設定は正しい", () => {
    expect(boardConfigSchema.parse(defaultBoard)).toEqual(defaultBoard);
  });
});
