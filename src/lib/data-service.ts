import { Prisma } from "@prisma/client";
import {
  getApprovalsStore,
  getOrdersStore,
  getRegionMetrics as getMockRegionMetrics,
  type ApprovalRecord,
  type ApprovalStatus,
  type OrderRecord,
  type OrderStatus,
} from "./mock-db";
import { getPrisma, isDatabaseConfigured } from "./prisma";

const REGIONS = ["华南", "华东", "华北", "西南"] as const;

export interface RegionMetric {
  region: string;
  totalCount: number;
  abnormalCount: number;
  abnormalRate: number;
  totalAmount: number;
}

export interface OrderQueryFilters {
  region?: string;
  status?: string;
  keyword?: string;
}

export interface CreateApprovalInput {
  title: string;
  reason: string;
  amount: number;
  orderNo?: string;
  createdBy: string;
}

export function getDataSource(): "postgres" | "mock" {
  return isDatabaseConfigured() ? "postgres" : "mock";
}

function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025";
}

export async function listOrders(filters: OrderQueryFilters = {}): Promise<{
  total: number;
  items: OrderRecord[];
}> {
  const region = filters.region || "ALL";
  const status = filters.status || "ALL";
  const keyword = (filters.keyword || "").trim();

  if (!isDatabaseConfigured()) {
    const lowerKeyword = keyword.toLowerCase();
    let list = getOrdersStore();
    if (region !== "ALL") list = list.filter((o) => o.region === region);
    if (status !== "ALL") list = list.filter((o) => o.status === status);
    if (lowerKeyword) {
      list = list.filter(
        (o) =>
          o.orderNo.toLowerCase().includes(lowerKeyword) ||
          o.merchant.toLowerCase().includes(lowerKeyword) ||
          (o.issueType && o.issueType.toLowerCase().includes(lowerKeyword)),
      );
    }
    return { total: list.length, items: list };
  }

  const prisma = getPrisma();
  const where: Prisma.OrderWhereInput = {};
  if (region !== "ALL") where.region = region;
  if (status !== "ALL") where.status = status as OrderStatus;
  if (keyword) {
    where.OR = [
      { orderNo: { contains: keyword, mode: "insensitive" } },
      { merchant: { contains: keyword, mode: "insensitive" } },
      { issueType: { contains: keyword, mode: "insensitive" } },
    ];
  }

  const rows = await prisma.order.findMany({
    where,
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      orderNo: true,
      region: true,
      merchant: true,
      amount: true,
      status: true,
      issueType: true,
      createdAt: true,
    },
  });

  const items: OrderRecord[] = rows.map((r) => ({
    id: r.id,
    orderNo: r.orderNo,
    region: r.region,
    merchant: r.merchant,
    amount: r.amount,
    status: r.status,
    issueType: r.issueType,
    createdAt: r.createdAt.toISOString(),
  }));

  return { total: items.length, items };
}

export async function updateOrderStatus(id: string, status: OrderStatus): Promise<OrderRecord | null> {
  if (!isDatabaseConfigured()) {
    const target = getOrdersStore().find((o) => o.id === id);
    if (!target) return null;
    target.status = status;
    return target;
  }

  const prisma = getPrisma();
  try {
    const updated = await prisma.order.update({
      where: { id },
      data: { status },
    });
    return {
      id: updated.id,
      orderNo: updated.orderNo,
      region: updated.region,
      merchant: updated.merchant,
      amount: updated.amount,
      status: updated.status,
      issueType: updated.issueType,
      createdAt: updated.createdAt.toISOString(),
    };
  } catch (error) {
    if (isRecordNotFound(error)) return null;
    throw error;
  }
}

export async function getTotalOrderCount(): Promise<number> {
  if (!isDatabaseConfigured()) {
    return getOrdersStore().length;
  }
  return getPrisma().order.count();
}

export async function getRegionMetricsData(): Promise<RegionMetric[]> {
  if (!isDatabaseConfigured()) {
    return getMockRegionMetrics();
  }

  const prisma = getPrisma();
  const [totals, abnormals] = await Promise.all([
    prisma.order.groupBy({
      by: ["region"],
      _count: { _all: true },
      _sum: { amount: true },
    }),
    prisma.order.groupBy({
      by: ["region"],
      where: { status: "ABNORMAL" },
      _count: { _all: true },
    }),
  ]);

  const totalMap = new Map(totals.map((item) => [item.region, item]));
  const abnormalMap = new Map(abnormals.map((item) => [item.region, item._count._all]));

  return REGIONS.map((region) => {
    const row = totalMap.get(region);
    const totalCount = row?._count._all ?? 0;
    const abnormalCount = abnormalMap.get(region) ?? 0;
    const totalAmount = Number((row?._sum.amount ?? 0).toFixed(0));
    const abnormalRate = totalCount > 0 ? Number(((abnormalCount / totalCount) * 100).toFixed(1)) : 0;

    return {
      region,
      totalCount,
      abnormalCount,
      abnormalRate,
      totalAmount,
    };
  });
}

export async function listTopAbnormalOrders(region = "ALL", limit = 5): Promise<OrderRecord[]> {
  const filterByRegion = region && region !== "ALL";

  if (!isDatabaseConfigured()) {
    return getOrdersStore()
      .filter((o) => o.status === "ABNORMAL" && (!filterByRegion || o.region === region))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, limit);
  }

  const rows = await getPrisma().order.findMany({
    where: filterByRegion ? { region, status: "ABNORMAL" } : { status: "ABNORMAL" },
    orderBy: { amount: "desc" },
    take: limit,
  });

  return rows.map((r) => ({
    id: r.id,
    orderNo: r.orderNo,
    region: r.region,
    merchant: r.merchant,
    amount: r.amount,
    status: r.status,
    issueType: r.issueType,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function listApprovals(): Promise<ApprovalRecord[]> {
  if (!isDatabaseConfigured()) {
    return getApprovalsStore();
  }

  const rows = await getPrisma().approval.findMany({
    orderBy: { createdAt: "desc" },
  });

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    reason: r.reason,
    amount: r.amount,
    status: r.status,
    orderNo: r.orderNo ?? undefined,
    createdBy: r.createdBy,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function createApproval(input: CreateApprovalInput): Promise<ApprovalRecord> {
  if (!isDatabaseConfigured()) {
    const list = getApprovalsStore();
    const created: ApprovalRecord = {
      id: `apr_${Date.now()}`,
      ...input,
      status: "PENDING",
      createdAt: new Date().toISOString(),
    };
    list.unshift(created);
    return created;
  }

  const prisma = getPrisma();
  const linkedOrder = input.orderNo
    ? await prisma.order.findUnique({ where: { orderNo: input.orderNo }, select: { id: true } })
    : null;

  const created = await prisma.approval.create({
    data: {
      title: input.title,
      reason: input.reason,
      amount: input.amount,
      orderNo: input.orderNo ?? null,
      orderId: linkedOrder?.id ?? null,
      createdBy: input.createdBy,
      status: "PENDING",
    },
  });

  return {
    id: created.id,
    title: created.title,
    reason: created.reason,
    amount: created.amount,
    status: created.status,
    orderNo: created.orderNo ?? undefined,
    createdBy: created.createdBy,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function updateApprovalStatus(
  id: string,
  status: Extract<ApprovalStatus, "APPROVED" | "REJECTED">,
): Promise<ApprovalRecord | null> {
  if (!isDatabaseConfigured()) {
    const target = getApprovalsStore().find((a) => a.id === id);
    if (!target) return null;
    target.status = status;
    return target;
  }

  try {
    const updated = await getPrisma().approval.update({
      where: { id },
      data: { status },
    });
    return {
      id: updated.id,
      title: updated.title,
      reason: updated.reason,
      amount: updated.amount,
      status: updated.status,
      orderNo: updated.orderNo ?? undefined,
      createdBy: updated.createdBy,
      createdAt: updated.createdAt.toISOString(),
    };
  } catch (error) {
    if (isRecordNotFound(error)) return null;
    throw error;
  }
}
