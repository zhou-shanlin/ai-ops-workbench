export type OrderStatus = "NORMAL" | "ABNORMAL" | "REFUNDING" | "RESOLVED";
export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface OrderRecord {
  id: string;
  orderNo: string;
  region: string;
  merchant: string;
  amount: number;
  status: OrderStatus;
  issueType: string | null;
  createdAt: string;
}

export interface ApprovalRecord {
  id: string;
  title: string;
  reason: string;
  amount: number;
  status: ApprovalStatus;
  orderNo?: string;
  createdBy: string;
  createdAt: string;
}

const REGIONS = ["华南", "华东", "华北", "西南"] as const;
const MERCHANTS = ["星辰餐饮", "极光零售", "悦享生鲜", "云端咖啡", "鲜果工坊"] as const;
const ISSUES = ["配送超时", "重复扣款", "商品缺货", "金额异常"] as const;

function buildInitialOrders(): OrderRecord[] {
  const baseTime = new Date("2026-12-25T10:00:00+08:00").getTime();
  return Array.from({ length: 10000 }, (_, i) => {
    const mod = i % 10;
    const status: OrderStatus =
      mod === 0 || mod === 3
        ? "ABNORMAL"
        : mod === 6
          ? "REFUNDING"
          : mod === 9
            ? "RESOLVED"
            : "NORMAL";
    return {
      id: `ord_${i + 1}`,
      orderNo: `ORD-2026-${String(100001 + i)}`,
      region: REGIONS[i % REGIONS.length],
      merchant: MERCHANTS[i % MERCHANTS.length],
      amount: Number((58 + ((i * 43) % 1480) + ((i * 17) % 99) / 100).toFixed(2)),
      status,
      issueType: status === "NORMAL" ? null : ISSUES[i % ISSUES.length],
      createdAt: new Date(baseTime - (i % 30) * 24 * 3600 * 1000 - (i % 24) * 1800 * 1000).toISOString(),
    };
  });
}

const globalStore = globalThis as unknown as {
  __mockOrders?: OrderRecord[];
  __mockApprovals?: ApprovalRecord[];
};

export function getOrdersStore(): OrderRecord[] {
  if (!globalStore.__mockOrders) {
    globalStore.__mockOrders = buildInitialOrders();
  }
  return globalStore.__mockOrders;
}

export function getApprovalsStore(): ApprovalRecord[] {
  if (!globalStore.__mockApprovals) {
    globalStore.__mockApprovals = [
      {
        id: "apr_1",
        title: "华南区批量配送超时赔付申请",
        reason: "12 月中旬暴雨导致华南区 18 笔订单超时，申请按规则退还配送费并补偿优惠券。",
        amount: 3260.5,
        status: "PENDING",
        orderNo: "ORD-2026-100001",
        createdBy: "AI Copilot / 周管理员",
        createdAt: new Date("2026-12-24T16:30:00+08:00").toISOString(),
      },
      {
        id: "apr_2",
        title: "极光零售重复扣款原路退回",
        reason: "支付回调重试异常导致重复扣款，核对流水无误。",
        amount: 892.0,
        status: "APPROVED",
        orderNo: "ORD-2026-100004",
        createdBy: "运营专员",
        createdAt: new Date("2026-12-23T11:15:00+08:00").toISOString(),
      },
    ];
  }
  return globalStore.__mockApprovals;
}

export function getRegionMetrics() {
  const orders = getOrdersStore();
  return REGIONS.map((region) => {
    const list = orders.filter((o) => o.region === region);
    const abnormal = list.filter((o) => o.status === "ABNORMAL");
    const totalAmount = list.reduce((sum, o) => sum + o.amount, 0);
    return {
      region,
      totalCount: list.length,
      abnormalCount: abnormal.length,
      abnormalRate: Number(((abnormal.length / list.length) * 100).toFixed(1)),
      totalAmount: Number(totalAmount.toFixed(0)),
    };
  });
}
