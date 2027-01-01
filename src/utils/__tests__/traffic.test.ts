import { describe, expect, it } from "vitest";
import { computeTrafficUsed, resolveTrafficUsage, sumOverviewTraffic, trafficTypeLabel } from "@/utils/traffic";

describe("computeTrafficUsed", () => {
  it("reduces up/down per type", () => {
    expect(computeTrafficUsed("sum", 30, 70)).toBe(100);
    expect(computeTrafficUsed("up", 30, 70)).toBe(30);
    expect(computeTrafficUsed("down", 30, 70)).toBe(70);
    expect(computeTrafficUsed("max", 30, 70)).toBe(70);
    expect(computeTrafficUsed("min", 30, 70)).toBe(30);
  });

  it("defaults to max for empty/unknown (backend gorm default)", () => {
    expect(computeTrafficUsed("", 30, 70)).toBe(70);
    expect(computeTrafficUsed(undefined, 80, 20)).toBe(80);
    expect(computeTrafficUsed(null, 80, 20)).toBe(80);
    expect(computeTrafficUsed("weird", 80, 20)).toBe(80);
  });

  it("is case- and whitespace-insensitive", () => {
    expect(computeTrafficUsed(" SUM ", 30, 70)).toBe(100);
    expect(computeTrafficUsed("Up", 30, 70)).toBe(30);
  });

  it("guards NaN/negative inputs to 0", () => {
    expect(computeTrafficUsed("sum", Number.NaN, 70)).toBe(70);
    expect(computeTrafficUsed("sum", -5, 70)).toBe(70);
    expect(computeTrafficUsed("min", -5, 70)).toBe(0);
  });
});

describe("resolveTrafficUsage", () => {
  it("derives used/remaining/fraction from a limit", () => {
    const usage = resolveTrafficUsage("sum", 30, 70, 200);
    expect(usage.used).toBe(100);
    expect(usage.limit).toBe(200);
    expect(usage.unlimited).toBe(false);
    expect(usage.remaining).toBe(100);
    expect(usage.fraction).toBe(0.5);
  });

  it("reduces by type before measuring against the limit", () => {
    expect(resolveTrafficUsage("max", 30, 70, 200).used).toBe(70);
    expect(resolveTrafficUsage("up", 30, 70, 200).used).toBe(30);
  });

  it("treats limit <= 0 as unlimited", () => {
    const usage = resolveTrafficUsage("sum", 30, 70, 0);
    expect(usage.unlimited).toBe(true);
    expect(usage.remaining).toBe(0);
    expect(usage.fraction).toBe(0);
  });

  it("clamps fraction and remaining when over the limit", () => {
    const usage = resolveTrafficUsage("sum", 150, 100, 200);
    expect(usage.used).toBe(250);
    expect(usage.fraction).toBe(1);
    expect(usage.remaining).toBe(0);
  });
});

describe("trafficTypeLabel", () => {
  it("labels each known type", () => {
    expect(trafficTypeLabel("up")).toBe("只计出站，入站不算");
    expect(trafficTypeLabel("down")).toBe("只计入站，出站不算");
    expect(trafficTypeLabel("sum")).toBe("出站、入站都算");
    expect(trafficTypeLabel("min")).toBe("出站、入站取较小的一边");
    expect(trafficTypeLabel("max")).toBe("出站、入站取较大的一边");
  });

  it("falls back to max label for empty/unknown", () => {
    expect(trafficTypeLabel("")).toBe("出站、入站取较大的一边");
    expect(trafficTypeLabel(undefined)).toBe("出站、入站取较大的一边");
  });
});

describe("sumOverviewTraffic", () => {
  const nodes = [
    // 取较大的一边计费：已用 100，不是 190。
    { trafficUp: 5, trafficDown: 7, trafficUpMonthly: 90, trafficDownMonthly: 100, trafficUsed: 100 },
    { trafficUp: 1, trafficDown: 2, trafficUpMonthly: 30, trafficDownMonthly: 20, trafficUsed: 50 },
  ];

  it("adds up the since-boot counters by default scope", () => {
    expect(sumOverviewTraffic(nodes, "boot")).toEqual({ total: 15, up: 6, down: 9 });
  });

  it("adds up what each card shows as used, not outbound + inbound", () => {
    expect(sumOverviewTraffic(nodes, "cycle")).toEqual({ total: 150, up: 120, down: 120 });
  });

  it("is zero without nodes", () => {
    expect(sumOverviewTraffic([], "cycle")).toEqual({ total: 0, up: 0, down: 0 });
  });
});
