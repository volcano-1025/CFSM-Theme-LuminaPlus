import { describe, expect, it } from "vitest";
import { DEFAULT_THEME_SETTINGS, normalizeThemeSettings } from "@/utils/themeSettings";

describe("normalizeThemeSettings", () => {
  it("keeps mini and falls unknown saved view modes back to compact", () => {
    const settings = normalizeThemeSettings({
      desktopNodeViewMode: "retired-view",
      mobileNodeViewMode: "retired-view",
    } as never);

    expect(settings.desktopNodeViewMode).toBe("compact");
    expect(settings.mobileNodeViewMode).toBe("compact");
    expect(normalizeThemeSettings({ desktopNodeViewMode: "mini" }).desktopNodeViewMode).toBe(
      "mini",
    );
    expect(normalizeThemeSettings({ mobileNodeViewMode: "mini" }).mobileNodeViewMode).toBe("mini");
    expect(normalizeThemeSettings({ mobileNodeViewMode: "list" }).mobileNodeViewMode).toBe(
      "compact",
    );
  });

  it("defaults overview ratings on unless explicitly disabled", () => {
    expect(normalizeThemeSettings({}).showOverviewRatings).toBe(true);
    expect(normalizeThemeSettings({ showOverviewRatings: false }).showOverviewRatings).toBe(false);
  });

  it("normalizes homepage multi-ping tasks while preserving an enabled draft for repair", () => {
    // 默认开多线路模式，并补上电信/联通/移动三条 —— 一条任务 id 都没有会静默退回单线路。
    const untouched = normalizeThemeSettings({});
    expect(untouched.enableHomepageMultiPing).toBe(true);
    expect(untouched.homepageMultiPingTaskIds).toEqual([1, 2, 3]);
    expect(normalizeThemeSettings({ enableHomepageMultiPing: false }).enableHomepageMultiPing).toBe(
      false,
    );
    // 显式配过就尊重原值（空数组也是），让设置页提示补齐而不是被默认值盖掉。
    expect(
      normalizeThemeSettings({ homepageMultiPingTaskIds: [] }).homepageMultiPingTaskIds,
    ).toEqual([]);
    expect(
      normalizeThemeSettings({
        enableHomepageMultiPing: true,
        homepageMultiPingTaskIds: [3, 1],
      }).enableHomepageMultiPing,
    ).toBe(true);

    const resolved = normalizeThemeSettings({
      enableHomepageMultiPing: true,
      homepageMultiPingTaskIds: [3, 1, 3, 2, 4],
    });
    expect(resolved.enableHomepageMultiPing).toBe(true);
    // 去重后正好四条，都保留 —— 上限是四条，不再截到三条。
    expect(resolved.homepageMultiPingTaskIds).toEqual([3, 1, 2, 4]);
  });

  it("keeps the homepage default line configurable, falling back to 电信", () => {
    expect(normalizeThemeSettings({}).homepageDefaultPingTaskId).toBe(1);
    expect(
      normalizeThemeSettings({ homepageDefaultPingTaskId: 2 }).homepageDefaultPingTaskId,
    ).toBe(2);
    // 存坏了（0 / 负数 / 小数 / 字符串）也不能让首页失去线路，退回电信。
    expect(
      normalizeThemeSettings({ homepageDefaultPingTaskId: 0 }).homepageDefaultPingTaskId,
    ).toBe(1);
    expect(
      normalizeThemeSettings({
        homepageDefaultPingTaskId: "3" as unknown as number,
      }).homepageDefaultPingTaskId,
    ).toBe(1);
  });

  it("defaults home sort to weight ascending and falls back to a field's natural direction", () => {
    const base = normalizeThemeSettings({});
    expect(base.enableHomeSort).toBe(true);
    expect(base.homeSortField).toBe("default");
    expect(base.homeSortDirection).toBe("asc");

    // 指定字段但缺省方向 → 回落该字段自然方向(网速为降序)。
    expect(normalizeThemeSettings({ homeSortField: "speed" } as never).homeSortDirection).toBe("desc");
    // 非法字段回落 default。
    expect(normalizeThemeSettings({ homeSortField: "nope" } as never).homeSortField).toBe("default");
  });

  it("folds the old pair of asset-entry switches into one", () => {
    // 老配置有两个开关（卡内按钮 / 悬浮按钮）：任一开着就还留着入口，放哪儿由首页自己判断。
    expect(normalizeThemeSettings({}).showCostSummary).toBe(true);
    expect(
      normalizeThemeSettings({
        showCostSummary: false,
        showCostSummaryFloatingButton: true,
      } as never).showCostSummary,
    ).toBe(true);
    expect(
      normalizeThemeSettings({
        showCostSummary: false,
        showCostSummaryFloatingButton: false,
      } as never).showCostSummary,
    ).toBe(false);
  });

  it("clamps the renewal reminder window and treats 0 as off", () => {
    expect(normalizeThemeSettings({}).renewalReminderDays).toBe(7);
    expect(normalizeThemeSettings({ renewalReminderDays: 0 } as never).renewalReminderDays).toBe(0);
    expect(normalizeThemeSettings({ renewalReminderDays: 999 } as never).renewalReminderDays).toBe(60);
    expect(normalizeThemeSettings({ renewalReminderDays: -3 } as never).renewalReminderDays).toBe(0);
    // 写坏了回到默认，而不是 0（0 等于悄悄关掉提醒）。
    expect(normalizeThemeSettings({ renewalReminderDays: "later" } as never).renewalReminderDays).toBe(7);
  });

  it("keeps the homepage default group only when it is a non-empty string", () => {
    expect(normalizeThemeSettings({}).homeDefaultGroup).toBe("");
    expect(normalizeThemeSettings({ homeDefaultGroup: " 生产 " } as never).homeDefaultGroup).toBe("生产");
    expect(normalizeThemeSettings({ homeDefaultGroup: 12 } as never).homeDefaultGroup).toBe("");
  });

  it("counts overview traffic since boot unless the cycle scope is chosen", () => {
    const scope = (settings: Record<string, unknown>) =>
      normalizeThemeSettings(settings as never).overviewTrafficScope;
    expect(scope({})).toBe("boot");
    expect(scope({ overviewTrafficScope: "cycle" })).toBe("cycle");
    expect(scope({ overviewTrafficScope: "别的" })).toBe("boot");
  });

  it("puts offline nodes last unless asked otherwise", () => {
    const position = (settings: Record<string, unknown>) =>
      normalizeThemeSettings(settings as never).offlineNodesPosition;
    expect(position({})).toBe("last");
    expect(position({ offlineNodesPosition: "keep" })).toBe("keep");
    expect(position({ offlineNodesPosition: "别的" })).toBe("last");
    // v1.2.24 及以前的布尔键：没有新键时折算，有新键时以新键为准。
    expect(position({ offlineNodesFirst: true })).toBe("first");
    expect(position({ offlineNodesFirst: true, offlineNodesPosition: "last" })).toBe("last");
  });

  it("parses hiddenNodes from a delimited string and dedupes", () => {
    expect(normalizeThemeSettings({}).hiddenNodes).toEqual([]);
    expect(
      normalizeThemeSettings({ hiddenNodes: "节点A, 节点A\nuuid-1；节点B" } as never).hiddenNodes,
    ).toEqual(["节点A", "uuid-1", "节点B"]);
  });

  it("round-trips its own output, so the copied JSON can be pasted into theme_options", () => {
    // 设置页的「复制配置 JSON」导出的就是这份快照，站长粘进后台后主题会再归一化一次读回来；
    // 不幂等的话，同步一次配置就会悄悄漂移。
    const snapshot = normalizeThemeSettings({
      defaultAppearance: "dark",
      desktopNodeViewMode: "compact",
      enableHomepageMultiPing: true,
      homepageMultiPingTaskIds: [1, 2, 3],
      hiddenNodes: "节点A, 节点B",
      surfaceOpacity: 0.72,
    } as never);
    const pasted = normalizeThemeSettings(JSON.parse(JSON.stringify(snapshot)) as never);

    expect(pasted).toEqual(snapshot);
  });

  it("每一个布尔设置都要能被 JSON 覆盖：漏接一个，「复制配置 JSON」就同步不过去", () => {
    // 这条是结构性护栏，不是某个设置的用例。加新设置时容易只写了类型、默认值和设置页开关，
    // 忘了在 normalizeThemeSettings 里读它 —— TS 查不出来（默认值把字段填上了），
    // 表现是：本机点得动，导出的 JSON 里也有这个键，粘到后台却永远是默认值。
    const missed: string[] = [];
    for (const [key, value] of Object.entries(DEFAULT_THEME_SETTINGS)) {
      if (typeof value !== "boolean") continue;
      const flipped = normalizeThemeSettings({ [key]: !value } as never) as unknown as Record<
        string,
        unknown
      >;
      if (flipped[key] !== !value) missed.push(key);
    }

    expect(missed).toEqual([]);
  });

  it("defaults 卡片显示价格 to on and honours an explicit false", () => {
    expect(normalizeThemeSettings(null).showCardPrice).toBe(true);
    expect(normalizeThemeSettings({ showCardPrice: false } as never).showCardPrice).toBe(false);
  });
});
