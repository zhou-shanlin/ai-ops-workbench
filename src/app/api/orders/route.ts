import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { getDataSource, listOrders, updateOrderStatus } from "@/lib/data-service";

const patchOrderSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["NORMAL", "ABNORMAL", "REFUNDING", "RESOLVED"]),
});

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const result = await listOrders({
    region: searchParams.get("region") || "ALL",
    status: searchParams.get("status") || "ALL",
    keyword: searchParams.get("keyword") || "",
  });

  return NextResponse.json({
    ...result,
    source: getDataSource(),
  });
}

export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }
  if (user.role === "VIEWER") {
    return NextResponse.json({ error: "只读角色无权修改订单状态" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = patchOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "参数校验失败", details: parsed.error.flatten() }, { status: 400 });
  }

  const updated = await updateOrderStatus(parsed.data.id, parsed.data.status);
  if (!updated) {
    return NextResponse.json({ error: "订单不存在" }, { status: 404 });
  }

  return NextResponse.json({ item: updated, source: getDataSource() });
}
