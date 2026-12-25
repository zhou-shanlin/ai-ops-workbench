import type { ChatCompletionTool } from "openai/resources/chat/completions";
import {
  getRegionMetricsData,
  getTotalOrderCount,
  listTopAbnormalOrders,
  type RegionMetric,
} from "./data-service";
import type { OrderRecord } from "./mock-db";

export interface ApprovalDraftPayload {
  title: string;
  reason: string;
  amount: number;
  orderNo: string;
}

export type GenerativeUiArtifact =
  | { type: "region_chart"; title: string; metrics: RegionMetric[] }
  | { type: "order_table"; title: string; orders: OrderRecord[] }
  | { type: "approval_draft"; draft: ApprovalDraftPayload };

export interface ToolExecutionResult {
  artifact?: GenerativeUiArtifact;
  toolOutput: unknown;
}

export function isOpenAIConfigured(): boolean {
  return (
    process.env.AI_PROVIDER?.trim().toLowerCase() === "openai" &&
    Boolean(process.env.OPENAI_API_KEY?.trim())
  );
}

export function getAiRuntimeInfo(): { provider: "openai" | "mock"; model: string } {
  if (isOpenAIConfigured()) {
    return {
      provider: "openai",
      model: process.env.OPENAI_MODEL?.trim() || "deepseek-chat",
    };
  }
  return { provider: "mock", model: "mock-copilot" };
}

export const AI_TOOLS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "query_region_metrics",
      description: "查询华南、华东、华北、西南四大区的总订单量、异常订单数、异常率与交易总额，并自动渲染区域对比柱状图。",
      parameters: {
        type: "object",
        properties: {},
      },
    },
  },
  {
    type: "function",
    function: {
      name: "query_abnormal_orders",
      description: "查询指定大区金额最高的异常订单明细，并自动渲染异常订单表格。",
      parameters: {
        type: "object",
        properties: {
          region: {
            type: "string",
            enum: ["ALL", "华南", "华东", "华北", "西南"],
            description: "目标大区名称；查全区传 ALL",
          },
          limit: {
            type: "number",
            description: "返回订单条数，默认 5，范围 1~10",
          },
        },
        required: ["region"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "draft_approval",
      description:
        "生成一张可人工核对后提交的退款/赔付审批单草稿卡片（Human-in-the-loop）。当用户要求起草审批、退款、赔付或处理异常订单时调用。",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "审批单标题，简明概括区域与事项" },
          reason: { type: "string", description: "审批原因与数据依据" },
          amount: { type: "number", description: "申请赔付或退款总金额（元），必须大于 0" },
          orderNo: { type: "string", description: "主要关联订单号，例如 ORD-2026-100001" },
        },
        required: ["title", "reason", "amount", "orderNo"],
      },
    },
  },
];

export function getToolStatusLabel(name: string, args: Record<string, unknown>): string {
  if (name === "query_region_metrics") {
    return "AI 正在调用 query_region_metrics 聚合全区订单分布...";
  }
  if (name === "query_abnormal_orders") {
    const region = typeof args.region === "string" && args.region !== "ALL" ? `${args.region}区` : "全区";
    return `AI 正在调用 query_abnormal_orders 检索 ${region}异常订单明细...`;
  }
  if (name === "draft_approval") {
    return "AI 正在调用 draft_approval 生成可编辑审批单草稿...";
  }
  return `AI 正在调用工具 ${name}...`;
}

export async function executeAiTool(
  name: string,
  args: Record<string, unknown>,
): Promise<ToolExecutionResult> {
  if (name === "query_region_metrics") {
    const [metrics, totalOrders] = await Promise.all([
      getRegionMetricsData(),
      getTotalOrderCount(),
    ]);
    return {
      artifact: {
        type: "region_chart",
        title: "各区域订单量与异常订单对比",
        metrics,
      },
      toolOutput: { totalOrders, metrics },
    };
  }

  if (name === "query_abnormal_orders") {
    const validRegions = ["ALL", "华南", "华东", "华北", "西南"];
    const region =
      typeof args.region === "string" && validRegions.includes(args.region)
        ? args.region
        : "ALL";
    const rawLimit = Number(args.limit);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.round(rawLimit), 1), 10) : 5;
    const orders = await listTopAbnormalOrders(region, limit);
    const totalAmount = Number(orders.reduce((sum, o) => sum + o.amount, 0).toFixed(2));
    const regionLabel = region === "ALL" ? "全区" : `${region}区`;

    return {
      artifact: {
        type: "order_table",
        title: `${regionLabel}高优先级异常订单（前 ${orders.length} 笔）`,
        orders,
      },
      toolOutput: { region, count: orders.length, totalAmount, orders },
    };
  }

  if (name === "draft_approval") {
    const amount = Number(args.amount);
    const draft: ApprovalDraftPayload = {
      title: String(args.title || "异常订单专项退款审批"),
      reason: String(args.reason || "根据异常订单巡检结果发起专项退赔审批。"),
      amount: Number.isFinite(amount) && amount > 0 ? Number(amount.toFixed(2)) : 500,
      orderNo: String(args.orderNo || "ORD-2026-100001"),
    };

    return {
      artifact: {
        type: "approval_draft",
        draft,
      },
      toolOutput: { status: "draft_ready_for_human_review", draft },
    };
  }

  return {
    toolOutput: { error: `未知工具: ${name}` },
  };
}
