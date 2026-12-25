import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { clearChatSessions, createChatSession, listChatSessions } from "@/lib/chat-store";

const createSessionSchema = z.object({
  title: z.string().min(1).max(60).optional(),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }
  const items = await listChatSessions(user.id);
  return NextResponse.json({ items });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const parsed = createSessionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "会话标题无效" }, { status: 400 });
  }

  const item = await createChatSession(parsed.data.title || "新运营分析对话", user.id);
  return NextResponse.json({ item }, { status: 201 });
}

export async function DELETE() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const deletedCount = await clearChatSessions(user.id);
  return NextResponse.json({ ok: true, deletedCount });
}
