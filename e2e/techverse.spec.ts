import { expect, test, type Page } from '@playwright/test';

const ADMIN = { email: 'admin@club.test', password: 'correct horse battery staple' };

test.describe.configure({ mode: 'serial' });

const problems = new Map<Page, string[]>();

function watch(page: Page): void {
  const list: string[] = [];
  problems.set(page, list);
  page.on('pageerror', (error) => list.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') list.push(`console: ${message.text()}`);
  });
}

function expectClean(page: Page): void {
  const list = (problems.get(page) ?? []).filter((message) => !message.includes('status of 409'));
  expect(list).toEqual([]);
}

async function signIn(page: Page): Promise<void> {
  await page.goto('/admin/login');
  await page.getByLabel('Email').fill(ADMIN.email);
  await page.getByLabel('Password').fill(ADMIN.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/admin');
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
}

test('the public site shows event names and keeps everything else classified', async ({ page }) => {
  watch(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Details drop when the countdown ends');
  await expect(page.getByRole('heading', { name: 'Mentor Session' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hackathon' })).toBeVisible();
  await expect(page.getByText('Classified').first()).toBeVisible();

  const body = await page.locator('body').innerText();
  for (const secret of ['Seminar Hall', 'Main Block', 'Small-group mentoring', 'build sprint', 'Bring your questions']) {
    expect(body).not.toContain(secret);
  }

  await page.goto('/events/mentor-session');
  await expect(page.getByRole('heading', { level: 1, name: 'Mentor Session' })).toBeVisible();
  await expect(page.getByText('Details drop in')).toBeVisible();
  await expect(page.getByText(/Scheduled for 20 Jan 2027/)).toBeVisible();
  await expect(page.getByText('Registration opens once the club reveals the date')).toBeVisible();
  await expect(page.getByLabel('Full name')).toHaveCount(0);
  expectClean(page);
});

test('an admin reveal appears on the public site with no rebuild', async ({ page }) => {
  watch(page);
  await signIn(page);
  await page.goto('/admin/events/mentor-session');
  await page.getByRole('tab', { name: 'Reveal' }).click();
  await page.getByText('Date', { exact: true }).click();
  await page.getByRole('button', { name: 'Save event' }).click();
  await page.waitForURL('**/admin/events');

  await page.goto('/events/mentor-session');
  await expect(page.getByText('Sat, 30 Jan 2027')).toBeVisible();
  await expect(page.getByText('Seminar Hall, Medicaps University')).toHaveCount(0);
  await expect(page.getByText('11:00 AM to 1:00 PM')).toHaveCount(0);
  expectClean(page);
});

test('a student registers, confirms by email, gets a QR pass and is checked in', async ({ page, browser }) => {
  watch(page);
  await signIn(page);
  await page.goto('/admin/events/mentor-session');
  await page.getByRole('tab', { name: 'Reveal' }).click();
  await page.getByRole('button', { name: 'Reveal everything' }).click();
  await page.getByRole('button', { name: 'Save event' }).click();
  await page.waitForURL('**/admin/events');

  const student = await (await browser.newContext()).newPage();
  watch(student);
  await student.goto('/events/mentor-session');
  await expect(student.getByText('Sat, 30 Jan 2027')).toBeVisible();
  await student.getByLabel('Full name').fill('Asha Rao');
  await student.getByLabel('Email').fill('asha@student.test');
  await student.getByLabel('Roll number').fill('EN23CS001');
  await student.getByLabel('Department').fill('CSE');
  await student.getByLabel('Year').fill('3rd');
  await student.getByRole('button', { name: 'Reserve my seat' }).click();
  await expect(student.getByText('Request received')).toBeVisible();

  await page.goto('/admin/outbox');
  const mail = page.locator('div.brutal', { hasText: 'asha@student.test' }).first();
  await expect(mail).toBeVisible();
  const text = (await mail.locator('pre').innerText()).replace(/\s+/g, '');
  const verifyPath = /\/verify\?token=[a-f0-9]{64}/.exec(text)?.[0];
  expect(verifyPath).toBeTruthy();

  await student.goto(verifyPath!);
  await student.waitForURL('**/pass/**');
  await expect(student.getByAltText('QR code for your event pass')).toBeVisible();
  await expect(student.getByText('Asha Rao')).toBeVisible();
  const code = (await student.locator('p.font-mono').first().innerText()).trim();
  expect(code).toMatch(/^[A-Z0-9]{16}$/);

  await page.goto('/admin/checkin');
  await page.locator('#checkin-code').fill(code);
  await page.getByRole('button', { name: 'Check in' }).click();
  await expect(page.getByRole('heading', { name: 'Checked in' })).toBeVisible();
  await expect(page.getByText('asha@student.test')).toBeVisible();

  await page.locator('#checkin-code').fill(code);
  await page.getByRole('button', { name: 'Check in' }).click();
  await expect(page.getByRole('heading', { name: 'Not checked in' })).toBeVisible();

  await student.reload();
  await expect(student.getByText(/Checked in at/)).toBeVisible();

  await page.goto('/admin/registrations?event=mentor-session');
  await expect(page.getByRole('cell', { name: 'Asha Rao' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Registrations CSV/ })).toHaveAttribute('href', '/api/admin/events/mentor-session/registrations.csv');
  expectClean(page);
  expectClean(student);
});

test('content added in the dashboard shows up on the public site', async ({ page }) => {
  watch(page);
  await signIn(page);
  await page.goto('/admin/announcements');
  await page.getByRole('button', { name: 'New announcement' }).click();
  await page.getByLabel('Title').fill('Registrations are open');
  await page.getByLabel('Body').fill('Mentor Session seats are live.');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'Registrations are open' })).toBeVisible();

  await page.goto('/announcements');
  await expect(page.getByRole('heading', { name: 'Registrations are open' })).toBeVisible();
  expectClean(page);
});

test('visitors are kept out of the dashboard and the layout holds on a phone', async ({ page }) => {
  watch(page);
  await page.goto('/admin');
  await page.waitForURL('**/admin/login');
  await expect(page.getByRole('heading', { name: 'Organizer sign-in' })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ['/', '/events', '/events/mentor-session', '/lookup', '/admin/login']) {
    await page.goto(route);
    await expect(page.locator('h1').first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `horizontal overflow on ${route}`).toBeLessThanOrEqual(0);
  }
  expectClean(page);
});
