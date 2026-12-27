import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';
import { advance, forecast, newGame, planWelcome } from '../../economy/game.js';
import { decodeSave, SAVE_KEY } from '../../economy/storage.js';
import { FEEDBACK_KEY } from '../../feedback.js';
import { newGame as legacyGame } from '../../game.js';
import { SAVE_KEY as LEGACY_KEY } from '../../storage.js';
import { playRoute, setPlan, villageRoute } from '../fixtures/economy.mjs';

const assetTypes = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
let server;
let url;

test.beforeAll(async () => {
  server = createServer(async (request, response) => {
    const path = request.url?.replace(/^\/settlement\//, '');
    if (!path || !/^(?:economy\/|assets\/)?[\w.-]*$/.test(path)) return response.writeHead(404).end();
    const file = path.endsWith('/') ? path + 'index.html' : path;
    const type = assetTypes[file.slice(file.lastIndexOf('.'))];
    if (!type) return response.writeHead(404).end();
    try {
      const body = await readFile(new URL('../../' + file, import.meta.url));
      response.writeHead(200, { 'Content-Type': type }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  url = 'http://127.0.0.1:' + server.address().port + '/settlement/economy/';
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

const text = (page, id) => page.locator('[data-feedback-id="' + id + '"]');
const rawSave = (page, key = SAVE_KEY) => page.evaluate((key) => localStorage.getItem(key), key);
const saved = async (page) => decodeSave(await rawSave(page));

async function select(page, selector) {
  const target = page.locator(selector);
  if (test.info().project.use.hasTouch) await target.tap();
  else await target.click();
}

async function entry(page, raw, extras = {}) {
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
  await page.goto(url);
  if (raw !== undefined || Object.keys(extras).length) {
    await page.evaluate(({ key, raw, extras }) => {
      if (raw !== undefined) localStorage.setItem(key, raw);
      for (const [slot, content] of Object.entries(extras)) localStorage.setItem(slot, content);
    }, { key: SAVE_KEY, raw, extras });
    await page.reload();
  }
  await expect(page.locator('#view-title')).toHaveText('정착지');
}

async function start(page, state) {
  await entry(page, state === undefined ? undefined : JSON.stringify(state));
  await select(page, state === undefined ? '#entry-new' : '#entry-continue');
  await expect(page).toHaveURL(url + '#village');
}

async function checkViewport(page) {
  const sizes = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth, visualViewport.width]);
  expect(sizes).toEqual(Array(3).fill(page.viewportSize().width));
}

async function confirm(page, state) {
  const expected = advance(state);
  await select(page, '#advance');
  await expect(page).toHaveURL(url + '#review');
  await expect(page.locator('#view-title')).toBeFocused();
  await expect(text(page, 'season.review.stock.value')).toHaveText(expected.food + '개');
  await expect(text(page, 'season.review.wood.stock.value')).toHaveText(expected.wood + '개');
  await checkViewport(page);
  await select(page, '#confirm-season');
  await expect(page).toHaveURL(url + '#result');
  await expect(text(page, 'last.stock.value')).toHaveText(expected.food + '개');
  await expect(text(page, 'last.wood.stock.value')).toHaveText(expected.wood + '개');
  await expect(page.locator('#confirm-season')).toHaveCount(0);
  await expect.poll(() => saved(page)).toEqual(expected);
  await checkViewport(page);
  return expected;
}

test('places and the full editor share the applied plan, and preview, cancel and confirmation agree', async ({ page }) => {
  await start(page);
  await checkViewport(page);
  await select(page, '#place-farm');
  await select(page, '[data-step="-1"][aria-controls="labor-farm"]');
  await select(page, '[data-step="1"][aria-controls="labor-clearField"]');
  await expect(page.locator('#advance')).toBeDisabled();
  expect(await saved(page)).toEqual(newGame());
  await select(page, '#apply-allocation');
  const farm = setPlan(newGame(), { farm: 3, clearField: 1 });
  expect(await saved(page)).toEqual(farm);
  await select(page, '#open-plan');
  await expect(page).toHaveURL(url + '#plan');
  await expect(page.locator('#labor-farm')).toHaveValue('3');
  await expect(page.locator('#labor-clearField')).toHaveValue('1');
  await page.locator('#labor-gather').fill('3');
  await expect(page.locator('#draft-invalid')).toContainText('채집 노동력');
  await expect(page.locator('#apply-allocation')).toBeDisabled();
  await select(page, '#reset-allocation');
  await expect(page.locator('#labor-gather')).toHaveValue('0');
  await page.locator('#labor-buildStorehouse').fill('1');
  await select(page, '.economy-preview summary');
  await expect(text(page, 'economy.draft.preview.wood.cost.value')).toHaveText('4개');
  await checkViewport(page);
  await select(page, '#apply-allocation');
  const planned = setPlan(farm, { farm: 3, clearField: 1, buildStorehouse: 2 });
  expect(await saved(page)).toEqual(planned);
  await select(page, '#advance');
  await select(page, '#cancel-season');
  await expect(page).toHaveURL(url + '#plan');
  await expect(page.locator('#advance')).toBeFocused();
  expect(await saved(page)).toEqual(planned);
  const after = await confirm(page, planned);
  expect(after.fields).toBe(5);
  expect(after.capacity).toBe(32);
  await select(page, '#finish-season');
  await select(page, '#place-woods');
  await expect(page.locator('#labor-gather')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#place-woods')).toBeFocused();
});

test('a carried over-allocation reloads and can be repaired atomically before recovery', async ({ page }) => {
  const hungry = playRoute([{ farm: 4, buildStorehouse: 2 }, { farm: 3, log: 3 }]);
  await start(page, hungry);
  await expect(page.locator('#advance')).toBeDisabled();
  await expect(text(page, 'economy.plan.invalid')).toContainText('가용 노동력 1 부족');
  await select(page, '#open-plan');
  await page.locator('#labor-farm').fill('4');
  await expect(page.locator('#apply-allocation')).toBeDisabled();
  await expect(page.locator('.economy-preview')).toBeHidden();
  await page.locator('#labor-log').fill('1');
  await expect(page.locator('#apply-allocation')).toBeEnabled();
  expect(await saved(page)).toEqual(hungry);
  await select(page, '#apply-allocation');
  const after = await confirm(page, setPlan(hungry, { farm: 4, log: 1 }));
  expect(after.hunger).toBe(0);
  expect(after.availableLabor).toBe(6);
  await expect(text(page, 'economy.last.next.labor')).toContainText('가용 노동력 6 / 기본 6');
});

test('housing distinguishes maximum supply from the retained plan and cancels an invalid welcome', async ({ page }) => {
  const { welcome, ...plan } = villageRoute[7];
  const state = setPlan(playRoute(villageRoute.slice(0, 7)), plan);
  await start(page, state);
  await select(page, '#place-home');
  await expect(text(page, 'economy.welcome.kept.value')).toContainText('부족 예상');
  await expect(text(page, 'economy.welcome.max.value')).toHaveText(forecast(state).arrival.maxSupply + '개 / 수요 32개');
  await select(page, '#welcome');
  await expect.poll(async () => (await saved(page)).welcome).toBe(true);
  await page.locator('#labor-buildHouse').fill('0');
  await select(page, '#apply-allocation');
  await expect(text(page, 'plan.welcome.cancelled')).toBeVisible();
  await expect(page.locator('#welcome')).toHaveCount(0);
  expect((await saved(page)).welcome).toBe(false);
  await page.locator('#labor-buildHouse').fill('1');
  await select(page, '#apply-allocation');
  await select(page, '#welcome');
  const after = await confirm(page, planWelcome(state, welcome));
  expect(after.households).toBe(4);
  await expect(text(page, 'last.households.value')).toHaveText('합류 1가구');
});

test('v1 raw data stays intact while damaged v2 storage and an unsaved run survive a stale replacement', async ({ page, context }) => {
  const legacy = JSON.stringify(legacyGame(), null, 2);
  await entry(page, '{broken', { [LEGACY_KEY]: legacy });
  await page.locator('#import-file').setInputFiles({ name: 'v1.json', mimeType: 'application/json', buffer: Buffer.from(legacy) });
  await expect(page.locator('#entry-message')).toContainText('v1 저장');
  expect(await rawSave(page)).toBe('{broken');
  await select(page, '#entry-protected');
  await select(page, '#open-plan');
  await page.locator('#labor-farm').fill('3');
  await select(page, '#apply-allocation');
  await expect(page.locator('#storage-notice')).toBeVisible();
  expect(await rawSave(page)).toBe('{broken');
  await select(page, '#open-save');
  await select(page, '[data-save="save"]');
  await expect(page.locator('#confirm-dialog')).toBeVisible();
  const other = await context.newPage();
  await other.goto(url);
  await other.evaluate(([key, value]) => localStorage.setItem(key, value), [SAVE_KEY, JSON.stringify(newGame())]);
  await other.close();
  await select(page, '#confirm-yes');
  await expect(page.locator('#save-message')).toContainText('다른 탭');
  expect(await rawSave(page, LEGACY_KEY)).toBe(legacy);
  expect(await saved(page)).toEqual(newGame());
  await select(page, '#save-dialog form button');
  await expect(page.locator('#labor-farm')).toHaveValue('3');
  await page.goBack();
  await page.goBack();
  await expect(page.locator('#entry-return')).toBeVisible();
  await select(page, '#entry-continue');
  await select(page, '#confirm-dialog [value="cancel"]');
  await select(page, '#entry-return');
  await expect(text(page, 'plan.work')).toHaveText('농업 3');
});

test('portable v2 files and prior feedback survive with the game protected during phrase selection', async ({ page }) => {
  const prior = {
    id: 'prior-v1-note', textId: 'entry.heading', region: '진입 화면', original: '정착지', context: { version: 'v0.3-B3-R1' },
    note: '이전 메모', createdAt: '2026-04-01T12:00:00.000Z',
  };
  const state = playRoute(villageRoute.slice(0, 2));
  await entry(page, undefined, { [FEEDBACK_KEY]: JSON.stringify([prior]) });
  await page.locator('#import-file').setInputFiles({
    name: 'v2.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(state)),
  });
  await expect(page).toHaveURL(url + '#village');
  expect(await saved(page)).toEqual(state);
  await select(page, '#open-save');
  const download = page.waitForEvent('download');
  await select(page, '[data-save="export"]');
  const file = await download;
  expect(file.suggestedFilename()).toBe('little-kingdom-settlement-v2-2.json');
  expect(decodeSave(await readFile(await file.path(), 'utf8'))).toEqual(state);
  await select(page, '#save-dialog form button');

  await select(page, '#advance');
  await select(page, '#open-feedback');
  await expect(page.locator('#feedback-list')).toContainText('이전 메모');
  await select(page, '#feedback-pick');
  await select(page, '#confirm-season');
  await expect(page.locator('#feedback-editor')).toBeVisible();
  await page.locator('#feedback-note').fill('확정 문장 검토');
  await select(page, '#feedback-editor [type="submit"]');
  expect(await saved(page)).toEqual(state);
  const feedback = JSON.parse(await rawSave(page, FEEDBACK_KEY));
  expect(feedback[0]).toEqual(prior);
  expect(feedback[1]).toMatchObject({ textId: 'season.review.confirm', context: { version: 'v0.3-C-II', turn: 2 } });
});
