import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { deleteChatSession, getChatSessionDetail } from "@/lib/chat-store";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const { id } = await context.params;
  const detail = await getChatSessionDetail(id, user.id);
  if (!detail) {
    return NextResponse.json({ error: "会话不存在或无权访问" }, { status: 404 });
  }
  return NextResponse.json(detail);
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const { id } = await context.params;
  const deleted = await deleteChatSession(id, user.id);
  if (!deleted) {
    return NextResponse.json({ error: "会话不存在或无权删除" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
