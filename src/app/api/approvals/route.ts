import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import {
  createApproval,
  getDataSource,
  listApprovals,
  updateApprovalStatus,
} from "@/lib/data-service";

const createApprovalSchema = z.object({
  title: z.string().min(2, "标题至少 2 个字"),
  reason: z.string().min(4, "原因至少 4 个字"),
  amount: z.number().positive("金额必须大于 0"),
  orderNo: z.string().optional(),
  createdBy: z.string().default("AI Copilot"),
});

const patchApprovalSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["APPROVED", "REJECTED"]),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }
  if (user.role === "VIEWER") {
    return NextResponse.json({ error: "只读角色无权访问审批中心" }, { status: 403 });
  }

  const items = await listApprovals();
  return NextResponse.json({ items, source: getDataSource() });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }
  if (user.role === "VIEWER") {
    return NextResponse.json({ error: "只读角色无权提交审批单" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = createApprovalSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "审批表单校验失败", details: parsed.error.flatten() }, { status: 400 });
  }

  const created = await createApproval({
    ...parsed.data,
    createdBy: `${user.name} (${user.role})`,
  });
  return NextResponse.json({ item: created, source: getDataSource() }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }
  if (user.role !== "ADMIN") {
    return NextResponse.json({ error: "仅管理员（ADMIN）可执行审批操作" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = patchApprovalSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "状态更新参数无效" }, { status: 400 });
  }

  const updated = await updateApprovalStatus(parsed.data.id, parsed.data.status);
  if (!updated) {
    return NextResponse.json({ error: "审批单不存在" }, { status: 404 });
  }

  return NextResponse.json({ item: updated, source: getDataSource() });
}
