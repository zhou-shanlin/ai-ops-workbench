"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, Loader2, ShieldCheck } from "lucide-react";

const DEMO_ACCOUNTS = [
  { email: "admin@demo.com", label: "周管理员", role: "ADMIN", desc: "全权限 · 可审批通过/驳回" },
  { email: "ops@demo.com", label: "运营专员", role: "OPERATOR", desc: "可修改订单 & 提交审批" },
  { email: "viewer@demo.com", label: "只读访客", role: "VIEWER", desc: "仅可浏览与 AI 问答" },
] as const;

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("admin@demo.com");
  const [password, setPassword] = useState("demo123");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const doLogin = async (targetEmail: string, targetPassword: string) => {
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail, password: targetPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "登录失败");
      }
      router.replace("/");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "登录失败");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="space-y-2 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Bot className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">AI Ops Workbench</h1>
          <p className="text-xs text-slate-500">
            企业级 AI-Native SaaS 运营工作台 · RBAC 真实鉴权登录
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            doLogin(email, password);
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">邮箱账号</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
              placeholder="admin@demo.com"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">登录密码</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
              placeholder="默认演示密码：demo123"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            登录工作台
          </button>
        </form>

        <div className="space-y-2 border-t border-slate-100 pt-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
            <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" />
            快捷体验不同 RBAC 角色（密码均为 demo123）
          </div>
          <div className="grid gap-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                disabled={loading}
                onClick={() => {
                  setEmail(acc.email);
                  setPassword("demo123");
                  doLogin(acc.email, "demo123");
                }}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs transition-colors hover:border-indigo-300 hover:bg-indigo-50/60 disabled:opacity-50"
              >
                <div>
                  <span className="font-semibold text-slate-900">{acc.label}</span>
                  <span className="ml-2 font-mono text-[11px] text-slate-500">{acc.email}</span>
                  <div className="mt-0.5 text-[11px] text-slate-500">{acc.desc}</div>
                </div>
                <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-700 shadow-xs">
                  {acc.role}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
