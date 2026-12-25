"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import type { ApprovalRecord, ApprovalStatus } from "@/lib/mock-db";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { useAppStore } from "@/store/use-app-store";

const STATUS_BADGE: Record<ApprovalStatus, { label: string; style: string }> = {
  PENDING: { label: "待审批", style: "bg-amber-50 text-amber-700 border-amber-200" },
  APPROVED: { label: "已通过", style: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  REJECTED: { label: "已驳回", style: "bg-rose-50 text-rose-700 border-rose-200" },
};

export function ApprovalsPanel() {
  const role = useAppStore((s) => s.role);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery<{ items: ApprovalRecord[] }>({
    queryKey: ["approvals"],
    staleTime: 60_000,
    queryFn: async () => {
      const res = await fetch("/api/approvals");
      if (!res.ok) throw new Error("获取审批单失败");
      return res.json();
    },
  });

  const decideMutation = useMutation({
    mutationFn: async (payload: { id: string; status: "APPROVED" | "REJECTED" }) => {
      const res = await fetch("/api/approvals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("审批操作失败");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["approvals"] });
    },
  });

  const items = data?.items ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div>
          <h2 className="text-base font-semibold text-slate-900">审批工作台（RBAC 权限演示）</h2>
          <p className="text-xs text-slate-500">
            AI Copilot 起草并确认的退款/赔付审批单会自动流转到这里；仅 ADMIN 角色可执行通过/驳回。
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
          共 {items.length} 条记录
        </span>
      </div>

      {isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">
          正在加载审批单...
        </div>
      ) : (
        <div className="grid gap-3">
          {items.map((item) => {
            const badge = STATUS_BADGE[item.status];
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
                        badge.style,
                      )}
                    >
                      <Clock className="h-3 w-3" />
                      {badge.label}
                    </span>
                    <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                    {item.orderNo && (
                      <span className="font-mono text-xs text-slate-500">#{item.orderNo}</span>
                    )}
                  </div>
                  <p className="text-sm text-slate-600">{item.reason}</p>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                    <span>
                      涉及金额：<strong className="text-slate-900">{formatCurrency(item.amount)}</strong>
                    </span>
                    <span>发起人：{item.createdBy}</span>
                    <span>时间：{formatDate(item.createdAt)}</span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {item.status === "PENDING" && role === "ADMIN" ? (
                    <>
                      <button
                        type="button"
                        disabled={decideMutation.isPending}
                        onClick={() =>
                          decideMutation.mutate({ id: item.id, status: "APPROVED" })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        通过
                      </button>
                      <button
                        type="button"
                        disabled={decideMutation.isPending}
                        onClick={() =>
                          decideMutation.mutate({ id: item.id, status: "REJECTED" })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        驳回
                      </button>
                    </>
                  ) : item.status === "PENDING" ? (
                    <span className="text-xs text-slate-400">当前角色（{role}）无审批权限</span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
