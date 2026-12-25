"use client";

import { useEffect, useRef } from "react";
import * as echarts from "echarts";

interface EChartsBoxProps {
  option: echarts.EChartsCoreOption;
  className?: string;
}

export function EChartsBox({ option, className = "h-64 w-full" }: EChartsBoxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  // 仅在挂载时初始化实例与 ResizeObserver，卸载时释放，避免重渲染反复销毁重建
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const instance = echarts.init(el);
    chartRef.current = instance;

    const observer = new ResizeObserver(() => {
      instance.resize();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      instance.dispose();
      chartRef.current = null;
    };
  }, []);

  // 配置变更时仅做增量 setOption 更新
  useEffect(() => {
    chartRef.current?.setOption(option, { notMerge: true });
  }, [option]);

  return <div ref={containerRef} className={className} />;
}
