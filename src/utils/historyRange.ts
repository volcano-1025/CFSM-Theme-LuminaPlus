import { t } from "@/i18n";

interface HistoryRangeMeta {
  rangeStartMs?: number;
  rangeEndMs?: number;
  intervalSeconds?: number;
}

type HistoryTimeValue = string | number;

function finitePositive(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function historyTimeMs(value: HistoryTimeValue) {
  if (typeof value === "number") {
    return value > 1_000_000_000_000 ? value : value * 1000;
  }
  return Date.parse(value);
}

/** 从旧记录接口的时间戳推导典型采样周期，供覆盖率和断点判断补齐边缘区间。 */
export function inferHistoryIntervalSeconds(
  records: Array<{ time: HistoryTimeValue }>,
) {
  const times = Array.from(
    new Set(
      records
        .map((record) => historyTimeMs(record.time))
        .filter((time) => Number.isFinite(time) && time > 0),
    ),
  ).sort((left, right) => left - right);
  const intervals: number[] = [];
  for (let index = 1; index < times.length; index += 1) {
    const seconds = (times[index] - times[index - 1]) / 1000;
    if (seconds > 0) intervals.push(seconds);
  }
  if (intervals.length === 0) return undefined;
  intervals.sort((left, right) => left - right);
  return intervals[Math.floor(intervals.length / 2)];
}

export function historyChartRangeSeconds(
  meta: HistoryRangeMeta | null | undefined,
): [number, number] | null {
  if (!finitePositive(meta?.rangeStartMs) || !finitePositive(meta?.rangeEndMs)) return null;
  const start = (meta?.rangeStartMs ?? 0) / 1000;
  const end = (meta?.rangeEndMs ?? 0) / 1000;
  return end > start ? [start, end] : null;
}

/**
 * 首尾样本离横轴边缘不超过几个常规点距时，算「样本没正好落在边缘上」而不是缺数据。3：站长站点各档位首尾离边缘
 * 实测最多 0.9 格（2026-11-30），6 小时起后端缓存 5~15 分钟再加最多约 2 格。丢包色带铺边用的也是它。
 */
export const EDGE_FILL_CELLS = 3;

/** 升序时间戳的常规点距。取偏小的那个中位数：只有两三个间隔、其中一个是断档时，别让断档本身成了「常规点距」。 */
export function typicalSpacing(times: readonly number[]): number {
  const gaps: number[] = [];
  for (let index = 1; index < times.length; index += 1) {
    const gap = times[index] - times[index - 1];
    if (gap > 0) gaps.push(gap);
  }
  gaps.sort((left, right) => left - right);
  return gaps[Math.floor((gaps.length - 1) / 2)] ?? 0;
}

/**
 * 横轴左端收到第一个样本上：区间从「取数时刻往前整 N 小时」算起，第一个样本总要晚一点，折线左边就空一截
 * （站长 2027-01-01 截图）。离得远是真没数据（新节点、掉过线），照旧留空。
 */
export function snapRangeStart(
  range: [number, number] | null,
  times: readonly number[],
): [number, number] | null {
  const first = times[0];
  if (!range || first == null || first <= range[0] || first >= range[1]) return range;
  return first - range[0] <= typicalSpacing(times) * EDGE_FILL_CELLS ? [first, range[1]] : range;
}

function formatDuration(ms: number) {
  const hours = ms / (60 * 60 * 1000);
  if (hours >= 24) {
    const days = hours / 24;
    return t("duration.days", { n: Number(days.toFixed(1)) });
  }
  if (hours >= 1) {
    return t("duration.hours", { n: Number(hours.toFixed(1)) });
  }
  const minutes = Math.max(1, Math.round(ms / 60_000));
  return t("duration.minutes", { n: minutes });
}

export function historyCoverageLabel(
  meta: HistoryRangeMeta | null | undefined,
  actualStartSeconds: number | null | undefined,
  actualEndSeconds: number | null | undefined,
) {
  const range = historyChartRangeSeconds(meta);
  if (!range || !finitePositive(actualStartSeconds) || !finitePositive(actualEndSeconds)) {
    return null;
  }
  if ((actualEndSeconds ?? 0) < (actualStartSeconds ?? 0)) return null;

  const requestedMs = (range[1] - range[0]) * 1000;
  const intervalMs = Math.max(0, meta?.intervalSeconds ?? 0) * 1000;
  const actualMs = Math.min(
    requestedMs,
    Math.max(intervalMs, ((actualEndSeconds ?? 0) - (actualStartSeconds ?? 0)) * 1000 + intervalMs),
  );
  const ratio = requestedMs > 0 ? actualMs / requestedMs : 0;
  return ratio >= 0.98
    ? t("coverage.full", { duration: formatDuration(requestedMs) })
    : t("coverage.partial", {
        actual: formatDuration(actualMs),
        requested: formatDuration(requestedMs),
      });
}
