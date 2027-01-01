import { describe, expect, it } from "vitest";
import { loadAxisSizes, type LoadAxisKind } from "../loadAxis";

const KINDS: LoadAxisKind[] = [
  "percent",
  "percent",
  "network",
  "count",
  "percent",
  "byteRate",
  "integer",
  "integer",
];

describe("loadAxisSizes", () => {
  it("四列时只有带网速 / 磁盘 IO 的那两列用宽刻度", () => {
    const [cpu, memory, network, load] = loadAxisSizes(KINDS, 4);
    expect(cpu).toBe(load);
    expect(memory).toBe(network);
    expect(memory).toBeGreaterThan(cpu);
  });

  it("单列时上下全部对齐，用宽的", () => {
    expect(loadAxisSizes(KINDS, 1)).toEqual([loadAxisSizes(KINDS, 4)[2]]);
  });

  it("没有磁盘 IO 那张时，内存那一列变窄", () => {
    const sizes = loadAxisSizes(KINDS.filter((kind) => kind !== "byteRate"), 4);
    expect(sizes[1]).toBe(sizes[0]);
    expect(sizes[2]).toBeGreaterThan(sizes[0]);
  });
});
