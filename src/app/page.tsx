"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Bot, ClipboardCheck, LogOut, ShieldCheck, Table2 } from "lucide-react";
import { AiCopilot } from "@/components/ai-copilot";
import { ApprovalsPanel } from "@/components/approvals-panel";
import { OrdersVirtualTable } from "@/components/orders-virtual-table";
import { cn } from "@/lib/utils";
import { useAppStore, type NavTab, type UserRole } from "@/store/use-app-store";

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  desc: string;
  icon: typeof Bot;
  roles: UserRole[];
}[] = [
  {
    id: "copilot",
    label: "AI Copilot",
    desc: "Generative UI & 工具调用",
    icon: Bot,
    roles: ["ADMIN", "OPERATOR", "VIEWER"],
  },
  {
    id: "orders",
    label: "万级订单台",
    desc: "虚拟滚动 & 乐观更新",
    icon: Table2,
    roles: ["ADMIN", "OPERATOR", "VIEWER"],
  },
  {
    id: "approvals",
    label: "审批中心",
    desc: "RBAC 权限 & 状态流转",
    icon: ClipboardCheck,
    roles: ["ADMIN", "OPERATOR"],
  },
];

const ROLE_BADGE: Record<UserRole, { label: string; style: string }> = {
  ADMIN: { label: "ADMIN 管理员", style: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  OPERATOR: { label: "OPERATOR 运营", style: "bg-amber-50 text-amber-700 border-amber-200" },
  VIEWER: { label: "VIEWER 只读", style: "bg-slate-100 text-slate-600 border-slate-200" },
};

export default function HomePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { activeTab, setActiveTab, user, setUser, role } = useAppStore();

  const visibleNavItems = NAV_ITEMS.filter((item) => item.roles.includes(role));

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        if (data?.user) {
          setUser(data.user);
        } else {
          router.replace("/login");
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [router, setUser]);

  // 登录后静默预取订单台与审批中心数据，切换 Tab 实现 0ms 秒开
  const prefetchTabData = (tabId: NavTab) => {
    if (!user) return;
    if (tabId === "orders") {
      queryClient.prefetchQuery({
        queryKey: ["orders", "ALL", "ALL", ""],
        staleTime: 60_000,
        queryFn: async () => {
          const res = await fetch("/api/orders?region=ALL&status=ALL&keyword=");
          if (!res.ok) throw new Error("预取订单失败");
          return res.json();
        },
      });
    } else if (tabId === "approvals" && role !== "VIEWER") {
      queryClient.prefetchQuery({
        queryKey: ["approvals"],
        staleTime: 60_000,
        queryFn: async () => {
          const res = await fetch("/api/approvals");
          if (!res.ok) throw new Error("预取审批单失败");
          return res.json();
        },
      });
    }
  };

  useEffect(() => {
    if (!user) return;
    const timer = setTimeout(() => {
      prefetchTabData("orders");
      if (role !== "VIEWER") prefetchTabData("approvals");
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, role]);

  // 切换为无权访问审批中心的只读角色时，自动切回 AI Copilot
  useEffect(() => {
    if (user && !visibleNavItems.some((item) => item.id === activeTab)) {
      setActiveTab("copilot");
    }
  }, [user, activeTab, visibleNavItems, setActiveTab]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    queryClient.clear();
    setUser(null);
    setActiveTab("copilot");
    router.replace("/login");
    router.refresh();
  };

  const roleMeta = ROLE_BADGE[role];

  if (!user) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        正在校验登录态与 RBAC 权限...
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      {/* 左侧导航栏 */}
      <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
              AI
            </div>
            <div>
              <h1 className="text-sm font-bold text-slate-900">Ops Workbench</h1>
              <p className="text-[11px] text-slate-500">AI-Native SaaS 全栈工作台</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => prefetchTabData(item.id)}
                onClick={() => setActiveTab(item.id)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors",
                  active
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-medium">{item.label}</div>
                  <div className="truncate text-[11px] opacity-75">{item.desc}</div>
                </div>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4 text-xs text-slate-500">
          <div className="font-medium text-slate-700">Neon PostgreSQL + RBAC</div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            会话历史持久化 · 支持真模型 / Mock 切换
          </div>
        </div>
      </aside>

      {/* 右侧主区域 */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-6">
          <div className="text-sm font-semibold text-slate-900">
            {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
          </div>

          <div className="flex items-center gap-3 text-xs">
            {user && (
              <>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-indigo-600" />
                  <span className="font-medium text-slate-800">{user.name}</span>
                  <span className="hidden text-slate-400 sm:inline">({user.email})</span>
                </div>
                <span
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                    roleMeta.style,
                  )}
                >
                  {roleMeta.label}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  退出
                </button>
              </>
            )}
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-auto p-5 pb-14">
          {activeTab === "copilot" && <AiCopilot key={user?.id ?? "guest"} />}
          {activeTab === "orders" && <OrdersVirtualTable />}
          {activeTab === "approvals" && role !== "VIEWER" && <ApprovalsPanel />}
        </main>
      </div>
    </div>
  );
}
