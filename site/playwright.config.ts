import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 20_000 }, // drawing maps without a graphics card is slow on a busy computer
  fullyParallel: true,
  use: {
    baseURL: "http://localhost:5311",
    channel: "chrome",
    viewport: { width: 1280, height: 860 },
    launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
  },
  webServer: { command: "npm run dev", url: "http://localhost:5311", reuseExistingServer: true },
});
