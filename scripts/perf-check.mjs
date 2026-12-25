import { chromium } from "@playwright/test";

const BASE_URL = process.env.PERF_URL || "http://127.0.0.1:3000";

async function measurePageLoad(page, url) {
  await page.addInitScript(() => {
    window.__perfMetrics = { fcp: 0, lcp: 0, cls: 0 };
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.name === "first-contentful-paint") {
            window.__perfMetrics.fcp = Math.round(entry.startTime);
          }
        }
      }).observe({ type: "paint", buffered: true });

      new PerformanceObserver((list) => {
        const entries = list.getEntries();
        const last = entries[entries.length - 1];
        if (last) window.__perfMetrics.lcp = Math.round(last.startTime);
      }).observe({ type: "largest-contentful-paint", buffered: true });

      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) {
            window.__perfMetrics.cls += entry.value;
          }
        }
      }).observe({ type: "layout-shift", buffered: true });
    } catch {
      // ignore unsupported observer types
    }
  });

  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);

  return page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const m = window.__perfMetrics || { fcp: 0, lcp: 0, cls: 0 };
    return {
      ttfbMs: nav ? Math.round(nav.responseStart - nav.requestStart) : 0,
      domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : 0,
      fcpMs: m.fcp,
      lcpMs: m.lcp || m.fcp,
      cls: Number((m.cls || 0).toFixed(4)),
    };
  });
}

async function main() {
  console.log(`\n[Perf Check] Target: ${BASE_URL}\n`);
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  // 1. 测量登录页首屏 Web Vitals
  const loginMetrics = await measurePageLoad(page, `${BASE_URL}/login`);
  console.log("1) 登录页首屏 Web Vitals:", loginMetrics);

  // 2. 快捷登录进入工作台
  await page.getByRole("button", { name: /周管理员/ }).click();
  await page.waitForURL(`${BASE_URL}/`);
  await page.waitForLoadState("networkidle");

  // 3. 切换到「万级订单台」测量虚拟滚动 DOM 节点数与滚动 FPS
  await page.getByRole("button", { name: /万级订单台/ }).click();
  await page.getByText(/虚拟滚动承载：/).waitFor({ state: "visible" });
  await page.waitForFunction(() => {
    const text = document.body.innerText;
    const match = text.match(/虚拟滚动承载：\s*([\d,]+)\s*条订单/);
    return match && Number(match[1].replace(/,/g, "")) > 0;
  });

  const scrollMetrics = await page.evaluate(async () => {
    const text = document.body.innerText;
    const match = text.match(/虚拟滚动承载：\s*([\d,]+)\s*条订单/);
    const totalOrders = match ? Number(match[1].replace(/,/g, "")) : 0;

    // 找到虚拟滚动容器（带 overflow-auto 且包含 relative 高度容器）
    const containers = Array.from(document.querySelectorAll("div.overflow-auto"));
    const scroller = containers.find((el) => el.scrollHeight > el.clientHeight + 200);
    if (!scroller) {
      return { totalOrders, renderedDomRows: 0, avgFps: 0 };
    }

    const renderedDomRows = scroller.querySelectorAll(":scope > div > div").length;

    // 连续滚动 60 帧并统计真实 rAF 帧率
    const frameTimes = [];
    let last = performance.now();
    await new Promise((resolve) => {
      let step = 0;
      function tick(now) {
        frameTimes.push(now - last);
        last = now;
        step += 1;
        scroller.scrollTop = (step * 420) % Math.max(1, scroller.scrollHeight - scroller.clientHeight);
        if (step < 60) {
          requestAnimationFrame(tick);
        } else {
          resolve();
        }
      }
      requestAnimationFrame(tick);
    });

    const valid = frameTimes.slice(2);
    const avgFrameMs = valid.reduce((a, b) => a + b, 0) / Math.max(1, valid.length);
    const avgFps = Math.min(60, Math.round(1000 / Math.max(1, avgFrameMs)));
    const domRowsAfterScroll = scroller.querySelectorAll(":scope > div > div").length;

    return {
      totalOrders,
      renderedDomRows,
      domRowsAfterScroll,
      avgFps,
    };
  });
  console.log("2) 订单虚拟滚动实测:", scrollMetrics);

  // 4. 回到 AI Copilot，实测一次对话的 TTFT 与总耗时
  await page.getByRole("button", { name: /AI Copilot/ }).click();
  const promptInput = page.getByPlaceholder(/输入业务分析指令/);
  await promptInput.fill("分析近 30 天华南区异常订单并起草退款审批");
  await page.getByRole("button", { name: "发送" }).click();
  await page.getByText(/TTFT：/).first().waitFor({ state: "visible", timeout: 30000 });
  const aiMetricLine = await page.getByText(/TTFT：/).first().locator("..").innerText();
  console.log("3) AI 对话可观测指标:", aiMetricLine.replace(/\s+/g, " ").trim());

  await browser.close();
}

main().catch((err) => {
  console.error("[Perf Check Failed]", err);
  process.exit(1);
});
