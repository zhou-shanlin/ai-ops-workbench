import { NextRequest } from "next/server";
import OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { z } from "zod";
import {
  AI_TOOLS,
  executeAiTool,
  getAiRuntimeInfo,
  getToolStatusLabel,
  isOpenAIConfigured,
  type GenerativeUiArtifact,
} from "@/lib/ai-tools";
import { getCurrentUser } from "@/lib/auth";
import { appendChatMessage, createChatSession, getChatSessionDetail } from "@/lib/chat-store";
import {
  getDataSource,
  getRegionMetricsData,
  getTotalOrderCount,
  listTopAbnormalOrders,
} from "@/lib/data-service";
import { checkSlidingWindowRateLimit } from "@/lib/rate-limit";

const chatRequestSchema = z.object({
  prompt: z.string().min(1).max(2000),
  sessionId: z.string().min(1).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
      }),
    )
    .max(10)
    .optional(),
});

const SYSTEM_PROMPT = `你是企业 SaaS 运营分析 Copilot，负责协助运营与管理员排查订单异常并起草退款/赔付审批。
规则：
1. 必须优先调用工具查询真实数据库数据，禁止编造订单号、数量或金额。
2. 当用户询问整体趋势或区域分布时，调用 query_region_metrics；需要具体异常明细时，调用 query_abnormal_orders。
3. 当用户提到审批、退款、赔付、起草或处理建议时，基于查到的真实数据调用 draft_approval 生成人工核对草稿（Human-in-the-loop）。
4. 工具调用完成后，用简洁清晰的中文给出结论与行动建议，不需要重复打印完整的 JSON 或表格。`;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function sseChunk(event: string, data: unknown) {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

type SendFn = (event: string, data: unknown) => void;

interface StreamMetricsCollector {
  toolCalls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

async function runOpenAiStream(
  prompt: string,
  history: Array<{ role: "user" | "assistant"; content: string }>,
  send: SendFn,
  signal: AbortSignal,
  metrics: StreamMetricsCollector,
) {
  const client = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_BASE_URL || "https://api.deepseek.com/v1",
  });
  const model = process.env.OPENAI_MODEL?.trim() || "deepseek-chat";

  const messages: ChatCompletionMessageParam[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history.slice(-6).map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: prompt },
  ];

  const MAX_TOOL_ROUNDS = 4;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    if (signal.aborted) return;

    const completion = await client.chat.completions.create(
      {
        model,
        messages,
        tools: AI_TOOLS,
        tool_choice: "auto",
        stream: true,
        stream_options: { include_usage: true },
      },
      { signal },
    );

    let assistantText = "";
    const toolCallMap = new Map<number, { id: string; name: string; arguments: string }>();

    for await (const chunk of completion) {
      if (signal.aborted) return;

      if (chunk.usage) {
        metrics.promptTokens += chunk.usage.prompt_tokens ?? 0;
        metrics.completionTokens += chunk.usage.completion_tokens ?? 0;
        metrics.totalTokens += chunk.usage.total_tokens ?? 0;
      }

      const delta = chunk.choices[0]?.delta;
      if (!delta) continue;

      if (delta.content) {
        assistantText += delta.content;
        send("text_delta", { delta: delta.content });
      }

      if (delta.tool_calls) {
        for (const tc of delta.tool_calls) {
          const existing = toolCallMap.get(tc.index) ?? { id: "", name: "", arguments: "" };
          if (tc.id) existing.id = tc.id;
          if (tc.function?.name) existing.name += tc.function.name;
          if (tc.function?.arguments) existing.arguments += tc.function.arguments;
          toolCallMap.set(tc.index, existing);
        }
      }
    }

    const toolCalls = Array.from(toolCallMap.values());
    if (toolCalls.length === 0) {
      return;
    }

    messages.push({
      role: "assistant",
      content: assistantText || null,
      tool_calls: toolCalls.map((tc) => ({
        id: tc.id,
        type: "function",
        function: { name: tc.name, arguments: tc.arguments || "{}" },
      })),
    });

    for (const tc of toolCalls) {
      if (signal.aborted) return;
      metrics.toolCalls += 1;

      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = tc.arguments ? JSON.parse(tc.arguments) : {};
      } catch {
        parsedArgs = {};
      }

      send("tool_status", {
        tool: tc.name,
        label: getToolStatusLabel(tc.name, parsedArgs),
      });

      const result = await executeAiTool(tc.name, parsedArgs);
      if (result.artifact) {
        send("tool_result", result.artifact);
      }

      messages.push({
        role: "tool",
        tool_call_id: tc.id,
        content: JSON.stringify(result.toolOutput),
      });
    }
  }
}

async function runMockStream(
  prompt: string,
  dataSource: "postgres" | "mock",
  send: SendFn,
  signal: AbortSignal,
  streamMetrics: StreamMetricsCollector,
) {
  const isBusinessQuery =
    /订单|异常|区域|大区|华南|华东|华北|西南|分析|统计|排查|审批|退款|赔付|起草|处理|图表|趋势|数据|商户/.test(
      prompt,
    );

  if (!isBusinessQuery) {
    const replyText =
      `你好！我是 AI Ops 运营分析助手（当前为 Mock 降级模式，数据直连 ${dataSource === "postgres" ? "Neon PostgreSQL" : "本地 Mock 库"}）。\n\n` +
      `你可以直接对我下达业务指令，例如：\n` +
      `- 「分析近 30 天华南区异常订单并起草退款审批」\n` +
      `- 「排查华东区异常订单分布与金额占比」\n` +
      `- 「统计全区异常订单并生成处理建议」\n\n` +
      `如需更自由的自然语言理解与多轮推理，可在 .env 中配置 OPENAI_API_KEY 并设置 AI_PROVIDER="openai"。`;

    for (const char of replyText) {
      if (signal.aborted) return;
      send("text_delta", { delta: char });
      await sleep(14);
    }
    return;
  }

  const targetRegion = ["华南", "华东", "华北", "西南"].find((r) => prompt.includes(r)) ?? "ALL";
  const regionLabel = targetRegion === "ALL" ? "全区" : `${targetRegion}区`;
  const wantsApproval = /审批|退款|赔付|起草|处理|补偿/.test(prompt);

  streamMetrics.toolCalls += 1;
  send("tool_status", {
    tool: "query_region_metrics",
    label: `正在检索各区域订单与异常分布（数据源：${dataSource === "postgres" ? "PostgreSQL" : "本地 Mock"}）...`,
  });

  const [metrics, totalOrders, regionOrders] = await Promise.all([
    getRegionMetricsData(),
    getTotalOrderCount(),
    listTopAbnormalOrders(targetRegion, 5),
  ]);

  if (dataSource === "mock") await sleep(250);

  send("tool_result", {
    type: "region_chart",
    title: "各区域订单量与异常订单对比",
    metrics,
  });

  if (dataSource === "mock") await sleep(200);
  streamMetrics.toolCalls += 1;
  send("tool_status", {
    tool: "query_abnormal_orders",
    label: `正在拉取 ${regionLabel} Top 5 异常订单明细...`,
  });
  if (dataSource === "mock") await sleep(250);

  send("tool_result", {
    type: "order_table",
    title: `${regionLabel}高优先级异常订单（前 5 笔）`,
    orders: regionOrders,
  });

  const totalAbnormalAmount = Number(
    regionOrders.reduce((sum, o) => sum + o.amount, 0).toFixed(2),
  );
  const totalAbnormalCount =
    targetRegion === "ALL"
      ? metrics.reduce((sum, m) => sum + m.abnormalCount, 0)
      : (metrics.find((m) => m.region === targetRegion)?.abnormalCount ?? 0);
  const abnormalRate =
    targetRegion === "ALL"
      ? totalOrders > 0
        ? Number(((totalAbnormalCount / totalOrders) * 100).toFixed(1))
        : 0
      : (metrics.find((m) => m.region === targetRegion)?.abnormalRate ?? 0);

  const summaryText =
    `已完成近 30 天全量 ${totalOrders.toLocaleString()} 笔订单诊断：\n` +
    `1. 当前 **${regionLabel}** 共有 ${totalAbnormalCount} 笔异常订单，异常占比 ${abnormalRate}%。\n` +
    `2. 上方已直接渲染各区域对比图表及 ${regionLabel}前 5 笔重点异常订单（合计涉及金额 ¥${totalAbnormalAmount}），主要问题集中在「配送超时」与「重复扣款」。\n` +
    (wantsApproval
      ? `3. 已为你自动起草赔付审批单草稿（Human-in-the-loop），请在下方核对金额与原因后点击确认提交。`
      : `3. 如需进一步发起退款/赔付审批，可直接回复「帮我起草${regionLabel}退款审批」。`);

  for (const char of summaryText) {
    if (signal.aborted) return;
    send("text_delta", { delta: char });
    await sleep(16);
  }

  if (wantsApproval) {
    streamMetrics.toolCalls += 1;
    await sleep(200);
    send("tool_result", {
      type: "approval_draft",
      draft: {
        title: `${regionLabel}异常订单专项退款审批`,
        reason: `AI 巡检发现 ${regionLabel}存在 ${regionOrders.length} 笔高优先级异常订单（含配送超时/重复扣款），建议快速原路退赔以降低客诉。`,
        amount: totalAbnormalAmount || 1280,
        orderNo: regionOrders[0]?.orderNo ?? "ORD-2026-100001",
      },
    });
  }
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return new Response(JSON.stringify({ error: "未登录" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const clientIp =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local";
  const rateLimit = checkSlidingWindowRateLimit(`${user.id}:${clientIp}`);
  if (!rateLimit.allowed) {
    return new Response(
      JSON.stringify({
        error: `请求过于频繁，请在 ${rateLimit.retryAfterSeconds} 秒后重试（每分钟上限 ${rateLimit.limit} 次）`,
        retryAfterSeconds: rateLimit.retryAfterSeconds,
      }),
      {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": String(rateLimit.retryAfterSeconds),
          "X-RateLimit-Limit": String(rateLimit.limit),
          "X-RateLimit-Remaining": "0",
        },
      },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return new Response(JSON.stringify({ error: "请输入有效的对话内容" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { prompt, sessionId: incomingSessionId, history = [] } = parsed.data;
  const encoder = new TextEncoder();
  const dataSource = getDataSource();
  const runtime = getAiRuntimeInfo();

  // 确保会话归属当前用户，避免跨用户串会话
  let sessionId: string;
  if (incomingSessionId && (await getChatSessionDetail(incomingSessionId, user.id))) {
    sessionId = incomingSessionId;
  } else {
    sessionId = (await createChatSession(prompt.slice(0, 28), user.id)).id;
  }

  await appendChatMessage({
    sessionId,
    role: "user",
    content: prompt,
  });

  const startedAt = Date.now();

  const stream = new ReadableStream({
    async start(controller) {
      let assistantContent = "";
      let firstTokenAt: number | null = null;
      const collectedArtifacts: GenerativeUiArtifact[] = [];
      const collector: StreamMetricsCollector = {
        toolCalls: 0,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
      };

      const send: SendFn = (event, data) => {
        if (event === "text_delta" && data && typeof (data as { delta?: string }).delta === "string") {
          if (firstTokenAt === null) {
            firstTokenAt = Date.now();
          }
          assistantContent += (data as { delta: string }).delta;
        }
        if (event === "tool_result" && data) {
          collectedArtifacts.push(data as GenerativeUiArtifact);
        }
        if (req.signal.aborted) return;
        controller.enqueue(encoder.encode(sseChunk(event, data)));
      };

      const buildMetrics = () => {
        const totalMs = Math.max(1, Date.now() - startedAt);
        const ttftMs = firstTokenAt !== null ? Math.max(1, firstTokenAt - startedAt) : totalMs;
        return {
          ttftMs,
          totalMs,
          toolCalls: collector.toolCalls,
          promptTokens: collector.promptTokens,
          completionTokens: collector.completionTokens,
          totalTokens: collector.totalTokens,
        };
      };

      try {
        if (isOpenAIConfigured()) {
          await runOpenAiStream(prompt, history, send, req.signal, collector);
        } else {
          await runMockStream(prompt, dataSource, send, req.signal, collector);
        }

        if (assistantContent.trim() || collectedArtifacts.length > 0) {
          await appendChatMessage({
            sessionId,
            role: "assistant",
            content: assistantContent,
            artifacts: collectedArtifacts,
          });
        }

        send("done", {
          ok: true,
          sessionId,
          source: dataSource,
          provider: runtime.provider,
          model: runtime.model,
          metrics: buildMetrics(),
        });
      } catch (err) {
        if (!req.signal.aborted) {
          const message = err instanceof Error ? err.message : "模型调用失败";
          send("text_delta", { delta: `\n（调用大模型失败：${message}）` });
          send("done", {
            ok: false,
            sessionId,
            source: dataSource,
            provider: runtime.provider,
            model: runtime.model,
            metrics: buildMetrics(),
          });
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-RateLimit-Limit": String(rateLimit.limit),
      "X-RateLimit-Remaining": String(rateLimit.remaining),
    },
  });
}
