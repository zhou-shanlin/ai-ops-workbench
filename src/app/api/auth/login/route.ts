import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { buildSessionCookieOptions, createSessionToken, type SessionUser } from "@/lib/auth";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD?.trim() || "demo123";

const FALLBACK_USERS: SessionUser[] = [
  { id: "usr_admin", email: "admin@demo.com", name: "周管理员", role: "ADMIN" },
  { id: "usr_ops", email: "ops@demo.com", name: "运营专员", role: "OPERATOR" },
  { id: "usr_viewer", email: "viewer@demo.com", name: "只读访客", role: "VIEWER" },
];

const loginSchema = z.object({
  email: z.string().email("请输入有效邮箱"),
  password: z.string().min(1, "请输入密码"),
});

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "请输入有效的邮箱和密码" }, { status: 400 });
  }

  const email = parsed.data.email.trim().toLowerCase();
  if (parsed.data.password !== DEMO_PASSWORD) {
    return NextResponse.json({ error: "密码错误（演示密码为 demo123）" }, { status: 401 });
  }

  let user: SessionUser | null = null;
  if (isDatabaseConfigured()) {
    const dbUser = await getPrisma().user.findUnique({ where: { email } });
    if (dbUser) {
      user = {
        id: dbUser.id,
        email: dbUser.email,
        name: dbUser.name,
        role: dbUser.role,
      };
    }
  } else {
    user = FALLBACK_USERS.find((u) => u.email === email) ?? null;
  }

  if (!user) {
    return NextResponse.json(
      { error: "账号不存在，请使用演示账号（admin@demo.com / ops@demo.com / viewer@demo.com）" },
      { status: 401 },
    );
  }

  const token = await createSessionToken(user);
  const res = NextResponse.json({ user });
  res.cookies.set({
    ...buildSessionCookieOptions(),
    value: token,
  });
  return res;
}
