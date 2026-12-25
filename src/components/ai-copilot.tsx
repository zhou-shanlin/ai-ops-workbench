"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bot,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  Square,
  Trash2,
  User,
} from "lucide-react";
import type { ChatSessionSummary, PersistedChatMessage } from "@/lib/chat-store";
import type { OrderRecord } from "@/lib/mock-db";
import { cn, formatCurrency } from "@/lib/utils";
import { useAppStore } from "@/store/use-app-store";
import { EChartsBox } from "./echarts-box";

interface RegionMetric {
  region: string;
  totalCount: number;
  abnormalCount: number;
  abnormalRate: number;
  totalAmount: number;
}

interface ApprovalDraft {
  title: string;
  reason: string;
  amount: number;
  orderNo: string;
}

type ToolArtifact =
  | { type: "region_chart"; title: string; metrics: RegionMetric[] }
  | { type: "order_table"; title: string; orders: OrderRecord[] }
  | { type: "approval_draft"; draft: ApprovalDraft; submitted?: boolean };

interface ChatMetrics {
  ttftMs: number;
  totalMs: number;
  toolCalls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  model?: string;
  provider?: "openai" | "mock";
}

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  statusLabel?: string;
  artifacts: ToolArtifact[];
  metrics?: ChatMetrics;
}

const QUICK_PROMPTS = [
  "分析近 30 天华南区异常订单并起草退款审批",
  "排查华东区异常订单分布与金额占比",
  "统计全区异常订单并生成处理建议",
];

function ApprovalDraftCard({
  draft,
  submitted,
  onSubmitted,
}: {
  draft: ApprovalDraft;
  submitted?: boolean;
  onSubmitted: () => void;
}) {
  const role = useAppStore((s) => s.role);
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(draft.title);
  const [amount, setAmount] = useState(String(draft.amount));
  const [reason, setReason] = useState(draft.reason);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async () => {
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          reason,
          amount: Number(amount),
          orderNo: draft.orderNo,
          createdBy: `AI Copilot (${role})`,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "提交失败");
      }
      await queryClient.invalidateQueries({ queryKey: ["approvals"] });
      onSubmitted();
    } catch (e) {
      setError(e instanceof Error ? e.message : "提交失败");
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        <span>审批单「{title}」已提交至审批中心，可切到左侧「审批中心」查看或审批。</span>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-indigo-700">
          Human-in-the-loop · AI 拟定审批单（人工核对后提交）
        </span>
        <span className="font-mono text-xs text-slate-500">关联单号：{draft.orderNo}</span>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-3">
        <label className="sm:col-span-2">
          <span className="mb-1 block text-xs text-slate-600">审批标题</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
          />
        </label>
        <label>
          <span className="mb-1 block text-xs text-slate-600">申请金额（元）</span>
          <input
            type="number"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
          />
        </label>
      </div>

      <label className="block">
        <span className="mb-1 block text-xs text-slate-600">申请原因</span>
        <textarea
          rows={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
        />
      </label>

      {error && <p className="text-xs text-rose-600">{error}</p>}

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={submitting || role === "VIEWER"}
          onClick={handleSubmit}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {role === "VIEWER" ? "只读角色不可提交" : "确认提交审批"}
        </button>
      </div>
    </div>
  );
}

const RegionChartCard = memo(function RegionChartCard({
  title,
  metrics,
}: {
  title: string;
  metrics: RegionMetric[];
}) {
  const option = useMemo(
    () => ({
      tooltip: { trigger: "axis" },
      legend: { data: ["总订单数", "异常订单数"], bottom: 0 },
      grid: { left: 45, right: 20, top: 20, bottom: 35 },
      xAxis: { type: "category", data: metrics.map((m) => m.region) },
      yAxis: { type: "value" },
      series: [
        {
          name: "总订单数",
          type: "bar",
          data: metrics.map((m) => m.totalCount),
          itemStyle: { color: "#6366f1", borderRadius: [4, 4, 0, 0] },
        },
        {
          name: "异常订单数",
          type: "bar",
          data: metrics.map((m) => m.abnormalCount),
          itemStyle: { color: "#f43f5e", borderRadius: [4, 4, 0, 0] },
        },
      ],
    }),
    [metrics],
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <div className="mb-2 text-xs font-semibold text-slate-700">{title}</div>
      <EChartsBox className="h-56 w-full" option={option} />
    </div>
  );
});

const WELCOME_MESSAGE: ChatMessageItem = {
  id: "welcome",
  role: "assistant",
  content:
    "你好！我是 SaaS 运营 Copilot（支持真实大模型 Tool Calling 与零成本 Mock 自动降级）。\n点击下方快捷指令或输入自然语言，我将实时查询数据库并流式渲染 ECharts 异常对比图、高优先级订单表，以及可人工核对提交的审批单草稿卡片。\n所有对话记录与图表产物都会自动持久化到 PostgreSQL，刷新页面不丢失。",
  artifacts: [],
};

export function AiCopilot() {
  const queryClient = useQueryClient();
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [loadingSession, setLoadingSession] = useState(false);
  const [messages, setMessages] = useState<ChatMessageItem[]>([WELCOME_MESSAGE]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [runtimeTag, setRuntimeTag] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const messagesScrollRef = useRef<HTMLDivElement | null>(null);
  const msgSeqRef = useRef(0);

  // 组件卸载（如切换左侧 Tab）时主动中断进行中的 SSE 流，避免后台空跑与内存泄漏
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      readerRef.current?.cancel().catch(() => {});
    };
  }, []);

  // 流式输出或新增消息时，仅在用户靠近底部时自动跟随滚动（不打断手动上翻阅读）
  useEffect(() => {
    const el = messagesScrollRef.current;
    if (!el) return;
    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceToBottom < 180) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  const { data: sessionsData } = useQuery<{ items: ChatSessionSummary[] }>({
    queryKey: ["chat-sessions"],
    queryFn: async () => {
      const res = await fetch("/api/sessions");
      if (!res.ok) throw new Error("获取会话列表失败");
      return res.json();
    },
  });

  const deleteSessionMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      const res = await fetch(`/api/sessions/${sessionId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("删除会话失败");
      return sessionId;
    },
    onSuccess: (deletedId) => {
      queryClient.invalidateQueries({ queryKey: ["chat-sessions"] });
      if (activeSessionId === deletedId) {
        setActiveSessionId(null);
        setMessages([WELCOME_MESSAGE]);
      }
    },
  });

  const clearSessionsMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/sessions", { method: "DELETE" });
      if (!res.ok) throw new Error("清空历史会话失败");
      return res.json();
    },
    onSuccess: () => {
      setConfirmClear(false);
      setActiveSessionId(null);
      setMessages([WELCOME_MESSAGE]);
      queryClient.invalidateQueries({ queryKey: ["chat-sessions"] });
    },
  });

  const selectSession = async (sessionId: string) => {
    if (streaming || sessionId === activeSessionId) return;
    setLoadingSession(true);
    try {
      const res = await fetch(`/api/sessions/${sessionId}`);
      if (!res.ok) throw new Error("加载历史会话失败");
      const data = (await res.json()) as {
        session: ChatSessionSummary;
        messages: PersistedChatMessage[];
      };
      setActiveSessionId(sessionId);
      setMessages(
        data.messages.length > 0
          ? data.messages.map((m) => ({
              id: m.id,
              role: m.role,
              content: m.content,
              artifacts: m.artifacts as ToolArtifact[],
            }))
          : [WELCOME_MESSAGE],
      );
    } finally {
      setLoadingSession(false);
    }
  };

  const startNewChat = () => {
    if (streaming) return;
    setActiveSessionId(null);
    setMessages([WELCOME_MESSAGE]);
  };

  const sendPrompt = async (text: string) => {
    const prompt = text.trim();
    if (!prompt || streaming) return;

    const history = messages
      .filter((m) => m.id !== "welcome" && m.content.trim().length > 0)
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    msgSeqRef.current += 1;
    const userMsg: ChatMessageItem = {
      id: `u_${msgSeqRef.current}`,
      role: "user",
      content: prompt,
      artifacts: [],
    };
    msgSeqRef.current += 1;
    const assistantId = `a_${msgSeqRef.current}`;
    const assistantMsg: ChatMessageItem = {
      id: assistantId,
      role: "assistant",
      content: "",
      statusLabel: "正在规划工具调用...",
      artifacts: [],
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setInput("");
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;
    let manuallyStopped = false;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          sessionId: activeSessionId ?? undefined,
          history,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const errPayload = await res.json().catch(() => null);
        throw new Error(errPayload?.error || `AI 接口响应失败（HTTP ${res.status}）`);
      }

      const reader = res.body.getReader();
      readerRef.current = reader;
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        if (controller.signal.aborted) {
          manuallyStopped = true;
          break;
        }
        const { done, value } = await reader.read();
        if (done || controller.signal.aborted) {
          if (controller.signal.aborted) manuallyStopped = true;
          break;
        }
        buffer += decoder.decode(value, { stream: true });

        const blocks = buffer.split("\n\n");
        buffer = blocks.pop() ?? "";

        for (const block of blocks) {
          if (controller.signal.aborted) {
            manuallyStopped = true;
            break;
          }
          const lines = block.split("\n");
          const eventLine = lines.find((l) => l.startsWith("event: "));
          const dataLine = lines.find((l) => l.startsWith("data: "));
          if (!eventLine || !dataLine) continue;

          const eventName = eventLine.slice(7).trim();
          const payload = JSON.parse(dataLine.slice(6));

          setMessages((prev) =>
            prev.map((msg) => {
              if (msg.id !== assistantId) return msg;
              if (eventName === "tool_status") {
                return { ...msg, statusLabel: payload.label };
              }
              if (eventName === "tool_result") {
                return { ...msg, artifacts: [...msg.artifacts, payload as ToolArtifact] };
              }
              if (eventName === "text_delta") {
                return { ...msg, statusLabel: undefined, content: msg.content + payload.delta };
              }
              if (eventName === "done") {
                return {
                  ...msg,
                  statusLabel: undefined,
                  metrics: payload?.metrics
                    ? {
                        ...payload.metrics,
                        model: payload.model,
                        provider: payload.provider,
                      }
                    : msg.metrics,
                };
              }
              return msg;
            }),
          );

          if (eventName === "done") {
            if (payload?.sessionId) {
              setActiveSessionId(payload.sessionId);
              queryClient.invalidateQueries({ queryKey: ["chat-sessions"] });
            }
            if (payload?.provider) {
              const dbLabel = payload.source === "postgres" ? "PostgreSQL" : "Mock DB";
              const aiLabel =
                payload.provider === "openai" ? payload.model || "OpenAI" : "Mock 降级模式";
              setRuntimeTag(`${dbLabel} · ${aiLabel}`);
            }
          }
        }
      }

      if (manuallyStopped) {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantId
              ? { ...msg, statusLabel: undefined, content: msg.content + "\n（已手动停止生成）" }
              : msg,
          ),
        );
        queryClient.invalidateQueries({ queryKey: ["chat-sessions"] });
      }
    } catch (err) {
      if (controller.signal.aborted || (err as Error).name === "AbortError") {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantId
              ? { ...msg, statusLabel: undefined, content: msg.content + "\n（已手动停止生成）" }
              : msg,
          ),
        );
        queryClient.invalidateQueries({ queryKey: ["chat-sessions"] });
      } else {
        const reason = err instanceof Error && err.message ? err.message : "流式连接中断";
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantId
              ? { ...msg, statusLabel: undefined, content: msg.content + `\n（${reason}）` }
              : msg,
          ),
        );
      }
    } finally {
      readerRef.current = null;
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const markDraftSubmitted = (msgId: string, artifactIdx: number) => {
    setMessages((prev) =>
      prev.map((msg) => {
        if (msg.id !== msgId) return msg;
        return {
          ...msg,
          artifacts: msg.artifacts.map((art, i) =>
            i === artifactIdx && art.type === "approval_draft"
              ? { ...art, submitted: true }
              : art,
          ),
        };
      }),
    );
  };

  const sessions = sessionsData?.items ?? [];

  return (
    <div className="flex h-full gap-4">
      {/* 历史会话侧栏 */}
      <aside className="hidden w-56 shrink-0 flex-col rounded-xl border border-slate-200 bg-white shadow-xs lg:flex">
        <div className="border-b border-slate-200 p-3">
          <button
            type="button"
            disabled={streaming}
            onClick={startNewChat}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            新建分析对话
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
          {sessions.length === 0 ? (
            <div className="px-2 py-8 text-center text-xs text-slate-400">
              暂无历史会话，发起提问后将自动保存到数据库
            </div>
          ) : (
            sessions.map((s) => {
              const active = s.id === activeSessionId;
              return (
                <div
                  key={s.id}
                  className={cn(
                    "group flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 text-xs transition-colors",
                    active
                      ? "bg-indigo-50 text-indigo-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => selectSession(s.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-70" />
                    <span className="truncate font-medium">{s.title}</span>
                  </button>
                  <button
                    type="button"
                    title="删除会话"
                    onClick={() => deleteSessionMutation.mutate(s.id)}
                    className="shrink-0 rounded p-1 text-slate-400 opacity-0 hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {sessions.length > 0 && (
          <div className="border-t border-slate-200 p-2">
            {confirmClear ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={streaming || clearSessionsMutation.isPending}
                  onClick={() => clearSessionsMutation.mutate()}
                  className="flex-1 rounded-lg bg-rose-600 px-2 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {clearSessionsMutation.isPending ? "清空中..." : "确认清空"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={streaming}
                onClick={() => setConfirmClear(true)}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                清空历史记录 ({sessions.length})
              </button>
            )}
          </div>
        )}
      </aside>

      {/* 主对话区域 */}
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div
          ref={messagesScrollRef}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
        >
          {loadingSession && (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              正在从数据库恢复历史对话与图表...
            </div>
          )}
          {!loadingSession &&
            messages.map((msg) => (
          <div key={msg.id} className="flex items-start gap-3">
            <div
              className={
                msg.role === "user"
                  ? "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white"
                  : "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white"
              }
            >
              {msg.role === "user" ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
            </div>

            <div className="min-w-0 flex-1 space-y-3">
              {msg.statusLabel && (
                <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {msg.statusLabel}
                </div>
              )}

              {/* Generative UI 产物渲染区 */}
              {msg.artifacts.map((art, idx) => {
                if (art.type === "region_chart") {
                  return <RegionChartCard key={idx} title={art.title} metrics={art.metrics} />;
                }

                if (art.type === "order_table") {
                  return (
                    <div key={idx} className="overflow-hidden rounded-xl border border-slate-200">
                      <div className="bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
                        {art.title}
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-slate-200 bg-white text-slate-500">
                            <tr>
                              <th className="px-3 py-2">订单号</th>
                              <th className="px-3 py-2">大区</th>
                              <th className="px-3 py-2">商户</th>
                              <th className="px-3 py-2">异常原因</th>
                              <th className="px-3 py-2 text-right">金额</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {art.orders.map((o) => (
                              <tr key={o.id}>
                                <td className="px-3 py-2 font-mono text-slate-800">{o.orderNo}</td>
                                <td className="px-3 py-2 text-slate-600">{o.region}</td>
                                <td className="px-3 py-2 text-slate-700">{o.merchant}</td>
                                <td className="px-3 py-2 text-rose-600">{o.issueType}</td>
                                <td className="px-3 py-2 text-right font-medium text-slate-900">
                                  {formatCurrency(o.amount)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                }

                if (art.type === "approval_draft") {
                  return (
                    <ApprovalDraftCard
                      key={idx}
                      draft={art.draft}
                      submitted={art.submitted}
                      onSubmitted={() => markDraftSubmitted(msg.id, idx)}
                    />
                  );
                }

                return null;
              })}

              {msg.content && (
                <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                  {msg.content}
                </div>
              )}

              {msg.metrics && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 pt-2 text-[11px] text-slate-400">
                  <span>
                    模型：{msg.metrics.provider === "openai" ? msg.metrics.model : "Mock 降级"}
                  </span>
                  <span>TTFT：{msg.metrics.ttftMs}ms</span>
                  <span>总耗时：{(msg.metrics.totalMs / 1000).toFixed(2)}s</span>
                  {msg.metrics.toolCalls > 0 && <span>工具调用：{msg.metrics.toolCalls} 次</span>}
                  {msg.metrics.totalTokens > 0 && (
                    <span>
                      Tokens：{msg.metrics.totalTokens}（入 {msg.metrics.promptTokens} / 出{" "}
                      {msg.metrics.completionTokens}）
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={streaming}
                onClick={() => sendPrompt(q)}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50"
              >
                <Sparkles className="h-3 w-3" />
                {q}
              </button>
            ))}
          </div>
          {runtimeTag && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
              {runtimeTag}
            </span>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendPrompt(input);
          }}
          className="flex items-center gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="输入业务分析指令，例如：分析华南区异常订单并起草退款审批..."
            className="flex-1 rounded-lg border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
          />
          {streaming ? (
            <button
              key="stop-btn"
              type="button"
              onClick={() => {
                abortRef.current?.abort();
                readerRef.current?.cancel().catch(() => {});
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              停止
            </button>
          ) : (
            <button
              key="send-btn"
              type="submit"
              disabled={!input.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              发送
            </button>
          )}
        </form>
      </div>
      </div>
    </div>
  );
}
