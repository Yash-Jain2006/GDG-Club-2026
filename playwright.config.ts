import { defineConfig, devices } from '@playwright/test';

const PORT = 4100;

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node e2e/start-server.mjs',
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(PORT),
      DATA_DIR: '.e2e-data',
      PUBLIC_URL: 'https://techverse.test',
      ALLOWED_ORIGINS: `http://127.0.0.1:${PORT},http://localhost:${PORT}`,
      COOKIE_SECURE: 'false',
      MAIL_MODE: 'outbox',
      LOG_LEVEL: 'warn',
      SESSION_SECRET: 'e2e-session-secret-0123456789abcdefghij',
      TICKET_SECRET: 'e2e-ticket-secret-0123456789abcdefghij',
      BOOTSTRAP_ADMIN_EMAIL: 'admin@club.test',
      BOOTSTRAP_ADMIN_PASSWORD: 'correct horse battery staple',
      BOOTSTRAP_ADMIN_NAME: 'Club Admin',
    },
  },
});
