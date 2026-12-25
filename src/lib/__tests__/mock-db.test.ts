import { describe, expect, it } from "vitest";
import { getOrdersStore, getRegionMetrics } from "../mock-db";

describe("mock-db 核心数据聚合", () => {
  it("应初始化 10,000 条订单记录", () => {
    const orders = getOrdersStore();
    expect(orders.length).toBe(10000);
    expect(orders[0].orderNo).toMatch(/^ORD-2026-/);
  });

  it("应正确按 4 个区域聚合订单与异常率", () => {
    const metrics = getRegionMetrics();
    expect(metrics).toHaveLength(4);
    const total = metrics.reduce((acc, item) => acc + item.totalCount, 0);
    expect(total).toBe(10000);
    for (const item of metrics) {
      expect(item.abnormalRate).toBeGreaterThanOrEqual(0);
      expect(item.abnormalRate).toBeLessThanOrEqual(100);
    }
  });
});
