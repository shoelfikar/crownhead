import { defineConfig } from '@playwright/test'

// BROWSER_PATH uses an installed Chromium browser instead of the one Playwright downloads.
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  timeout: 12_000,
  fullyParallel: true,
  workers: 4,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4273',
    viewport: { width: 375, height: 812 },
    reducedMotion: 'reduce',
    actionTimeout: 4_000,
    launchOptions: {
      ...(process.env.BROWSER_PATH && { executablePath: process.env.BROWSER_PATH }),
      args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : [],
    },
  },
  webServer: {
    command: 'npm run build && wrangler dev --port 4273 --persist-to test-results/server',
    url: 'http://127.0.0.1:4273',
  },
})
