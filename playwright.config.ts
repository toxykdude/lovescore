import { defineConfig } from '@playwright/test'

// Two end-to-end targets, both against production builds (`npm run build` first):
//   demo       – `vite preview` on :4173 (no backend, demo mode)
//   selfhosted – the all-in-one server on :3100 with a throw-away data dir
// Set CHROME_PATH to use a system Chrome instead of Playwright's bundled browser.
export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: {
    viewport: { width: 390, height: 844 },
    trace: 'retain-on-failure',
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  },
  projects: [
    { name: 'demo', testMatch: /app\.spec\.ts/, use: { baseURL: 'http://localhost:4173' } },
    { name: 'selfhosted', testMatch: /selfhosted\.spec\.ts/, use: { baseURL: 'http://localhost:3100' } },
  ],
  webServer: [
    {
      command: 'npm run preview',
      url: 'http://localhost:4173',
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: 'rm -rf .e2e-server-data && DATA_DIR=.e2e-server-data PORT=3100 node --disable-warning=ExperimentalWarning dist-server/server/index.js',
      url: 'http://localhost:3100/api/health',
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
})
