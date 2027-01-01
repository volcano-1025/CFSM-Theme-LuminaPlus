import { describe, expect, it } from "vitest";
import type { HomeNodeSummary } from "@/services/wsStore";
import {
  reconcileSpeedOrder,
  sortHomeNodes,
  type HomeSortContext,
  type HomeSortDirection,
  type HomeSortField,
} from "@/utils/homeSort";

function node(partial: Partial<HomeNodeSummary> & Pick<HomeNodeSummary, "uuid">): HomeNodeSummary {
  return {
    group: "",
    hidden: false,
    region: "",
    online: true,
    trafficDown: 0,
    trafficUp: 0,
    trafficUpMonthly: 0,
    trafficDownMonthly: 0,
    trafficUsed: 0,
    netDown: 0,
    netUp: 0,
    weight: 0,
    ...partial,
  };
}

function ctx(over: Partial<HomeSortContext> = {}): HomeSortContext {
  return {
    nameByUuid: new Map(),
    speedAvgByUuid: new Map(),
    priceByUuid: new Map(),
    speedActive: new Set(),
    ...over,
  };
}

function order(
  nodes: HomeNodeSummary[],
  field: HomeSortField,
  direction: HomeSortDirection,
  context: HomeSortContext = ctx(),
) {
  return sortHomeNodes(nodes, field, direction, context).map((n) => n.uuid);
}

describe("sortHomeNodes", () => {
  it("default = weight asc, offline always sinks to the bottom", () => {
    const nodes = [
      node({ uuid: "off", online: false, weight: 1 }),
      node({ uuid: "b", weight: 8 }),
      node({ uuid: "a", weight: 2 }),
    ];
    expect(order(nodes, "default", "asc")).toEqual(["a", "b", "off"]);
  });

  it("offline sinks even when direction is desc", () => {
    const nodes = [
      node({ uuid: "off", online: false, weight: 5 }),
      node({ uuid: "a", weight: 2 }),
      node({ uuid: "b", weight: 8 }),
    ];
    expect(order(nodes, "default", "desc")).toEqual(["b", "a", "off"]);
  });

  it("name sorts by injected display name in both directions", () => {
    const nodes = [node({ uuid: "1" }), node({ uuid: "2" }), node({ uuid: "3" })];
    const context = ctx({
      nameByUuid: new Map([
        ["1", "Charlie"],
        ["2", "alpha"],
        ["3", "Bravo"],
      ]),
    });
    expect(order(nodes, "name", "asc", context)).toEqual(["2", "3", "1"]);
    expect(order(nodes, "name", "desc", context)).toEqual(["1", "3", "2"]);
  });

  it("traffic sorts by total (up + down) descending", () => {
    const nodes = [
      node({ uuid: "lo", trafficUp: 1, trafficDown: 1 }),
      node({ uuid: "hi", trafficUp: 50, trafficDown: 50 }),
      node({ uuid: "mid", trafficUp: 10, trafficDown: 0 }),
    ];
    expect(order(nodes, "traffic", "desc")).toEqual(["hi", "mid", "lo"]);
  });

  it("price: priced nodes by monthly desc, then no-price by weight, then offline", () => {
    const nodes = [
      node({ uuid: "free", weight: 1 }),
      node({ uuid: "cheap", weight: 5 }),
      node({ uuid: "pricey", weight: 9 }),
      node({ uuid: "off", online: false, weight: 0 }),
    ];
    const context = ctx({
      priceByUuid: new Map<string, number | null>([
        ["free", null],
        ["cheap", 30],
        ["pricey", 100],
        ["off", 500],
      ]),
    });
    expect(order(nodes, "price", "desc", context)).toEqual(["pricey", "cheap", "free", "off"]);
  });

  it("speed: active set by avg desc, inactive online by weight, offline at bottom", () => {
    const nodes = [
      node({ uuid: "fast", weight: 9 }),
      node({ uuid: "med", weight: 1 }),
      node({ uuid: "idle", weight: 2 }),
      node({ uuid: "off", online: false, weight: 0 }),
    ];
    const context = ctx({
      speedActive: new Set(["fast", "med"]),
      speedAvgByUuid: new Map([
        ["fast", 5_000_000],
        ["med", 1_000_000],
        ["idle", 100],
      ]),
    });
    expect(order(nodes, "speed", "desc", context)).toEqual(["fast", "med", "idle", "off"]);
  });
});

describe("离线节点置顶（offlineNodesPosition = first）", () => {
  it("排在所有在线节点之前，段内仍按 weight", () => {
    const nodes = [
      node({ uuid: "a", weight: 2 }),
      node({ uuid: "off2", online: false, weight: 9 }),
      node({ uuid: "off1", online: false, weight: 1 }),
      node({ uuid: "b", weight: 8 }),
    ];
    expect(order(nodes, "default", "asc", ctx({ offlinePosition: "first" }))).toEqual([
      "off1",
      "off2",
      "a",
      "b",
    ]);
  });

  it("冻结顺序恢复时也跟着置顶", () => {
    const nodes = [
      node({ uuid: "a" }),
      node({ uuid: "off", online: false }),
      node({ uuid: "b" }),
    ];
    expect(reconcileSpeedOrder(nodes, ["a", "off", "b"], "first").map((n) => n.uuid)).toEqual([
      "off",
      "a",
      "b",
    ]);
  });
});

describe("离线节点保持原位（offlineNodesPosition = keep，issue #15）", () => {
  const keep = { offlinePosition: "keep" as const };
  const withOnline = (online: boolean) => [
    node({ uuid: "a", weight: 1, trafficUp: 5 }),
    node({ uuid: "b", weight: 2, trafficUp: 9, online }),
    node({ uuid: "c", weight: 3, trafficUp: 1 }),
  ];
  const context = ctx({
    ...keep,
    nameByUuid: new Map([["a", "丙"], ["b", "乙"], ["c", "甲"]]),
    priceByUuid: new Map<string, number | null>([["a", 10], ["b", 30], ["c", null]]),
  });

  it.each(["default", "name", "traffic", "price"] as const)("按 %s 排时上下线不换位置", (field) => {
    for (const direction of ["asc", "desc"] as const) {
      expect(order(withOnline(false), field, direction, context)).toEqual(
        order(withOnline(true), field, direction, context),
      );
    }
  });

  it("按实时网速排时和不活跃的在线节点排在一起", () => {
    const speed = ctx({ ...keep, speedActive: new Set(["c"]), speedAvgByUuid: new Map([["c", 9e6]]) });
    expect(order(withOnline(false), "speed", "desc", speed)).toEqual(["c", "a", "b"]);
  });

  it("冻结顺序里掉线的节点留在原位", () => {
    expect(
      reconcileSpeedOrder(withOnline(false), ["c", "b", "a"], "keep").map((n) => n.uuid),
    ).toEqual(["c", "b", "a"]);
  });
});

describe("reconcileSpeedOrder", () => {
  it("keeps frozen rank but immediately sinks a node that went offline between resorts", () => {
    const nodes = [
      node({ uuid: "a" }),
      node({ uuid: "b", online: false }), // 冻结序里曾排第一,如今已掉线
      node({ uuid: "c" }),
    ];
    // 冻结顺序为 b,a,c —— 重新分段后 b 必须沉底,在线的 a、c 保持冻结相对序。
    expect(reconcileSpeedOrder(nodes, ["b", "a", "c"]).map((n) => n.uuid)).toEqual(["a", "c", "b"]);
  });

  it("appends nodes missing from the frozen order within their own segment", () => {
    const nodes = [
      node({ uuid: "a" }),
      node({ uuid: "fresh" }), // 还没排进冻结序
      node({ uuid: "offfresh", online: false }),
    ];
    expect(reconcileSpeedOrder(nodes, ["a"]).map((n) => n.uuid)).toEqual(["a", "fresh", "offfresh"]);
  });
});
