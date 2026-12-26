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
let villageUrl;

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
  villageUrl = url + '#village';
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

const text = (page, id) => page.locator('[data-feedback-id="' + id + '"]');
const rawSave = (page) => page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
const saved = async (page) => decodeSave(await rawSave(page));
const number = new Intl.NumberFormat('ko-KR');
const food = (amount) => number.format(amount) + '개';

async function entry(page, raw) {
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
  await page.goto(url);
  if (raw !== undefined) {
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [SAVE_KEY, raw]);
    await page.reload();
  }
  await expect(page.locator('#view-title')).toHaveText('정착지');
}

async function start(page, raw) {
  await entry(page, raw);
  if (raw === '{broken') await select(page, '#entry-protected');
  else if (raw !== undefined) await select(page, '#entry-continue');
  else await select(page, '#entry-new');
  await expect(page).toHaveURL(villageUrl);
  await expect(page.locator('#view-title')).toHaveText('작은 정착지');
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
  await expect(page).toHaveURL(villageUrl);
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
  await expect(page).toHaveURL(villageUrl);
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
  expect(await saved(page)).toEqual(initial);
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
  await expect(page).toHaveURL(villageUrl);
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
    textId: 'season.review.confirm', context: { version: 'v0.3-B3-R1', turn: 4, work: 'wait' },
  });
  expect(await rawSave(page)).toBe(original);
  await expect(page).toHaveURL(url + '#review');
});

test('a protected save survives planning and confirmation until the player replaces it', async ({ page }) => {
  await start(page, '{broken');
  await expect(page.locator('#storage-notice')).toBeVisible();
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
  await expect(page.locator('#storage-notice')).toBeHidden();
  await expect(text(page, 'last.stock.value')).toHaveText('14개');
});

test('entry, new game, browser history and continue preserve a reserved task', async ({ page, context }) => {
  await entry(page);
  expect(await rawSave(page)).toBeNull();
  await expect(page.locator('#entry-continue')).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  await select(page, '#entry-new');
  await expect(page).toHaveURL(villageUrl);
  await expect(page.locator('#view-title')).toBeFocused();
  expect(await saved(page)).toEqual(newGame());

  await openPlace(page, 'farm');
  await select(page, '#work-farm');
  const planned = await rawSave(page);
  await returnToVillage(page);
  await page.goBack();
  await expect(page).toHaveURL(url);
  await expect(page.locator('#entry-new')).toBeFocused();
  await expect(page.locator('#entry-continue')).toHaveClass(/\bprimary\b/);
  await page.goForward();
  await expect(page).toHaveURL(villageUrl);
  await expect(text(page, 'plan.work')).toHaveText('농지 확대');
  expect(await rawSave(page)).toBe(planned);

  await page.goBack();
  await select(page, '#entry-continue');
  await expect(page).toHaveURL(villageUrl);
  await expect(page.locator('#confirm-dialog')).toBeHidden();
  await expect(text(page, 'plan.work')).toHaveText('농지 확대');
  expect(await rawSave(page)).toBe(planned);

  const reopened = await context.newPage();
  await entry(reopened);
  await expect(text(reopened, 'entry.save.summary')).toContainText('1년차 봄 · 3가구');
  await select(reopened, '#entry-continue');
  await expect(reopened).toHaveURL(villageUrl);
  await expect(text(reopened, 'plan.work')).toHaveText('농지 확대');
  expect(await rawSave(reopened)).toBe(planned);
});

test('starting over requires confirmation and a changed browser save survives a stale confirmation', async ({ page }) => {
  const old = JSON.stringify(b1Save);
  await entry(page, old);
  await select(page, '#entry-new');
  await expect(page.locator('#confirm-dialog')).toBeVisible();
  await expect(page.locator('#confirm-dialog [value="cancel"]')).toBeFocused();
  await select(page, '#confirm-dialog [value="cancel"]');
  await expect(page.locator('#confirm-dialog')).toBeHidden();
  await expect(page.locator('#entry-new')).toBeFocused();
  expect(await rawSave(page)).toBe(old);

  await select(page, '#entry-new');
  const newer = advance(b1Save);
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [SAVE_KEY, JSON.stringify(newer)]);
  await select(page, '#confirm-yes');
  await expect(text(page, 'entry.message')).toContainText('저장이 바뀌었습니다');
  expect(await saved(page)).toEqual(newer);

  await select(page, '#entry-new');
  await select(page, '#confirm-yes');
  await expect(page).toHaveURL(villageUrl);
  expect(await saved(page)).toEqual(newGame());

  await openPlace(page, 'farm');
  await select(page, '#work-farm');
  await select(page, '#open-save');
  await select(page, '[data-save="restart"]');
  await select(page, '#confirm-yes');
  await expect(page).toHaveURL(villageUrl);
  await expect(page.locator('#view-title')).toBeFocused();
  expect(await saved(page)).toEqual(newGame());
});

async function chooseFile(page, raw) {
  await page.locator('#import-file').setInputFiles({
    name: 'settlement-v1.json', mimeType: 'application/json', buffer: Buffer.from(raw),
  });
}

test('entry rejects a malformed file, then imports and exports a compatible v1 save', async ({ page }) => {
  await entry(page);
  await chooseFile(page, 'bad JSON');
  await expect(text(page, 'entry.message')).toContainText('JSON');
  expect(await rawSave(page)).toBeNull();

  const chooser = page.waitForEvent('filechooser');
  await select(page, '#entry-import');
  await (await chooser).setFiles({
    name: 'settlement-v1.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(b1Save)),
  });
  await expect(page).toHaveURL(villageUrl);
  expect(await saved(page)).toEqual(b1Save);

  await select(page, '#open-save');
  const download = page.waitForEvent('download');
  await select(page, '[data-save="export"]');
  const file = await download;
  expect(file.suggestedFilename()).toBe('little-kingdom-settlement-4.json');
  expect(decodeSave(await readFile(await file.path(), 'utf8'))).toEqual(b1Save);
});

test('damaged storage stays intact without consent and a valid entry import repairs it', async ({ page }) => {
  const damaged = '{broken';
  await entry(page, damaged);
  await expect(text(page, 'entry.save.damaged')).toBeVisible();
  await expect(page.locator('#entry-continue')).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  expect(await rawSave(page)).toBe(damaged);
  await select(page, '#entry-new');
  await expect(text(page, 'save.confirm.detail')).toContainText('손상된');
  await select(page, '#confirm-dialog [value="cancel"]');
  expect(await rawSave(page)).toBe(damaged);

  const raw = JSON.stringify(b1Save);
  await chooseFile(page, raw);
  await expect(page.locator('#confirm-dialog')).toBeVisible();
  await select(page, '#confirm-dialog [value="cancel"]');
  expect(await rawSave(page)).toBe(damaged);

  await chooseFile(page, raw);
  await select(page, '#confirm-yes');
  await expect(page).toHaveURL(villageUrl);
  expect(await saved(page)).toEqual(b1Save);
  await expect(page.locator('#storage-notice')).toBeHidden();
});

test('next-season shortage matches the engine and repeated activation advances only once', async ({ page }) => {
  const autumn = advance(advance(newGame()));
  await start(page, JSON.stringify(autumn));
  const next = forecast(autumn).next;
  expect(next.shortage).toBeGreaterThan(0);
  await review(page, autumn);
  await expect(text(page, 'season.review.shortage')).toContainText(food(next.shortage) + '가 부족');
  await expect(text(page, 'season.review.shortage')).toContainText('작업 없이');

  await page.locator('#confirm-season').evaluate((button) => {
    button.click();
    button.click();
  });
  await expect(page).toHaveURL(url + '#result');
  await expect(text(page, 'season.result.shortage')).toContainText(food(next.shortage) + '가 부족');
  expect(await saved(page)).toEqual(advance(autumn));
});

test('back from review restores warehouse scroll and focus without rewriting the save', async ({ page }) => {
  await start(page, JSON.stringify(b1Save));
  await openPlace(page, 'store');
  await page.locator('#advance').focus();
  const scroll = await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    return window.scrollY;
  });
  if (test.info().project.use.hasTouch) expect(scroll).toBeGreaterThan(0);
  const before = await rawSave(page);
  await review(page, b1Save);
  await page.goBack();
  await expect(page).toHaveURL(url + '#store');
  await expect(page.locator('#advance')).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scroll);
  expect(await rawSave(page)).toBe(before);
});

test('picking an entry action leaves game storage untouched and retains older feedback', async ({ page }) => {
  await entry(page);
  const old = {
    id: 'legacy-note', textId: 'hero.guidance', region: '정착지 전경', original: '첫 겨울을 준비하세요.',
    context: { version: 'v0.3-B2', season: '1년차 봄' }, note: '기존 문장 의견', createdAt: '2026-01-01T00:00:00.000Z',
  };
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [FEEDBACK_KEY, JSON.stringify([old])]);
  await page.reload();
  await select(page, '#open-feedback');
  await select(page, '#feedback-pick');
  if (test.info().project.name === 'desktop') {
    await page.locator('#entry-new').focus();
    await page.keyboard.press('Enter');
  } else {
    await select(page, '#entry-new');
  }
  await expect(page.locator('#feedback-original')).toHaveText('새 게임');
  await page.locator('#feedback-note').fill('진입 화면 문구 의견');
  await select(page, '#feedback-editor [type="submit"]');
  const records = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), FEEDBACK_KEY);
  expect(records[0]).toEqual(old);
  expect(records[1]).toMatchObject({ textId: 'entry.new', context: { version: 'v0.3-B3-R1', season: '진입 화면' } });
  expect(await rawSave(page)).toBeNull();
  await expect(page).toHaveURL(url);
});

test('protected play keeps its season and plan on cancel and starts over only after approval', async ({ page }) => {
  const damaged = '{broken';
  await start(page, damaged);
  await openPlace(page, 'farm');
  await select(page, '#work-farm');
  await returnToVillage(page);
  await review(page, planWork(newGame(), 'farm'));
  await select(page, '#confirm-season');
  await finish(page);
  await openPlace(page, 'store');
  await select(page, '#work-store');
  await returnToVillage(page);
  await page.goBack();
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(url);

  await select(page, '#entry-protected');
  await expect(page.locator('#confirm-dialog')).toBeVisible();
  await expect(text(page, 'save.confirm.detail')).toHaveText('저장되지 않은 진행 내용과 작업 계획이 사라집니다.');
  await expectNoHorizontalScroll(page);
  await select(page, '#confirm-dialog [value="cancel"]');
  await expect(page.locator('#entry-protected')).toBeFocused();
  await select(page, '#entry-return');
  await expect(text(page, 'hero.season')).toHaveText('1년차 여름');
  await expect(text(page, 'stat.food.value')).toHaveText('6개');
  await expect(text(page, 'plan.work')).toHaveText('저장 시설 확충');
  expect(await rawSave(page)).toBe(damaged);

  await page.goBack();
  await select(page, '#entry-protected');
  await select(page, '#confirm-yes');
  await expect(page).toHaveURL(villageUrl);
  await expect(text(page, 'hero.season')).toHaveText('1년차 봄');
  await expect(text(page, 'plan.work')).toHaveText('정착지 유지');
  await expect(page.locator('#storage-notice')).toBeVisible();
  expect(await rawSave(page)).toBe(damaged);
});

test('continue protects the unsaved plan after an automatic write fails', async ({ page }) => {
  const original = JSON.stringify(b1Save);
  await start(page, original);
  await page.evaluate((key) => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException('Save unavailable', 'QuotaExceededError');
      return setItem.call(this, name, value);
    };
  }, SAVE_KEY);
  await openPlace(page, 'home');
  await select(page, '#work-home');
  await select(page, '#welcome');
  await expect(page.locator('#storage-notice')).toBeVisible();
  await returnToVillage(page);
  await page.goBack();

  await select(page, '#entry-continue');
  await expect(page.locator('#confirm-dialog')).toBeVisible();
  await select(page, '#confirm-dialog [value="cancel"]');
  await select(page, '#entry-return');
  await expect(text(page, 'plan.work')).toHaveText('거주 공간 확대');
  await expect(text(page, 'plan.welcome')).toContainText('새 가구 맞이하기');
  expect(await rawSave(page)).toBe(original);

  await page.goBack();
  await select(page, '#entry-continue');
  await select(page, '#confirm-yes');
  await expect(page).toHaveURL(villageUrl);
  await expect(text(page, 'plan.work')).toHaveText('정착지 유지');
  await expect(text(page, 'plan.welcome')).toHaveCount(0);
  await expect(page.locator('#storage-notice')).toBeHidden();
  expect(await rawSave(page)).toBe(original);
});

test('a different tab changes the save during confirmation without replacing current play', async ({ page, context }) => {
  await start(page, JSON.stringify(b1Save));
  const other = await context.newPage();
  await entry(other);
  await page.bringToFront();
  const spring = advance(b1Save);
  const summer = advance(spring);
  const autumn = advance(summer);
  async function writeFromOtherTab(game) {
    await other.evaluate(([key, raw]) => localStorage.setItem(key, raw), [SAVE_KEY, JSON.stringify(game)]);
  }

  await writeFromOtherTab(spring);
  await openPlace(page, 'farm');
  await select(page, '#work-farm');
  await expect(page.locator('#storage-notice')).toBeVisible();
  expect(await saved(page)).toEqual(spring);
  await returnToVillage(page);
  await page.goBack();

  await select(page, '#entry-continue');
  await expect(page.locator('#confirm-dialog')).toBeVisible();
  await writeFromOtherTab(summer);
  await select(page, '#confirm-dialog [value="cancel"]');
  await expect(text(page, 'entry.save.summary')).toContainText('2년차 가을');
  await expect(page.locator('#entry-return')).toBeVisible();

  await select(page, '#entry-continue');
  await expect(page.locator('#confirm-dialog')).toBeVisible();
  await writeFromOtherTab(autumn);
  await select(page, '#confirm-yes');
  await expect(page).toHaveURL(url);
  await expect(text(page, 'entry.message')).toContainText('저장이 바뀌었습니다');
  await expect(text(page, 'entry.save.summary')).toContainText('2년차 겨울');
  expect(await saved(page)).toEqual(autumn);

  await select(page, '#entry-return');
  await expect(text(page, 'hero.season')).toHaveText('2년차 봄');
  await expect(text(page, 'plan.work')).toHaveText('농지 확대');
  await page.goBack();
  await select(page, '#entry-continue');
  await select(page, '#confirm-yes');
  await expect(page).toHaveURL(villageUrl);
  await expect(text(page, 'hero.season')).toHaveText('2년차 겨울');
  expect(await saved(page)).toEqual(autumn);
});
