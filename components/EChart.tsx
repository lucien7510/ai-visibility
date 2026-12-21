"use client";

import { useEffect, useRef } from "react";

type Props = {
  option: Record<string, unknown>;
  height?: number | string;
  className?: string;
};

export default function EChart({ option, height = 260, className }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<any>(null);

  useEffect(() => {
    let dead = false;
    let ro: ResizeObserver | null = null;
    import("echarts").then((m) => {
      if (dead || !el.current) return;
      chart.current = m.init(el.current, undefined, { renderer: "canvas" });
      chart.current.setOption(option);
      // 卡片高度随相邻内容变化（或容器尺寸变化）时自动重绘，保证图表铺满卡片
      if (typeof ResizeObserver !== "undefined") {
        ro = new ResizeObserver(() => chart.current?.resize());
        ro.observe(el.current);
      }
    });
    const onResize = () => chart.current?.resize();
    window.addEventListener("resize", onResize);
    return () => {
      dead = true;
      window.removeEventListener("resize", onResize);
      ro?.disconnect();
      ro = null;
      chart.current?.dispose();
      chart.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (chart.current) chart.current.setOption(option, true);
  }, [option]);

  // 容器高度变化（如核心指标 ± 缩放）时同步重绘尺寸
  useEffect(() => {
    if (chart.current) chart.current.resize();
  }, [height]);

  return <div ref={el} style={{ height, width: "100%" }} className={`echart ${className ?? ""}`} />;}
