import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createApproval,
  getDataSource,
  getRegionMetricsData,
  listApprovals,
  listOrders,
  updateApprovalStatus,
  updateOrderStatus,
} from "../data-service";
import { isDatabaseConfigured } from "../prisma";

describe("data-service 自动降级与读写能力", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });

  afterEach(() => {
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  it("未配置或使用示例占位符 DATABASE_URL 时应自动降级到 mock", () => {
    expect(isDatabaseConfigured()).toBe(false);
    expect(getDataSource()).toBe("mock");

    process.env.DATABASE_URL = "postgresql://USER:PASSWORD@HOST:5432/DBNAME?sslmode=require";
    expect(isDatabaseConfigured()).toBe(false);

    process.env.DATABASE_URL = "postgresql://demo:secret@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require";
    expect(isDatabaseConfigured()).toBe(true);
    expect(getDataSource()).toBe("postgres");
  });

  it("降级模式下应正常完成订单筛选与状态更新", async () => {
    const filtered = await listOrders({ region: "华南", status: "ABNORMAL" });
    expect(filtered.total).toBeGreaterThan(0);
    expect(filtered.items.every((o) => o.region === "华南" && o.status === "ABNORMAL")).toBe(true);

    const target = filtered.items[0];
    const updated = await updateOrderStatus(target.id, "RESOLVED");
    expect(updated?.status).toBe("RESOLVED");

    const missing = await updateOrderStatus("non_existent_id", "NORMAL");
    expect(missing).toBeNull();
  });

  it("降级模式下应正常完成区域聚合与审批流转", async () => {
    const metrics = await getRegionMetricsData();
    expect(metrics).toHaveLength(4);

    const created = await createApproval({
      title: "单元测试赔付申请",
      reason: "验证统一数据层审批创建与状态更新链路",
      amount: 199.5,
      orderNo: "ORD-2026-100001",
      createdBy: "Vitest",
    });
    expect(created.status).toBe("PENDING");

    const list = await listApprovals();
    expect(list.some((item) => item.id === created.id)).toBe(true);

    const approved = await updateApprovalStatus(created.id, "APPROVED");
    expect(approved?.status).toBe("APPROVED");
  });
});
