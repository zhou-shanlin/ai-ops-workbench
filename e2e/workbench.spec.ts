import { expect, test } from "@playwright/test";

test.describe("AI Ops Workbench 核心业务全链路 E2E", () => {
  test("未登录拦截 -> 管理员登录 -> AI 生成审批草稿 -> 提交并在审批中心通过", async ({ page }) => {
    // 1. 未登录访问首页应重定向到 /login
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);

    // 2. 点击管理员快捷登录卡片
    await page.getByRole("button", { name: /周管理员/ }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("ADMIN 管理员")).toBeVisible();

    // 3. 通过输入框发起 AI 业务指令，等待生成图表、订单表和审批草稿卡片
    const promptInput = page.getByPlaceholder(/输入业务分析指令/);
    await promptInput.fill("分析近 30 天华南区异常订单并起草退款审批");
    await page.getByRole("button", { name: "发送" }).click();
    await expect(page.getByText("Human-in-the-loop · AI 拟定审批单")).toBeVisible();

    // 修改一个唯一标题方便精准定位审批单
    const uniqueTitle = `E2E 华南区退赔审批 ${Date.now()}`;
    const titleInput = page.locator("label", { hasText: "审批标题" }).locator("input").last();
    await titleInput.fill(uniqueTitle);

    // 4. 提交审批草稿
    await page.getByRole("button", { name: "确认提交审批" }).last().click();
    await expect(page.getByText(`审批单「${uniqueTitle}」已提交至审批中心`)).toBeVisible();

    // 5. 切到左侧审批中心并执行审批通过
    await page.getByRole("button", { name: /审批中心/ }).click();
    const targetCard = page.locator("div.rounded-xl", { hasText: uniqueTitle }).first();
    await expect(targetCard).toBeVisible();
    await targetCard.getByRole("button", { name: "通过" }).click();
    await expect(targetCard.getByText("已通过")).toBeVisible();
  });

  test("RBAC 双层权限：只读访客隐藏审批中心且后端接口返回 403", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: /只读访客/ }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("VIEWER 只读")).toBeVisible();

    // 左侧菜单不应出现「审批中心」
    await expect(page.getByRole("button", { name: /审批中心/ })).toHaveCount(0);

    // 直调后端审批查询接口应返回 403
    const status = await page.evaluate(async () => {
      const res = await fetch("/api/approvals");
      return res.status;
    });
    expect(status).toBe(403);
  });
});
