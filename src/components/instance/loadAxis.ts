import { useCallback, useEffect, useRef, useState } from "react";

export type LoadAxisKind = "percent" | "network" | "byteRate" | "count" | "integer";

/** 百分比、负载、计数：最宽的「0.025%」约 44 像素，加 5 像素间隙。 */
const COMPACT_AXIS_SIZE = 50;
/** 网速、磁盘 IO：「100.0 Mbps」约 66 像素，加 5 像素间隙。 */
const WIDE_AXIS_SIZE = 72;

/**
 * 每一列的纵轴宽度：同一列里有网速 / 磁盘 IO 就用宽的，否则用窄的。
 *
 * 上下两张图的绘图区左边要对齐（站长 2026-10-14），所以按列给、不按图给；但八张图全用最宽的那个，
 * 「3%」这种短刻度左边会空出一大块（站长 2027-01-01），所以也不全站共用一个。
 */
export function loadAxisSizes(kinds: readonly LoadAxisKind[], columns: number): number[] {
  const sizes = Array.from({ length: Math.max(1, columns) }, () => COMPACT_AXIS_SIZE);
  kinds.forEach((kind, index) => {
    if (kind === "network" || kind === "byteRate") sizes[index % sizes.length] = WIDE_AXIS_SIZE;
  });
  return sizes;
}

/** 网格当前排成几列。直接读布局结果，断点只在 CSS 里写一遍。 */
export function useGridColumns() {
  const [columns, setColumns] = useState(1);
  const observerRef = useRef<ResizeObserver | null>(null);

  const gridRef = useCallback((node: HTMLDivElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    if (!node) return;
    const measure = () => {
      const tracks = getComputedStyle(node).gridTemplateColumns.split(" ").filter(Boolean);
      setColumns(Math.max(1, tracks.length));
    };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      observerRef.current = new ResizeObserver(measure);
      observerRef.current.observe(node);
    }
  }, []);

  useEffect(() => () => observerRef.current?.disconnect(), []);

  return { gridRef, columns };
}
