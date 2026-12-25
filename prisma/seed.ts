/**
 * 种子脚本：配好 Neon / Supabase 的 DATABASE_URL 后运行 `pnpm db:seed`
 * 将往 PostgreSQL 写入演示账号、1,000 条订单数据与 2 条初始审批单。
 */
import { OrderStatus, PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const REGIONS = ["华南", "华东", "华北", "西南"] as const;
const MERCHANTS = ["星辰餐饮", "极光零售", "悦享生鲜", "云端咖啡", "鲜果工坊"] as const;
const ISSUES = ["配送超时", "重复扣款", "商品缺货", "金额异常"] as const;

async function main() {
  await prisma.user.upsert({
    where: { email: "admin@demo.com" },
    update: {},
    create: { email: "admin@demo.com", name: "周管理员", role: "ADMIN" },
  });

  await prisma.user.upsert({
    where: { email: "ops@demo.com" },
    update: {},
    create: { email: "ops@demo.com", name: "运营专员", role: "OPERATOR" },
  });

  await prisma.user.upsert({
    where: { email: "viewer@demo.com" },
    update: {},
    create: { email: "viewer@demo.com", name: "只读访客", role: "VIEWER" },
  });

  const existingOrderCount = await prisma.order.count();
  if (existingOrderCount === 0) {
    const now = Date.now();
    const orders = Array.from({ length: 1000 }, (_, i) => {
      const mod = i % 10;
      const status: OrderStatus =
        mod === 0 || mod === 3
          ? OrderStatus.ABNORMAL
          : mod === 6
            ? OrderStatus.REFUNDING
            : mod === 9
              ? OrderStatus.RESOLVED
              : OrderStatus.NORMAL;

      return {
        orderNo: `ORD-2026-${String(100001 + i)}`,
        region: REGIONS[i % REGIONS.length],
        merchant: MERCHANTS[i % MERCHANTS.length],
        amount: Number((58 + ((i * 43) % 1480) + ((i * 17) % 99) / 100).toFixed(2)),
        status,
        issueType: status === OrderStatus.NORMAL ? null : ISSUES[i % ISSUES.length],
        createdAt: new Date(now - (i % 30) * 24 * 3600 * 1000 - (i % 24) * 1800 * 1000),
      };
    });

    await prisma.order.createMany({ data: orders });
    console.log("成功写入 1,000 条模拟订单数据。");
  } else {
    console.log(`已存在 ${existingOrderCount} 条订单，跳过订单初始化。`);
  }

  const existingApprovalCount = await prisma.approval.count();
  if (existingApprovalCount === 0) {
    const firstOrder = await prisma.order.findUnique({ where: { orderNo: "ORD-2026-100001" } });
    const fourthOrder = await prisma.order.findUnique({ where: { orderNo: "ORD-2026-100004" } });

    await prisma.approval.createMany({
      data: [
        {
          title: "华南区批量配送超时赔付申请",
          reason: "12 月中旬暴雨导致华南区 18 笔订单超时，申请按规则退还配送费并补偿优惠券。",
          amount: 3260.5,
          status: "PENDING",
          orderNo: "ORD-2026-100001",
          orderId: firstOrder?.id ?? null,
          createdBy: "AI Copilot / 周管理员",
        },
        {
          title: "极光零售重复扣款原路退回",
          reason: "支付回调重试异常导致重复扣款，核对流水无误。",
          amount: 892.0,
          status: "APPROVED",
          orderNo: "ORD-2026-100004",
          orderId: fourthOrder?.id ?? null,
          createdBy: "运营专员",
        },
      ],
    });
    console.log("成功写入 2 条初始审批数据。");
  } else {
    console.log(`已存在 ${existingApprovalCount} 条审批单，跳过审批初始化。`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
