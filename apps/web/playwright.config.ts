import { defineConfig, devices } from "@playwright/test";

const port = Number.parseInt(process.env.WEB_SMOKE_PORT ?? "3100", 10);
const baseURL = `http://127.0.0.1:${Number.isFinite(port) ? port : 3100}`;

export default defineConfig({
  testDir: "./tests/smoke",
  fullyParallel: true,
  timeout: 30_000,
  expect: {
    timeout: 5_000,
  },
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  webServer: {
    command: `pnpm exec next dev --hostname 127.0.0.1 --port ${port}`,
    env: {
      NEXT_PUBLIC_API_BASE_URL: "/api",
    },
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 900 },
      },
    },
  ],
});
