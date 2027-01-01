import { t } from "@/i18n";

// 与后端 computeUsedByType 保持一致，空或未知类型按 max 处理。
export interface TrafficDisplay {
  fraction: number;
  color: string;
  remainingLabel: string;
  detail: string;
  /** 悬停提示：已用 / 总量 / 剩余，下一行写已用量怎么算（原来是「流量阈值 · 仅上行」，像在介绍两项指标）。 */
  tooltip: string;
}

function nonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * 按节点的 `traffic_limit_type` 从累计上/下行总量算出已用流量。默认(空/未知)为 "max",与后端一致。
 */
export function computeTrafficUsed(
  type: string | null | undefined,
  up: number,
  down: number,
): number {
  const safeUp = nonNegative(up);
  const safeDown = nonNegative(down);
  switch ((type ?? "").trim().toLowerCase()) {
    case "up":
      return safeUp;
    case "down":
      return safeDown;
    case "sum":
      return safeUp + safeDown;
    case "min":
      return Math.min(safeUp, safeDown);
    case "max":
    default:
      return Math.max(safeUp, safeDown);
  }
}

/** 顶部总览的流量口径：开机以来的网卡计数（重启归零），或本计费周期的已用量。 */
export const OVERVIEW_TRAFFIC_SCOPES = ["boot", "cycle"] as const;
export type OverviewTrafficScope = (typeof OVERVIEW_TRAFFIC_SCOPES)[number];

interface OverviewTrafficSource {
  trafficUp: number;
  trafficDown: number;
  trafficUpMonthly: number;
  trafficDownMonthly: number;
  trafficUsed: number;
}

/**
 * 顶部总览的流量合计。`cycle` 的总数是各卡片「已用」之和；节点按「取较大的一边」等规则计费时，
 * 它不等于出站 + 入站，所以总数单独累加，不能拿两个方向相加。
 */
export function sumOverviewTraffic(
  nodes: readonly OverviewTrafficSource[],
  scope: OverviewTrafficScope,
): { total: number; up: number; down: number } {
  let total = 0;
  let up = 0;
  let down = 0;
  for (const node of nodes) {
    const cycle = scope === "cycle";
    const nodeUp = cycle ? node.trafficUpMonthly : node.trafficUp;
    const nodeDown = cycle ? node.trafficDownMonthly : node.trafficDown;
    up += nodeUp;
    down += nodeDown;
    total += cycle ? node.trafficUsed : nodeUp + nodeDown;
  }
  return { total, up, down };
}

interface TrafficUsage {
  used: number;
  limit: number;
  unlimited: boolean;
  remaining: number;
  fraction: number;
}

// 首页卡片与实例详情共用同一归约口径。
export function resolveTrafficUsage(
  type: string | null | undefined,
  up: number,
  down: number,
  limit: number,
): TrafficUsage {
  const used = computeTrafficUsed(type, up, down);
  const unlimited = !(limit > 0);
  const remaining = unlimited ? 0 : Math.max(0, limit - used);
  const fraction = unlimited ? 0 : Math.max(0, Math.min(1, used / limit));
  return { used, limit, unlimited, remaining, fraction };
}

/** 已用量的计算方式，一句话说清（悬停提示的第二行）。 */
export function trafficTypeLabel(type: string | null | undefined): string {
  switch ((type ?? "").trim().toLowerCase()) {
    case "up":
      return t("trafficType.up");
    case "down":
      return t("trafficType.down");
    case "sum":
      return t("trafficType.sum");
    case "min":
      return t("trafficType.min");
    case "max":
    default:
      return t("trafficType.max");
  }
}
