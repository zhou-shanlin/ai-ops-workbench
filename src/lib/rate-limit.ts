interface RateLimitEntry {
  timestamps: number[];
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

const globalRateLimit = globalThis as unknown as {
  __chatRateLimitStore?: Map<string, RateLimitEntry>;
};

function getStore(): Map<string, RateLimitEntry> {
  if (!globalRateLimit.__chatRateLimitStore) {
    globalRateLimit.__chatRateLimitStore = new Map();
  }
  return globalRateLimit.__chatRateLimitStore;
}

/**
 * 轻量级内存滑动窗口限流器（KISS：适用于公开演示站防刷，避免上游大模型账单异常）
 */
export function checkSlidingWindowRateLimit(
  key: string,
  options?: { limit?: number; windowMs?: number; now?: number },
): RateLimitResult {
  const limit = options?.limit ?? Number(process.env.CHAT_RATE_LIMIT_PER_MIN || 15);
  const windowMs = options?.windowMs ?? 60_000;
  const now = options?.now ?? Date.now();
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 15;

  const store = getStore();
  const entry = store.get(key) ?? { timestamps: [] };
  const windowStart = now - windowMs;

  // 清理窗口外的时间戳
  entry.timestamps = entry.timestamps.filter((ts) => ts > windowStart);

  if (entry.timestamps.length >= safeLimit) {
    const oldest = entry.timestamps[0];
    const retryAfterMs = Math.max(1000, oldest + windowMs - now);
    store.set(key, entry);
    return {
      allowed: false,
      limit: safeLimit,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    };
  }

  entry.timestamps.push(now);
  store.set(key, entry);

  // 防止极端情况下 key 无限增长
  if (store.size > 1000) {
    for (const [k, v] of store.entries()) {
      if (v.timestamps.length === 0 || v.timestamps[v.timestamps.length - 1] <= windowStart) {
        store.delete(k);
      }
    }
  }

  return {
    allowed: true,
    limit: safeLimit,
    remaining: Math.max(0, safeLimit - entry.timestamps.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimitStore() {
  getStore().clear();
}
