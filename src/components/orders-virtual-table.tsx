"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { RefreshCw, Search } from "lucide-react";
import type { OrderRecord, OrderStatus } from "@/lib/mock-db";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { useAppStore } from "@/store/use-app-store";

const STATUS_META: Record<OrderStatus, { label: string; style: string }> = {
  NORMAL: { label: "正常", style: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  ABNORMAL: { label: "异常", style: "bg-rose-50 text-rose-700 border-rose-200" },
  REFUNDING: { label: "退款中", style: "bg-amber-50 text-amber-700 border-amber-200" },
  RESOLVED: { label: "已处理", style: "bg-slate-100 text-slate-700 border-slate-200" },
};

export function OrdersVirtualTable() {
  const role = useAppStore((s) => s.role);
  const queryClient = useQueryClient();
  const [region, setRegion] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [keyword, setKeyword] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedKeyword(keyword.trim()), 250);
    return () => clearTimeout(timer);
  }, [keyword]);

  // 切换筛选条件或搜索关键词时，滚动条复位到顶部，避免虚拟列表停留在旧偏移量
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [region, status, debouncedKeyword]);

  const queryKey = useMemo(
    () => ["orders", region, status, debouncedKeyword],
    [region, status, debouncedKeyword],
  );

  const { data, isLoading, isFetching, refetch } = useQuery<{
    total: number;
    items: OrderRecord[];
  }>({
    queryKey,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    queryFn: async () => {
      const params = new URLSearchParams({ region, status, keyword: debouncedKeyword });
      const res = await fetch(`/api/orders?${params.toString()}`);
      if (!res.ok) throw new Error("获取订单失败");
      return res.json();
    },
  });

  // TanStack Query 乐观更新：点击即响应，失败自动回滚
  const updateStatusMutation = useMutation({
    mutationFn: async (payload: { id: string; status: OrderStatus }) => {
      const res = await fetch("/api/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("更新状态失败");
      return res.json();
    },
    onMutate: async (payload) => {
      await queryClient.cancelQueries({ queryKey });
      const prev = queryClient.getQueryData<{ total: number; items: OrderRecord[] }>(queryKey);
      if (prev) {
        queryClient.setQueryData(queryKey, {
          ...prev,
          items: prev.items.map((item) =>
            item.id === payload.id ? { ...item, status: payload.status } : item,
          ),
        });
      }
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(queryKey, ctx.prev);
    },
  });

  const rows = data?.items ?? [];

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 48,
    overscan: 12,
  });

  const canOperate = role === "ADMIN" || role === "OPERATOR";

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜订单号 / 商户 / 异常原因..."
              className="w-60 rounded-lg border border-slate-200 py-1.5 pr-3 pl-9 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <select
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
          >
            <option value="ALL">全部大区</option>
            <option value="华南">华南</option>
            <option value="华东">华东</option>
            <option value="华北">华北</option>
            <option value="西南">西南</option>
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
          >
            <option value="ALL">全部状态</option>
            <option value="ABNORMAL">异常</option>
            <option value="NORMAL">正常</option>
            <option value="REFUNDING">退款中</option>
            <option value="RESOLVED">已处理</option>
          </select>
        </div>

        <div className="flex items-center gap-3 text-sm text-slate-600">
          <span>
            虚拟滚动承载：<strong className="text-slate-900">{data?.total.toLocaleString() ?? 0}</strong> 条订单
          </span>
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", isFetching && "animate-spin")} />
            刷新
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="grid grid-cols-[160px_80px_130px_110px_96px_1fr_130px_110px] border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-600">
          <div>订单号</div>
          <div>大区</div>
          <div>商户</div>
          <div>金额</div>
          <div>状态</div>
          <div>异常原因</div>
          <div>创建时间</div>
          <div className="text-right">快捷操作</div>
        </div>

        <div ref={scrollRef} className="min-h-[420px] flex-1 overflow-auto">
          {isLoading ? (
            <div className="flex h-48 items-center justify-center text-sm text-slate-400">
              正在加载万级订单数据...
            </div>
          ) : rows.length === 0 ? (
            <div className="flex h-48 items-center justify-center text-sm text-slate-400">
              没有匹配的订单记录
            </div>
          ) : (
            <div
              style={{
                height: `${rowVirtualizer.getTotalSize()}px`,
                width: "100%",
                position: "relative",
              }}
            >
              {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                const row = rows[virtualRow.index];
                const meta = STATUS_META[row.status];
                return (
                  <div
                    key={row.id}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      height: `${virtualRow.size}px`,
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                    className="grid grid-cols-[160px_80px_130px_110px_96px_1fr_130px_110px] items-center border-b border-slate-100 px-4 text-sm hover:bg-slate-50/80"
                  >
                    <div className="font-mono text-xs text-slate-800">{row.orderNo}</div>
                    <div className="text-slate-700">{row.region}</div>
                    <div className="truncate text-slate-800">{row.merchant}</div>
                    <div className="font-medium text-slate-900">{formatCurrency(row.amount)}</div>
                    <div>
                      <span
                        className={cn(
                          "inline-flex rounded-full border px-2 py-0.5 text-xs font-medium",
                          meta.style,
                        )}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <div className="truncate text-xs text-slate-500">{row.issueType ?? "-"}</div>
                    <div className="text-xs text-slate-500">{formatDate(row.createdAt)}</div>
                    <div className="text-right">
                      {row.status === "ABNORMAL" && canOperate ? (
                        <button
                          type="button"
                          onClick={() =>
                            updateStatusMutation.mutate({ id: row.id, status: "RESOLVED" })
                          }
                          className="rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                        >
                          标记已处理
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
