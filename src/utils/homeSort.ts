import { compareText, t } from "@/i18n";
import type { HomeNodeSummary } from "@/services/wsStore";

// 首页临时排序；默认使用后端 weight，离线节点放哪儿由设置决定（缺省置底）。

export type HomeSortField = "default" | "name" | "speed" | "traffic" | "price";
export type HomeSortDirection = "asc" | "desc";

export const HOME_SORT_FIELDS: readonly HomeSortField[] = [
  "default",
  "name",
  "speed",
  "traffic",
  "price",
];

export function homeSortFieldLabel(field: HomeSortField): string {
  return t(`homeSort.${field}`);
}

/** 首页排序按钮上显示的短名：和分组栏同一行，西语「Predeterminado」这种长词在手机上会把分组栏挤得要横滑。展开的选项里仍用全名。 */
export function homeSortFieldShortLabel(field: HomeSortField): string {
  return t(`homeSort.short.${field}`);
}

// 每个维度的自然默认方向:文本升序(A→Z),数值降序(高的在前)。
export const HOME_SORT_NATURAL_DIRECTION: Record<HomeSortField, HomeSortDirection> = {
  default: "asc",
  name: "asc",
  speed: "desc",
  traffic: "desc",
  price: "desc",
};

export function isHomeSortField(value: unknown): value is HomeSortField {
  return typeof value === "string" && (HOME_SORT_FIELDS as readonly string[]).includes(value);
}

export function isHomeSortDirection(value: unknown): value is HomeSortDirection {
  return value === "asc" || value === "desc";
}

/** 离线节点放哪儿：排在最后 / 排在最前 / 保持原位（和在线节点按同一套规则排，上下线不跳位置）。 */
export type OfflinePosition = "last" | "first" | "keep";

export const OFFLINE_POSITIONS: readonly OfflinePosition[] = ["last", "first", "keep"];

export function isOfflinePosition(value: unknown): value is OfflinePosition {
  return typeof value === "string" && (OFFLINE_POSITIONS as readonly string[]).includes(value);
}

// 速率排序使用 0.5/0.3 MB/s 进出滞回门，避免节点反复换位。
export const HOME_SPEED_ENTER_BPS = 0.5 * 1024 * 1024;
export const HOME_SPEED_EXIT_BPS = 0.3 * 1024 * 1024;
export const HOME_SPEED_SAMPLE_WINDOW = 3;
export const HOME_SPEED_RESORT_INTERVAL_MS = 5000;

export interface HomeSortContext {
  /** uuid → 展示名(摘要里没有 name,需由 allMeta 注入)。 */
  nameByUuid: Map<string, string>;
  /** uuid → 近 3 样本平均总速率(字节/秒),仅「实时网速」维度用。 */
  speedAvgByUuid: Map<string, number>;
  /** uuid → 月化价格(CNY),无价格为 null,仅「价格」维度用。 */
  priceByUuid: Map<string, number | null>;
  /** 通过滞回门、当前算「活跃」的节点集合,仅「实时网速」维度用。 */
  speedActive: Set<string>;
  /** 离线节点放哪儿（设置项 offlineNodesPosition）；缺省置底。 */
  offlinePosition?: OfflinePosition;
}

// 0=参与排序，1=无有效排序值，2=离线；后两段按 weight 排列。
// 离线置顶时给 -1：排在所有在线节点之前，段内仍按 weight。
// 保持原位时不看在线状态；按实时网速排时离线节点没有网速，自然落在「不活跃」那一段。
function segmentOf(
  node: HomeNodeSummary,
  field: HomeSortField,
  ctx: HomeSortContext,
): -1 | 0 | 1 | 2 {
  if (node.online === false && ctx.offlinePosition !== "keep") {
    return ctx.offlinePosition === "first" ? -1 : 2;
  }
  if (field === "speed") return ctx.speedActive.has(node.uuid) ? 0 : 1;
  if (field === "price") return ctx.priceByUuid.get(node.uuid) != null ? 0 : 1;
  return 0;
}

function primaryValue(
  node: HomeNodeSummary,
  field: HomeSortField,
  ctx: HomeSortContext,
): number | string {
  switch (field) {
    case "name":
      return ctx.nameByUuid.get(node.uuid) ?? node.uuid;
    case "speed":
      return ctx.speedAvgByUuid.get(node.uuid) ?? 0;
    case "traffic":
      return (node.trafficUp || 0) + (node.trafficDown || 0);
    case "price":
      return ctx.priceByUuid.get(node.uuid) ?? 0;
    case "default":
    default:
      return node.weight;
  }
}

/** 三段式稳定排序，实时速率状态由调用方注入。 */
export function sortHomeNodes(
  nodes: HomeNodeSummary[],
  field: HomeSortField,
  direction: HomeSortDirection,
  ctx: HomeSortContext,
): HomeNodeSummary[] {
  const factor = direction === "asc" ? 1 : -1;
  // 预计算比较键，避免 comparator 重复查 Map。
  return nodes
    .map((node) => ({
      node,
      segment: segmentOf(node, field, ctx),
      primary: primaryValue(node, field, ctx),
      weight: node.weight,
      uuid: node.uuid,
    }))
    .sort((a, b) => {
      if (a.segment !== b.segment) return a.segment - b.segment;

      if (a.segment === 0) {
        const cmp =
          typeof a.primary === "string" || typeof b.primary === "string"
            ? compareText(String(a.primary), String(b.primary))
            : a.primary - b.primary;
        if (cmp !== 0) return cmp * factor;
      }

      // 兜底键不受方向影响，保持顺序稳定。
      if (a.weight !== b.weight) return a.weight - b.weight;
      return a.uuid.localeCompare(b.uuid);
    })
    .map((entry) => entry.node);
}

/** 恢复冻结顺序，同时让新离线节点立即沉底（或按设置置顶 / 留在原位）。 */
export function reconcileSpeedOrder(
  nodes: HomeNodeSummary[],
  frozenUuids: string[],
  offlinePosition: OfflinePosition = "last",
): HomeNodeSummary[] {
  const byUuid = new Map(nodes.map((node) => [node.uuid, node] as const));
  const online: HomeNodeSummary[] = [];
  const offline: HomeNodeSummary[] = [];
  const used = new Set<string>();
  const place = (node: HomeNodeSummary) => {
    (node.online === false && offlinePosition !== "keep" ? offline : online).push(node);
    used.add(node.uuid);
  };
  for (const uuid of frozenUuids) {
    const node = byUuid.get(uuid);
    if (node) place(node);
  }
  for (const node of nodes) {
    if (!used.has(node.uuid)) place(node);
  }
  return offlinePosition === "first" ? [...offline, ...online] : [...online, ...offline];
}
