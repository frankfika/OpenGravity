/**
 * Playwright E2E 配置
 *
 * 跑 e2e:
 *   pnpm e2e         (headless)
 *   pnpm e2e:ui      (interactive UI 模式)
 *   pnpm e2e:debug   (debug 单测)
 *
 * 前置:
 *   - 自动启动 web dev server(默认 :5500)
 *   - 这是浏览器 UI smoke；涉及真实 API 的流程应由 API 集成测试覆盖
 */
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? 'github' : 'list',
  // 单个用例的默认时间预算。60 秒而不是 30 秒:这些用例要在真实浏览器里
  // 加载并执行整棵懒加载依赖树,低配 runner 上单个重页面就能到 10 秒级,
  // 默认的 30 秒会把「页面还在加载」误判成失败。覆盖面大的 spec
  // (full-pages / hackathon-axe)各自再显式放宽。
  timeout: 60_000,
  expect: {
    // 「元素最终应当出现」的判定时限。默认的 5 秒对本项目偏紧:这些断言等的是
    // 「首屏渲染完成」—— 懒加载 chunk 的下载与执行、React 首次挂载、以及
    // 查询驱动的列表拿到数据后再渲染。实测低配 runner 上需要 6–10 秒。
    // 放宽只影响「等多久判定失败」,元素真的不存在时仍然会失败,只是慢一点。
    timeout: 12_000,
  },
  // 预热 Vite 开发服务器的模块图。
  //
  // vite dev 按需转换模块:浏览器首次请求某个页面时,要把整棵依赖树转换一遍。
  // 冷启动时这一步可以超过 5 秒(= expect.timeout),于是最先跑到的 spec 会以
  // 「找不到元素」失败,而重跑一次就通过(Vite 命中模块缓存)—— 与产品代码无关。
  // CI 之前靠 retries: 2 蒙混过去,代价是白烧 Actions 分钟。
  //
  // Playwright 的任务编排是 plugin setup(启动并等待 webServer)→ global setup,
  // 所以这里 dev server 一定已就绪。详见 e2e/global-setup.ts。
  // The isolated topic suite intercepts all APIs and needs no login warmup.
  globalSetup: process.env.OG_TOPICS_OFFLINE === '1' ? undefined : './e2e/global-setup.ts',

  use: {
    baseURL: 'http://127.0.0.1:5500',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  webServer: {
    // 直接跑 vite 的 JS 入口,而不是 `pnpm dev`:
    // pnpm 在执行任何脚本前都会做一次依赖状态检查,一旦 node_modules 与
    // lockfile 不一致就会尝试重装整个 workspace —— 在无 TTY 的 CI / 沙箱里
    // 这会直接以 ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY 失败,
    // 在 CI 里则白白多跑一次几分钟的 install。
    command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1',
    port: 5500,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    // CI 排障: proxy/transform 错误必须进日志,否则挂起的请求无从诊断。
    stdout: 'pipe',
    stderr: 'pipe',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile-chrome',
      use: { ...devices['Pixel 5'] },
    },
    // 后续要加:
    // { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    // { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
