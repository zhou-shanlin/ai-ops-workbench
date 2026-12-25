import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createSessionToken, verifySessionToken } from "../auth";
import {
  appendChatMessage,
  createChatSession,
  deleteChatSession,
  getChatSessionDetail,
  listChatSessions,
} from "../chat-store";

describe("auth 会话签名与校验", () => {
  it("应正确签发并校验 Session Token，拒绝篡改 Token", async () => {
    const user = {
      id: "usr_1",
      email: "admin@demo.com",
      name: "周管理员",
      role: "ADMIN" as const,
    };

    const token = await createSessionToken(user);
    const verified = await verifySessionToken(token);
    expect(verified).toEqual(user);

    const tampered = `${token.slice(0, -4)}xxxx`;
    expect(await verifySessionToken(tampered)).toBeNull();
    expect(await verifySessionToken("")).toBeNull();
  });
});

describe("chat-store 多用户会话隔离与产物持久化（降级模式）", () => {
  const originalDbUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });

  afterEach(() => {
    if (originalDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDbUrl;
  });

  it("应完成会话读写删闭环，并严格隔离不同用户的历史记录", async () => {
    const adminId = "usr_admin";
    const viewerId = "usr_viewer";

    const session = await createChatSession("华南区异常订单分析", adminId);
    expect(session.id).toBeTruthy();

    await appendChatMessage({
      sessionId: session.id,
      role: "user",
      content: "分析华南区异常订单",
    });

    await appendChatMessage({
      sessionId: session.id,
      role: "assistant",
      content: "已完成诊断。",
      artifacts: [
        {
          type: "approval_draft",
          draft: {
            title: "华南区赔付",
            reason: "超时赔付",
            amount: 320,
            orderNo: "ORD-2026-100001",
          },
        },
      ],
    });

    // 本人可正常查看列表和详情
    const adminSessions = await listChatSessions(adminId);
    expect(adminSessions.some((s) => s.id === session.id)).toBe(true);
    const detail = await getChatSessionDetail(session.id, adminId);
    expect(detail?.messages).toHaveLength(2);
    expect(detail?.messages[1].artifacts[0].type).toBe("approval_draft");

    // 其他用户既列不出来、也读不到、也删不掉（防水平越权）
    const viewerSessions = await listChatSessions(viewerId);
    expect(viewerSessions.some((s) => s.id === session.id)).toBe(false);
    expect(await getChatSessionDetail(session.id, viewerId)).toBeNull();
    expect(await deleteChatSession(session.id, viewerId)).toBe(false);

    // 本人可正常删除
    expect(await deleteChatSession(session.id, adminId)).toBe(true);
    expect(await getChatSessionDetail(session.id, adminId)).toBeNull();
  });
});
