import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AI_TOOLS, executeAiTool, getAiRuntimeInfo, isOpenAIConfigured } from "../ai-tools";

describe("ai-tools 工具定义与执行器", () => {
  const originalProvider = process.env.AI_PROVIDER;
  const originalKey = process.env.OPENAI_API_KEY;
  const originalModel = process.env.OPENAI_MODEL;
  const originalDbUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    delete process.env.DATABASE_URL;
    delete process.env.AI_PROVIDER;
    delete process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_MODEL;
  });

  afterEach(() => {
    if (originalProvider === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = originalProvider;

    if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = originalKey;

    if (originalModel === undefined) delete process.env.OPENAI_MODEL;
    else process.env.OPENAI_MODEL = originalModel;

    if (originalDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDbUrl;
  });

  it("应正确检测 AI_PROVIDER 与 OPENAI_API_KEY 配置状态", () => {
    expect(isOpenAIConfigured()).toBe(false);
    expect(getAiRuntimeInfo().provider).toBe("mock");

    process.env.AI_PROVIDER = "openai";
    expect(isOpenAIConfigured()).toBe(false);

    process.env.OPENAI_API_KEY = "sk-test-demo";
    process.env.OPENAI_MODEL = "deepseek-chat";
    expect(isOpenAIConfigured()).toBe(true);
    expect(getAiRuntimeInfo()).toEqual({ provider: "openai", model: "deepseek-chat" });
  });

  it("应导出 3 个核心业务工具并正确执行返回 Generative UI 产物", async () => {
    expect(AI_TOOLS).toHaveLength(3);

    const metricsRes = await executeAiTool("query_region_metrics", {});
    expect(metricsRes.artifact?.type).toBe("region_chart");

    const ordersRes = await executeAiTool("query_abnormal_orders", { region: "华东", limit: 3 });
    expect(ordersRes.artifact?.type).toBe("order_table");
    if (ordersRes.artifact?.type === "order_table") {
      expect(ordersRes.artifact.orders).toHaveLength(3);
      expect(ordersRes.artifact.orders.every((o) => o.region === "华东")).toBe(true);
    }

    const draftRes = await executeAiTool("draft_approval", {
      title: "华东异常退赔",
      reason: "配送超时专项补偿",
      amount: 688.5,
      orderNo: "ORD-2026-100002",
    });
    expect(draftRes.artifact?.type).toBe("approval_draft");
  });
});
