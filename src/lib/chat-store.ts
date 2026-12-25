import { Prisma } from "@prisma/client";
import type { GenerativeUiArtifact } from "./ai-tools";
import { getPrisma, isDatabaseConfigured } from "./prisma";

export interface ChatSessionSummary {
  id: string;
  title: string;
  createdAt: string;
  messageCount: number;
}

export interface PersistedChatMessage {
  id: string;
  sessionId: string;
  role: "user" | "assistant";
  content: string;
  artifacts: GenerativeUiArtifact[];
  createdAt: string;
}

interface MockSessionRecord {
  id: string;
  userId: string;
  title: string;
  createdAt: string;
  messages: PersistedChatMessage[];
}

const globalChatStore = globalThis as unknown as {
  __mockChatSessions?: MockSessionRecord[];
};

function getMockSessions(): MockSessionRecord[] {
  if (!globalChatStore.__mockChatSessions) {
    globalChatStore.__mockChatSessions = [];
  }
  return globalChatStore.__mockChatSessions;
}

function parseArtifacts(toolData: unknown): GenerativeUiArtifact[] {
  if (Array.isArray(toolData)) {
    return toolData as GenerativeUiArtifact[];
  }
  return [];
}

export async function listChatSessions(userId: string): Promise<ChatSessionSummary[]> {
  if (!isDatabaseConfigured()) {
    return getMockSessions()
      .filter((s) => s.userId === userId)
      .map((s) => ({
        id: s.id,
        title: s.title,
        createdAt: s.createdAt,
        messageCount: s.messages.length,
      }));
  }

  const rows = await getPrisma().chatSession.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 30,
    include: { _count: { select: { messages: true } } },
  });

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    createdAt: r.createdAt.toISOString(),
    messageCount: r._count.messages,
  }));
}

export async function createChatSession(title: string, userId: string): Promise<ChatSessionSummary> {
  const cleanTitle = title.trim().slice(0, 40) || "新运营分析对话";

  if (!isDatabaseConfigured()) {
    const record: MockSessionRecord = {
      id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId,
      title: cleanTitle,
      createdAt: new Date().toISOString(),
      messages: [],
    };
    getMockSessions().unshift(record);
    return {
      id: record.id,
      title: record.title,
      createdAt: record.createdAt,
      messageCount: 0,
    };
  }

  const created = await getPrisma().chatSession.create({
    data: { title: cleanTitle, userId },
  });

  return {
    id: created.id,
    title: created.title,
    createdAt: created.createdAt.toISOString(),
    messageCount: 0,
  };
}

export async function getChatSessionDetail(
  sessionId: string,
  userId: string,
): Promise<{
  session: ChatSessionSummary;
  messages: PersistedChatMessage[];
} | null> {
  if (!isDatabaseConfigured()) {
    const found = getMockSessions().find((s) => s.id === sessionId && s.userId === userId);
    if (!found) return null;
    return {
      session: {
        id: found.id,
        title: found.title,
        createdAt: found.createdAt,
        messageCount: found.messages.length,
      },
      messages: found.messages,
    };
  }

  const found = await getPrisma().chatSession.findFirst({
    where: { id: sessionId, userId },
    include: {
      messages: { orderBy: { createdAt: "asc" } },
    },
  });

  if (!found) return null;

  return {
    session: {
      id: found.id,
      title: found.title,
      createdAt: found.createdAt.toISOString(),
      messageCount: found.messages.length,
    },
    messages: found.messages.map((m) => ({
      id: m.id,
      sessionId: m.sessionId,
      role: m.role === "user" ? "user" : "assistant",
      content: m.content,
      artifacts: parseArtifacts(m.toolData),
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

export async function appendChatMessage(input: {
  sessionId: string;
  role: "user" | "assistant";
  content: string;
  artifacts?: GenerativeUiArtifact[];
}): Promise<PersistedChatMessage> {
  const artifacts = input.artifacts ?? [];

  if (!isDatabaseConfigured()) {
    const session = getMockSessions().find((s) => s.id === input.sessionId);
    const msg: PersistedChatMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sessionId: input.sessionId,
      role: input.role,
      content: input.content,
      artifacts,
      createdAt: new Date().toISOString(),
    };
    if (session) {
      session.messages.push(msg);
    }
    return msg;
  }

  const created = await getPrisma().chatMessage.create({
    data: {
      sessionId: input.sessionId,
      role: input.role,
      content: input.content,
      toolData:
        artifacts.length > 0 ? (artifacts as unknown as Prisma.InputJsonValue) : Prisma.JsonNull,
    },
  });

  return {
    id: created.id,
    sessionId: created.sessionId,
    role: created.role === "user" ? "user" : "assistant",
    content: created.content,
    artifacts: parseArtifacts(created.toolData),
    createdAt: created.createdAt.toISOString(),
  };
}

export async function deleteChatSession(sessionId: string, userId: string): Promise<boolean> {
  if (!isDatabaseConfigured()) {
    const list = getMockSessions();
    const idx = list.findIndex((s) => s.id === sessionId && s.userId === userId);
    if (idx === -1) return false;
    list.splice(idx, 1);
    return true;
  }

  const result = await getPrisma().chatSession.deleteMany({
    where: { id: sessionId, userId },
  });
  return result.count > 0;
}

export async function clearChatSessions(userId: string): Promise<number> {
  if (!isDatabaseConfigured()) {
    const list = getMockSessions();
    const before = list.length;
    globalChatStore.__mockChatSessions = list.filter((s) => s.userId !== userId);
    return before - globalChatStore.__mockChatSessions.length;
  }

  const result = await getPrisma().chatSession.deleteMany({
    where: { userId },
  });
  return result.count;
}
