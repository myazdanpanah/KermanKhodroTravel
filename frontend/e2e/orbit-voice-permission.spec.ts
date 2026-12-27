import { expect, test, type Page } from '@playwright/test';

const BASE_URL = 'http://127.0.0.1:3100';
const SECRETARY = { username: 'e2e_secretary', password: 'e2e-pass-1234' };

test.use({
  // Give Chromium a fake microphone and auto-accept the microphone prompt.
  permissions: ['microphone'],
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

async function login(page: Page) {
  await page.goto(`${BASE_URL}/login`);
  await page.locator('#username').fill(SECRETARY.username);
  await page.locator('#password').fill(SECRETARY.password);
  await page.getByRole('button', { name: 'ورود', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function openDirectConversation(page: Page) {
  const token = await page.evaluate(() => {
    const raw = localStorage.getItem('nexivo-auth');
    return raw ? JSON.parse(raw)?.state?.token ?? null : null;
  });
  expect(token).toBeTruthy();
  const headers = { Authorization: `Bearer ${token}` };

  const usersResponse = await page.request.get(
    `${BASE_URL}/api/v1/messaging/users/?q=e2e_outsider`,
    { headers },
  );
  expect(usersResponse.ok()).toBeTruthy();
  const users = await usersResponse.json();
  const outsider = users.find((user: { username: string }) => user.username === 'e2e_outsider');
  expect(outsider).toBeTruthy();

  const conversationResponse = await page.request.post(
    `${BASE_URL}/api/v1/messaging/conversations/direct/`,
    { headers, data: { user_id: outsider.id } },
  );
  expect(conversationResponse.ok()).toBeTruthy();
  const conversation = await conversationResponse.json();

  await page.goto(`${BASE_URL}/orbit/${conversation.id}`);
  await expect(page.getByRole('button', { name: 'ضبط پیام صوتی' })).toBeVisible();
}

test('voice note asks the browser for microphone access and sends the recording', async ({ page }) => {
  await page.addInitScript(() => {
    const calls: MediaStreamConstraints[] = [];
    (window as unknown as { __voicePermissionCalls: MediaStreamConstraints[] }).__voicePermissionCalls = calls;
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices?.getUserMedia) return;
    const original = mediaDevices.getUserMedia.bind(mediaDevices);
    mediaDevices.getUserMedia = async (constraints?: MediaStreamConstraints) => {
      calls.push(constraints ?? {});
      return original(constraints);
    };
  });

  await login(page);
  await openDirectConversation(page);

  const audioDownloadButtons = page.locator('button[aria-label="دانلود پیام صوتی"]');
  const initialAudioCount = await audioDownloadButtons.count();

  const uploadPromise = page.waitForResponse(
    (response) =>
      response.url().includes('/api/v1/messaging/attachments/upload-init/') &&
      response.request().method() === 'POST',
  );
  const sendPromise = page.waitForResponse(
    (response) =>
      /\/api\/v1\/messaging\/conversations\/[^/]+\/messages\/$/.test(response.url()) &&
      response.request().method() === 'POST',
  );

  await page.getByRole('button', { name: 'ضبط پیام صوتی' }).click();
  const recordingBanner = page.getByText('در حال ضبط پیام صوتی… حداکثر ۵ دقیقه');
  await expect(recordingBanner).toBeVisible();

  const calls = await page.evaluate(
    () => (window as unknown as { __voicePermissionCalls: MediaStreamConstraints[] }).__voicePermissionCalls,
  );
  expect(calls).toHaveLength(1);
  expect(calls[0]).toEqual({ audio: true });

  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'پایان ضبط و ارسال' }).click();
  await expect(recordingBanner).toHaveCount(0);

  const uploadResponse = await uploadPromise;
  expect(uploadResponse.status()).toBe(201);
  const sendResponse = await sendPromise;
  expect(sendResponse.status()).toBe(201);
  const sentPayload = sendResponse.request().postDataJSON();
  expect(sentPayload.metadata?.voice).toBe(true);
  expect(sentPayload.metadata?.duration_seconds).toBeGreaterThanOrEqual(1);
  expect(sentPayload.attachment_ids).toHaveLength(1);

  await expect(audioDownloadButtons).toHaveCount(initialAudioCount + 1);
  await expect(page.locator('input[aria-label="جای پخش پیام صوتی"]').last()).toBeVisible();
  await expect(page.getByRole('button', { name: 'پخش پیام صوتی' }).last()).toBeVisible();
});

test('denied microphone access shows a clear message and does not start recording', async ({ page }) => {
  await page.addInitScript(() => {
    const calls: MediaStreamConstraints[] = [];
    (window as unknown as { __voicePermissionCalls: MediaStreamConstraints[] }).__voicePermissionCalls = calls;
    if (!navigator.mediaDevices) return;
    navigator.mediaDevices.getUserMedia = async (constraints?: MediaStreamConstraints) => {
      calls.push(constraints ?? {});
      throw new DOMException('Permission denied', 'NotAllowedError');
    };
  });

  await login(page);
  await openDirectConversation(page);

  await page.getByRole('button', { name: 'ضبط پیام صوتی' }).click();

  await expect(
    page.getByRole('alert').filter({
      hasText: 'اجازهٔ دسترسی به میکروفون داده نشد',
    }),
  ).toBeVisible();
  await expect(page.getByText('در حال ضبط پیام صوتی… حداکثر ۵ دقیقه')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'ضبط پیام صوتی' })).toBeEnabled();

  const calls = await page.evaluate(
    () => (window as unknown as { __voicePermissionCalls: MediaStreamConstraints[] }).__voicePermissionCalls,
  );
  expect(calls).toEqual([{ audio: true }]);
});

test.describe('mobile header', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test('keeps the notification bell visible and the header opaque on phones', async ({ page }) => {
    await login(page);
    await page.goto(`${BASE_URL}/erp`);

    const mainHeader = page.locator('header.nx-app-header');
    await expect(mainHeader.locator('button[aria-label^="اعلان"]')).toBeVisible();
    const mainStyle = await mainHeader.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        backgroundColor: style.backgroundColor,
        backdropFilter: style.backdropFilter || (style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter,
      };
    });
    expect(mainStyle.backgroundColor).toBe('rgb(255, 255, 255)');
    expect(mainStyle.backdropFilter || 'none').toBe('none');

    await openDirectConversation(page);
    const chatHeader = page.locator('.nx-chat-header');
    await expect(chatHeader.locator('button[aria-label^="اعلان"]')).toBeVisible();
    const chatStyle = await chatHeader.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        backgroundColor: style.backgroundColor,
        backdropFilter: style.backdropFilter || (style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter,
      };
    });
    expect(chatStyle.backgroundColor).toBe('rgb(255, 255, 255)');
    expect(chatStyle.backdropFilter || 'none').toBe('none');
  });
});
