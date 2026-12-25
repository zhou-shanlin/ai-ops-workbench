import { beforeEach, describe, expect, it } from "vitest";
import { checkSlidingWindowRateLimit, resetRateLimitStore } from "../rate-limit";

describe("rate-limit 滑动窗口限流", () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  it("在窗口配额内允许通过并递减剩余次数", () => {
    const r1 = checkSlidingWindowRateLimit("user:1", { limit: 2, windowMs: 60_000, now: 1000 });
    const r2 = checkSlidingWindowRateLimit("user:1", { limit: 2, windowMs: 60_000, now: 2000 });
    expect(r1.allowed).toBe(true);
    expect(r1.remaining).toBe(1);
    expect(r2.allowed).toBe(true);
    expect(r2.remaining).toBe(0);
  });

  it("超过窗口配额后拒绝请求并返回 retryAfterSeconds，过期后恢复", () => {
    checkSlidingWindowRateLimit("user:2", { limit: 2, windowMs: 10_000, now: 1000 });
    checkSlidingWindowRateLimit("user:2", { limit: 2, windowMs: 10_000, now: 2000 });

    const blocked = checkSlidingWindowRateLimit("user:2", { limit: 2, windowMs: 10_000, now: 5000 });
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBe(6);

    const recovered = checkSlidingWindowRateLimit("user:2", {
      limit: 2,
      windowMs: 10_000,
      now: 11_500,
    });
    expect(recovered.allowed).toBe(true);
    expect(recovered.remaining).toBe(0);
  });
});
