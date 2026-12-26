import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';
import { advance, forecast, newGame, planWelcome, planWork } from '../../game.js';
import { FEEDBACK_KEY } from '../../feedback.js';
import { decodeSave, SAVE_KEY } from '../../storage.js';

const assets = new Map([
  ['', ['index.html', 'text/html']],
  ['app.js', ['app.js', 'text/javascript']],
  ['game.js', ['game.js', 'text/javascript']],
  ['storage.js', ['storage.js', 'text/javascript']],
  ['feedback.js', ['feedback.js', 'text/javascript']],
  ['views.js', ['views.js', 'text/javascript']],
  ['style.css', ['style.css', 'text/css']],
  ['assets/hamlet.webp', ['assets/hamlet.webp', 'image/webp']],
]);

// A v1 browser save from the B1 build after farm → store → farm → store.
const b1Save = {
  version: 1, turn: 4, households: 3, food: 14, fields: 6, capacity: 50, homes: 3, hunger: 0,
  work: 'wait', welcome: false, villageReached: false,
  last: {
    worked: 6, harvest: 6, needed: 24, consumed: 24, shortage: 0, food: 14, overflow: 0,
    work: 'store', openingFood: 32, startingHouseholds: 3, departures: 0, arrivals: 0, becameVillage: false,
  },
};

let server;
let url;

test.beforeAll(async () => {
  server = createServer(async (request, response) => {
    const asset = request.url.startsWith('/settlement/') && assets.get(request.url.slice('/settlement/'.length));
    if (!asset) {
      response.writeHead(404).end();
      return;
    }
    const [path, type] = asset;
    try {
      const body = await readFile(new URL('../../' + path, import.meta.url));
      response.writeHead(200, { 'Content-Type': type }).end(body);
    } catch {
      response.writeHead(500).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  url = 'http://127.0.0.1:' + server.address().port + '/settlement/';
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

const text = (page, id) => page.locator('[data-feedback-id="' + id + '"]');
const rawSave = (page) => page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
const saved = async (page) => decodeSave(await rawSave(page));
const number = new Intl.NumberFormat('ko-KR');
const food = (amount) => number.format(amount) + '개';

async function start(page, raw) {
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
  await page.goto(url);
  await expect(page.locator('#view-title')).toHaveText('작은 정착지');
  if (raw !== undefined) {
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [SAVE_KEY, raw]);
    await page.reload();
    await expect(page.locator('#view-title')).toBeVisible();
  }
}

async function select(page, selector) {
  const target = page.locator(selector);
  if (test.info().project.use.hasTouch) await target.tap();
  else await target.click();
}

async function openPlace(page, place) {
  await select(page, '#place-' + place);
  await expect(page).toHaveURL(url + '#' + place);
}

async function returnToVillage(page) {
  await select(page, '#return-village');
  await expect(page).toHaveURL(url);
}

async function expectProjection(page, id, balance) {
  await expect(text(page, id + '.harvest.value')).toHaveText(food(balance.harvest));
  await expect(text(page, id + '.consumed.value')).toHaveText(food(balance.consumed));
  await expect(text(page, id + '.stock.value')).toHaveText(food(balance.food));
  if (balance.shortage) await expect(text(page, id + '.needed.value')).toHaveText(food(balance.needed));
}

async function expectNoHorizontalScroll(page) {
  const dimensions = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth, visualViewport.width]);
  expect(dimensions).toEqual(Array(3).fill(page.viewportSize().width));
}

async function review(page, state) {
  await select(page, '#advance');
  await expect(page).toHaveURL(url + '#review');
  await expect(page.locator('#view-title')).toBeFocused();
  await expect(text(page, 'season.review.opening.value')).toHaveText(food(state.food));
  await expectProjection(page, 'season.review', forecast(state).current);
  await expectNoHorizontalScroll(page);
}

async function confirmSeason(page, state) {
  await select(page, '#confirm-season');
  await expect(page).toHaveURL(url + '#result');
  await expect(page.locator('#view-title')).toBeFocused();
  await expect(page.locator('#confirm-season')).toHaveCount(0);
  const expected = advance(state);
  expect(await saved(page)).toEqual(expected);
  await expect(text(page, 'last.opening.value')).toHaveText(food(expected.last.openingFood));
  await expect(text(page, 'last.harvest.value')).toHaveText('+' + food(expected.last.harvest));
  await expect(text(page, 'last.consumed.value')).toHaveText('−' + food(expected.last.consumed));
  await expect(text(page, 'last.stock.value')).toHaveText(food(expected.food));
  if (expected.last.overflow) {
    await expect(text(page, 'last.overflow.value')).toHaveText('−' + food(expected.last.overflow));
  }
  await expectNoHorizontalScroll(page);
  return expected;
}

async function finish(page) {
  await select(page, '#finish-season');
  await expect(page).toHaveURL(url);
}

test('farm candidate, navigation and cancel preserve the plan until a single confirmation', async ({ page }) => {
  await start(page);
  await expectNoHorizontalScroll(page);
  await openPlace(page, 'farm');
  const initial = newGame();
  const farm = planWork(initial, 'farm');
  await expectProjection(page, 'work.farm.forecast', forecast(farm).current);
  await expect(text(page, 'work.farm.forecast.harvest.delta')).toHaveText('(+4개)');
  await expect(text(page, 'work.farm.forecast.stock.delta')).toHaveText('(+4개)');
  await expectNoHorizontalScroll(page);
  expect(await rawSave(page)).toBeNull();
  await select(page, '#work-farm');
  expect(await saved(page)).toEqual(farm);

  await review(page, farm);
  await select(page, '#cancel-season');
  await expect(page).toHaveURL(url + '#farm');
  await expect(page.locator('#advance')).toBeFocused();
  expect(await saved(page)).toEqual(farm);

  await review(page, farm);
  await page.goBack();
  await expect(page).toHaveURL(url + '#farm');
  expect(await saved(page)).toEqual(farm);
  await returnToVillage(page);
  await expect(page.locator('#place-farm')).toBeFocused();
  await review(page, farm);
  await confirmSeason(page, farm);
  await expect(text(page, 'last.work.change.value')).toHaveText('4필지 → 5필지');
  await page.goBack();
  await expect(page).toHaveURL(url);
  await page.goForward();
  await expect(page).toHaveURL(url + '#result');
  await expect(text(page, 'last.stock.value')).toHaveText('6개');
  expect((await saved(page)).turn).toBe(1);

  await finish(page);
  await openPlace(page, 'record');
  await expect(text(page, 'last.stock.value')).toHaveText('6개');
  await expect(text(page, 'last.heading')).toHaveText('1년차 봄 결산');
  await page.reload();
  await expect(text(page, 'last.harvest.value')).toHaveText('+20개');
  expect((await saved(page)).turn).toBe(1);
});

test('working capacity, store loss and replacement are shown before changing work', async ({ page }) => {
  const afterSpring = advance(planWork(newGame(), 'farm'));
  const summer = advance(planWork(afterSpring, 'farm'));
  await start(page, JSON.stringify(summer));
  await openPlace(page, 'farm');
  await expect(text(page, 'work.farm.constraint')).toContainText('일손이 부족해');
  await expect(text(page, 'work.farm.worked.value')).toHaveText('6필지');
  await select(page, '#work-farm');
  expect((await saved(page)).fields).toBe(6);
  await returnToVillage(page);

  await openPlace(page, 'store');
  const store = planWork(summer, 'store');
  await expectProjection(page, 'work.store.forecast', forecast(store).current);
  await expect(text(page, 'work.store.forecast.stock.delta')).toHaveText('(+18개)');
  await expect(text(page, 'work.store.replace')).toContainText('농지 확대');
  await expect(text(page, 'forecast.notes')).toContainText('손실 예상');
  await select(page, '#work-store');
  expect(await saved(page)).toEqual(store);
  await expectProjection(page, 'forecast', forecast(store).current);

  await review(page, store);
  await select(page, '.wait-option summary');
  await expectProjection(page, 'work.wait.forecast', forecast(summer).current);
  await expect(text(page, 'work.wait.forecast.stock.delta')).toHaveText('(−18개)');
  expect(await saved(page)).toEqual(store);
  await select(page, '#work-wait');
  expect(await saved(page)).toEqual(summer);
  await expectProjection(page, 'season.review', forecast(summer).current);
  await expect(text(page, 'season.review.notes')).toContainText('손실 예상');
  await confirmSeason(page, summer);
  await expect(text(page, 'last.overflow.label')).toHaveText('저장 한도 초과 손실');
  await expect(text(page, 'last.work')).toHaveText('정착지 유지');
});

test('opening an old v1 save preserves house and welcome gating, cancellation and arrival timing', async ({ page }) => {
  await start(page, JSON.stringify(b1Save));
  expect(await saved(page)).toEqual(b1Save);
  await openPlace(page, 'home');
  await expect(page.locator('#welcome')).toHaveCount(0);
  await expect(text(page, 'work.welcome.unavailable')).toContainText('빈집');
  await select(page, '#work-home');
  const housing = planWork(b1Save, 'home');
  const welcoming = planWelcome(housing, true);
  await expectProjection(page, 'welcome.forecast', forecast(welcoming).next);
  await expectNoHorizontalScroll(page);
  await expect(text(page, 'welcome.forecast.consumed.delta')).toHaveText('(+8개)');
  await select(page, '#welcome');
  expect(await saved(page)).toEqual(welcoming);
  await select(page, '#welcome');
  expect(await saved(page)).toEqual(housing);
  await select(page, '#welcome');

  await returnToVillage(page);
  await openPlace(page, 'farm');
  await expect(text(page, 'work.farm.welcome')).toContainText('취소');
  expect(await saved(page)).toEqual(welcoming);
  await select(page, '#work-farm');
  await expect(text(page, 'plan.welcome.cancelled')).toContainText('취소되었습니다');
  expect(await saved(page)).toEqual(planWork(welcoming, 'farm'));
  await returnToVillage(page);

  await openPlace(page, 'home');
  await select(page, '#work-home');
  await select(page, '#welcome');
  await page.reload();
  await expect(page.locator('#welcome')).toBeChecked();
  await review(page, welcoming);
  await expect(text(page, 'season.review.welcome.value')).toHaveText('1가구');
  await confirmSeason(page, welcoming);
  await expect(text(page, 'last.work.change.value')).toHaveText('3가구 → 4가구');
  await expect(text(page, 'last.households.value')).toHaveText('3가구 → 4가구');
  await expect(text(page, 'last.notes')).toContainText('새 가구가 들어왔습니다');
});

test('a shortage distinguishes consumption from demand and the final result keeps the record', async ({ page }) => {
  let state = newGame();
  await start(page);
  for (let turn = 0; turn < 6; turn++) {
    await review(page, state);
    const result = forecast(state);
    if (result.current.shortage) {
      await expect(text(page, 'season.review.notes')).toContainText(food(result.current.shortage) + ' 부족');
    }
    if (result.departures) {
      await expect(text(page, 'season.review.notes')).toContainText(result.departures + '가구가 떠날');
    }
    state = await confirmSeason(page, state);
    if (state.last.departures) await expect(text(page, 'last.notes')).toContainText('정착지를 떠났습니다');
    if (!state.households) await expect(text(page, 'season.result.ended')).toBeVisible();
    await finish(page);
  }
  expect(state.households).toBe(0);
  await expect(page.locator('#restart')).toBeVisible();
  await expect(page.locator('#advance')).toHaveCount(0);
  await openPlace(page, 'record');
  await expect(text(page, 'last.stock.value')).toHaveText('0개');
  expect((await saved(page)).turn).toBe(6);
});

test('feedback on the confirmation button saves independently and never advances the turn', async ({ page }) => {
  await start(page, JSON.stringify(b1Save));
  await review(page, b1Save);
  const original = await rawSave(page);
  await select(page, '#open-feedback');
  await select(page, '#feedback-pick');
  await select(page, '#confirm-season');
  await expect(page.locator('#feedback-original')).toHaveText('계절 진행 확정');
  await page.locator('#feedback-note').fill('확정 버튼 문구 검증');
  await select(page, '#feedback-editor [type="submit"]');
  const records = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), FEEDBACK_KEY);
  expect(records[0]).toMatchObject({
    textId: 'season.review.confirm', context: { version: 'v0.3-B2', turn: 4, work: 'wait' },
  });
  expect(await rawSave(page)).toBe(original);
  await expect(page).toHaveURL(url + '#review');
});

test('a protected save survives planning and confirmation until the player replaces it', async ({ page }) => {
  await start(page, '{broken');
  await openPlace(page, 'farm');
  await select(page, '#work-farm');
  const plan = planWork(newGame(), 'farm');
  await review(page, plan);
  await select(page, '#confirm-season');
  await expect(page).toHaveURL(url + '#result');
  await expect(text(page, 'last.stock.value')).toHaveText('6개');
  expect(await rawSave(page)).toBe('{broken');

  await select(page, '#open-save');
  await page.locator('#import-file').setInputFiles({
    name: 'b1-settlement.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(b1Save)),
  });
  await select(page, '#confirm-dialog [value="yes"]');
  await expect(page.locator('#save-dialog')).not.toBeVisible();
  await expect.poll(() => saved(page)).toEqual(b1Save);
  await expect(text(page, 'last.stock.value')).toHaveText('14개');
});
