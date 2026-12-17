import { defineConfig, devices } from '@playwright/test';

const existingServer = process.env.PLAYWRIGHT_BASE_URL;
const baseURL = existingServer ?? 'http://127.0.0.1:4173';
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;

export default defineConfig({
  testDir: './tests/e2e',
  reporter: 'list',
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], launchOptions: { executablePath } },
    },
  ],
  webServer: existingServer ? undefined : {
    command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort --bypass-lock',
    url: baseURL,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
  },
});
