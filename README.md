# AI Ops Workbench

企业级 **AI-Native SaaS 运营与审批工作台**，基于 **Next.js 16 (App Router / Turbopack) + React 19 + TypeScript + Prisma + PostgreSQL** 构建，完整覆盖企业级 AI 交互（Tool Calling + Generative UI + Human-in-the-loop）、高性能虚拟滚动、双层 RBAC 鉴权与工程化测试闭环。

## 核心亮点

- **AI Copilot（Tool Calling + Generative UI + Human-in-the-loop）**
  - 原生 SSE 流式多轮 Tool Calling 循环（兼容通义千问 / DeepSeek / 硅基流动 / OpenAI），支持 `AbortController` 实时中断上游请求、`AI_PROVIDER=mock` 零成本自动降级，以及基于滑动窗口的接口级防刷限流（`429 + Retry-After`）。
  - 每次对话实时采集并展示可观测性指标：**首字延迟（TTFT）**、总耗时、工具调用次数与真实大模型 **Token 消耗（Prompt / Completion / Total）**。
  - 大模型自主调用 `query_region_metrics`、`query_abnormal_orders`、`draft_approval` 实时查询 PostgreSQL，并在对话流中渲染 **ECharts 柱状图、高优先级异常订单表、可人工核对提交的审批单草稿卡片**。
  - 对话记录与 Generative UI 产物自动持久化至 `ChatSession` / `ChatMessage` 表，按登录用户严格隔离（防水平越权 IDOR），刷新页面可完整恢复历史图表与对话。
- **高性能万级订单台**
  - 基于 `@tanstack/react-virtual` 虚拟滚动渲染大量订单，配合 250ms 搜索防抖与 `@tanstack/react-query` 乐观更新（点击即响应，失败自动回滚）。
- **企业级双层 RBAC 鉴权**
  - 基于 Web Crypto API（HMAC-SHA256）签发 `HttpOnly + SameSite=Lax` Session Cookie，结合 Next.js 16 `src/proxy.ts` 实现全站路由与 API 拦截。
  - 菜单级 + 接口级双层 RBAC：`ADMIN` 全权限审批、`OPERATOR` 可改订单与提交审批、`VIEWER` 自动隐藏审批中心且后端接口返回 `403`。
- **工程质量闭环**
  - Vitest 单元测试 + Playwright 端到端测试（登录 → AI 生成审批 → 审批中心通过 → RBAC 拦截）+ GitHub Actions CI 自动校验。

## 技术栈

- **前端**：Next.js 16.5、React 19、TypeScript、Tailwind CSS 4、TanStack Query、TanStack Virtual、Zustand、ECharts
- **后端 & 数据**：Next.js Route Handlers、Zod、Prisma 6、Neon PostgreSQL、OpenAI SDK
- **质量保障**：Vitest、Playwright、ESLint、GitHub Actions

## 本地快速启动

```bash
# 1. 安装依赖
pnpm install

# 2. 复制环境变量（零配置可直接走内置 Mock 降级；填入 Neon DATABASE_URL 即可切真库）
cp .env.example .env

# 3. 同步数据库表结构并灌入演示数据（配好 DATABASE_URL 后执行）
pnpm db:push
pnpm db:seed

# 4. 启动开发服务器
pnpm dev
```

### 演示账号（默认密码 `demo123`，登录页支持一键体验）
| 角色 | 邮箱 | 权限说明 |
| --- | --- | --- |
| `ADMIN` | `admin@demo.com` | 全权限（含审批通过/驳回） |
| `OPERATOR` | `ops@demo.com` | 可修改订单、提交审批，审批中心仅查看 |
| `VIEWER` | `viewer@demo.com` | 只读访客，隐藏审批中心菜单且接口返回 `403` |

## 常用脚本

```bash
pnpm lint          # ESLint 代码规范校验
pnpm test          # Vitest 单元测试
pnpm test:e2e      # Playwright 核心业务端到端测试
pnpm perf          # Playwright 生产性能与可观测性实测（Web Vitals / 虚拟滚动 FPS / TTFT）
pnpm build         # 生产构建与 TypeScript 严格校验
pnpm db:studio     # 打开 Prisma Studio 可视化查表
```

## 性能与可观测性实测（生产构建 `pnpm build && pnpm perf`）

| 维度 | 实测指标 | 说明 |
| --- | --- | --- |
| 首屏 Web Vitals（`/login`） | **FCP 72ms / LCP 72ms / CLS 0** | Next.js 16 静态预渲染 + Turbopack 生产构建 |
| 订单虚拟滚动（`@tanstack/react-virtual`） | **26~38 个 DOM 行节点 · 稳定 60fps** | 连续 60 帧快速滚动实测无掉帧，支持万级数据承载 |
| AI 流式对话可观测性 | **TTFT / 总耗时 / 工具次数 / Token** | `stream_options.include_usage` 实时累加多轮 Token，配滑动窗口限流防刷 |

## Vercel 一键部署

1. 将代码推送至 GitHub 仓库，并在 [Vercel](https://vercel.com) 导入该项目。
2. 在 Vercel Project Settings → Environment Variables 中配置：
   - `DATABASE_URL`：Neon PostgreSQL 连接串
   - `AUTH_SECRET`：任意随机长字符串
   - `AI_PROVIDER`：`mock`（零成本演示）或 `openai`（配合 `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `OPENAI_MODEL`）
3. 点击 Deploy 即可上线（`postinstall` 会自动执行 `prisma generate`）。
