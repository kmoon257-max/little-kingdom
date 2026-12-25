import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_LAWS, GOODS, ORDER, RULES, VERSION } from '../js/config.js';
import { advanceTurn, createGame, levelOf, seasonOf, summarize, totals } from '../js/kingdom.js';
import { createLocalSaves, readSave } from '../js/storage.js';
import { laws, overview, reports, treasury } from '../js/views.js';

const sum = (items, field) => items.reduce((total, item) => total + item[field], 0);

test('a new kingdom has the requested population, occupations and social classes', () => {
  const state = createGame();
  const summary = summarize(state);
  assert.equal(summary.population, 1000);
  assert.equal(summary.households, 250);
  assert.deepEqual(ORDER.map((type) => summary.groups[type].households), [175, 50, 20, 5]);
  assert.deepEqual(ORDER.map((type) => summary.occupations[type]), [175, 50, 20, 5]);
  assert.deepEqual(seasonOf(4), { year: 2, season: 0 });
  assert.equal(state.treasury, RULES.startTreasury);
});

for (const [name, policies] of [
  ['default', {}],
  ['open markets', { labor: 'open', land: 'open', relief: 'broad', budget: 600 }],
  ['restricted markets', { labor: 'fixed', land: 'frozen', relief: 'off', budget: 0 }],
]) {
  test(`100 turns conserve cash, goods and land under ${name} policies`, () => {
    const state = createGame();
    Object.assign(state.laws, policies);
    let movements = 0;
    for (let turn = 1; turn <= 100; turn++) {
      const before = totals(state);
      const original = state.houses.map((house) => ({ cash: house.cash, land: house.land, job: house.job, social: house.social }));
      const treasury = state.treasury;
      const report = advanceTurn(state);
      const after = summarize(state);
      assert.equal(state.turn, turn);
      assert.equal(after.population, before.population);
      assert.equal(after.cash, before.cash);
      assert.equal(after.land, before.land);
      assert.equal(state.treasury, treasury + report.tax - report.relief);
      assert.equal(sum(state.houses, 'leased'), sum(state.houses, 'letOut'));
      assert.equal(sum(Object.values(after.groups), 'cash') + state.treasury, after.cash);
      assert.equal(sum(Object.values(after.groups), 'households'), 250);
      assert.equal(Object.values(report.taxByClass).reduce((total, tax) => total + tax, 0), report.tax);
      assert.ok(report.relief <= state.laws.budget);

      let saleRevenue = 0;
      let wholesaleSpending = 0;
      let retailSpending = 0;
      for (const good of GOODS) {
        const market = report.market[good];
        assert.equal(after[good], before[good] + report.made[good] - report.used[good]);
        assert.ok(market.sold <= market.demand && market.wholesale <= market.supply);
        wholesaleSpending += market.wholesale * market.wholesalePrice;
        retailSpending += market.sold * market.price;
        saleRevenue += market.wholesale * market.wholesalePrice + market.sold * market.price;
      }

      const cashFromLand = new Map();
      const plots = new Map();
      for (const trade of report.landSales) {
        assert.notEqual(trade.buyer, trade.seller);
        if (state.laws.land === 'restricted') assert.equal(original[trade.buyer - 1].social, 'landlord');
        cashFromLand.set(trade.buyer, (cashFromLand.get(trade.buyer) ?? 0) - trade.price);
        cashFromLand.set(trade.seller, (cashFromLand.get(trade.seller) ?? 0) + trade.price);
        plots.set(trade.buyer, (plots.get(trade.buyer) ?? 0) + trade.plots);
        plots.set(trade.seller, (plots.get(trade.seller) ?? 0) - trade.plots);
      }

      let changed = 0;
      for (const house of state.houses) {
        const old = original[house.id - 1];
        const a = house.last;
        assert.equal(house.social, old.social);
        if (house.job !== old.job) {
          changed++;
          if (state.laws.labor === 'guild') assert.ok([house.job, old.job].every((job) => ['farmer', 'artisan'].includes(job)));
        }
        assert.ok(house.cash >= 0 && house.land >= 0 && house.letOut <= house.land);
        assert.ok(GOODS.every((good) => house.stock[good] >= 0));
        assert.equal(house.land, old.land + (plots.get(house.id) ?? 0));
        assert.equal(house.cash - old.cash, a.savings);
        assert.equal(a.savings, a.sales - a.wholesale - a.purchases + a.rentIn - a.rentOut - a.tax + a.aid + (cashFromLand.get(house.id) ?? 0));
      }

      const accounts = state.houses.map((house) => house.last);
      assert.equal(sum(accounts, 'sales'), saleRevenue);
      assert.equal(sum(accounts, 'wholesale'), wholesaleSpending);
      assert.equal(sum(accounts, 'purchases'), retailSpending);
      assert.equal(sum(accounts, 'rentIn'), report.rent);
      assert.equal(sum(accounts, 'rentOut'), report.rent);
      assert.equal(sum(accounts, 'aid'), report.relief);
      assert.equal(sum(accounts, 'tax'), report.tax);
      assert.equal(changed, report.moves.length);
      movements += changed;
      if (state.laws.labor === 'fixed') assert.equal(changed, 0);
      if (state.laws.land === 'frozen') assert.equal(report.landSales.length, 0);
      if (state.laws.relief === 'off') assert.equal(report.relief, 0);
    }
    if (policies.labor === 'open') assert.ok(movements > 0);
    assert.equal(state.reports.length, RULES.reportLimit);
    assert.deepEqual(readSave(JSON.stringify(state)), state);
  });
}

test('tax edits take effect on the next turn and change levied amounts', () => {
  const state = createGame();
  const baseline = advanceTurn(createGame());
  state.laws.taxes = Object.fromEntries(ORDER.map((type) => [type, 0]));
  assert.deepEqual(state.appliedLaws, DEFAULT_LAWS);
  const report = advanceTurn(state);
  assert.ok(baseline.tax > 0);
  assert.equal(report.tax, 0);
  assert.ok(report.lawsChanged);
  assert.deepEqual(state.appliedLaws.taxes, state.laws.taxes);
});

test('shortages raise food prices relative to an abundant opening market', () => {
  const normal = createGame();
  const shortage = createGame();
  for (const house of shortage.houses) {
    if (house.job === 'farmer') house.job = 'artisan';
    house.stock.food = 0;
  }
  const scarce = advanceTurn(shortage).market.food;
  const supplied = advanceTurn(normal).market.food;
  assert.ok(scarce.demand > supplied.demand && scarce.supply < supplied.supply);
  assert.ok(scarce.price > normal.prices.food);
  assert.equal(scarce.sold, 0);
});

test('open land law permits commoners to buy; frozen law blocks all transactions', () => {
  const accepted = Object.fromEntries(['restricted', 'open', 'frozen'].map((mode) => {
    const state = createGame();
    state.laws.land = mode;
    state.houses[0].cash = 600;
    state.houses[1].cash = 0;
    return [mode, advanceTurn(state).landSales.filter((sale) => state.houses[sale.buyer - 1].social !== 'landlord')];
  }));
  assert.equal(accepted.restricted.length, 0);
  assert.ok(accepted.open.length > 0);
  assert.equal(accepted.frozen.length, 0);
});

test('relief eligibility and budget affect real transfers from the treasury', () => {
  const cases = [['off', 100], ['targeted', 100], ['broad', 100], ['broad', 1]];
  const reports = cases.map(([relief, budget]) => {
    const state = createGame();
    state.laws.relief = relief;
    state.laws.budget = budget;
    Object.assign(state.houses[0], { cash: 0, stock: { food: 12, wares: 4 }, land: 0 });
    Object.assign(state.houses[1], { cash: 0, stock: { food: 0, wares: 0 }, land: 0 });
    const result = advanceTurn(state);
    return { result, fullHouse: state.houses[0], hungryHouse: state.houses[1] };
  });
  assert.equal(reports[0].result.relief, 0);
  assert.equal(reports[1].fullHouse.last.aid, 0);
  assert.ok(reports[1].hungryHouse.last.aid > 0);
  assert.ok(reports[2].fullHouse.last.aid > 0);
  assert.equal(reports[3].result.relief, 1);
});

test('a portable save validates and resumes deterministically', () => {
  const state = createGame();
  for (let turn = 0; turn < 26; turn++) advanceTurn(state);
  state.laws.land = 'open';
  const loaded = readSave(JSON.stringify(state, null, 2));
  assert.deepEqual(loaded, state);
  assert.deepEqual(advanceTurn(loaded), advanceTurn(state));
  assert.throws(() => readSave('{broken'), /JSON/);
  assert.throws(() => readSave(JSON.stringify({ version: VERSION + 1 })), /호환/);
  loaded.houses[0].cash = -4;
  assert.throws(() => readSave(JSON.stringify(loaded)), /잘못된/);
  loaded.houses[0].cash = 0;
  loaded.houses[0].land += 100;
  assert.throws(() => readSave(JSON.stringify(loaded)), /집계/);
});

function playUntilLandSale() {
  const state = createGame();
  state.laws.land = 'open';
  for (let turn = 0; turn < 8; turn++) {
    const priorSatisfaction = state.houses.map((house) => house.satisfaction);
    const report = advanceTurn(state);
    if (report.landSales.length) return { state, report, priorSatisfaction };
  }
  assert.fail('Expected land sales with the open land law');
}

test('land sales affect the same turn household wellbeing and report totals', () => {
  const { state, report, priorSatisfaction } = playUntilLandSale();
  let levelsChanged = 0;
  for (const sale of report.landSales) {
    for (const [id, cashChange] of [[sale.buyer, -sale.price], [sale.seller, sale.price]]) {
      const house = state.houses[id - 1];
      const target = Math.max(5, house.level - (1 - house.coverage.food) * 16);
      assert.equal(house.level, levelOf(house));
      assert.equal(house.satisfaction, Math.round(priorSatisfaction[id - 1] * RULES.satisfactionMomentum
        + target * (1 - RULES.satisfactionMomentum)));
      if (house.level !== levelOf(house, house.cash - cashChange)) levelsChanged++;
    }
  }
  assert.ok(levelsChanged > 0);
  const summary = summarize(state);
  assert.equal(report.level, summary.level);
  assert.equal(report.satisfaction, summary.satisfaction);
  assert.deepEqual(report.groups, summary.groups);
});

test('v0.1 saves with pre-sale levels migrate while retaining past reports and satisfaction', () => {
  const { state, report } = playUntilLandSale();
  state.version = 1;
  for (const { buyer, seller, price } of report.landSales) {
    const purchasing = state.houses[buyer - 1];
    const selling = state.houses[seller - 1];
    purchasing.level = levelOf(purchasing, purchasing.cash + price);
    selling.level = levelOf(selling, selling.cash - price);
  }
  const legacy = summarize(state);
  report.level = legacy.level;
  report.groups = legacy.groups;
  const text = JSON.stringify(state);
  const loaded = readSave(text);
  assert.equal(loaded.version, VERSION);
  assert.ok(loaded.houses.some((house, index) => house.level !== state.houses[index].level));
  assert.ok(loaded.houses.every((house) => house.level === levelOf(house)));
  assert.deepEqual(loaded.houses.map((house) => house.satisfaction), state.houses.map((house) => house.satisfaction));
  assert.deepEqual(loaded.reports.slice(1), state.reports.slice(1));
  assert.deepEqual(loaded.reports[0].groups, summarize(loaded).groups);
  assert.deepEqual(readSave(JSON.stringify(loaded)), loaded);
});

test('valid-shaped saves with inconsistent state, accounts or history are rejected', () => {
  const { state } = playUntilLandSale();
  const latest = (data) => data.reports[0];
  for (const [name, corrupt] of [
    ['currency supply', (data) => { data.treasury++; }],
    ['fixed household sizes', (data) => { data.houses[0].members++; data.houses[1].members--; }],
    ['lease capacity', (data) => { data.houses[0].leased--; data.houses[175].leased++; }],
    ['closing market price', (data) => { data.prices.food = RULES.priceLimit.food[1]; }],
    ['household savings', (data) => { data.houses[0].last.savings++; }],
    ['current poverty', (data) => { latest(data).poor++; }],
    ['commodity balance', (data) => { latest(data).made.food++; }],
    ['treasury delta', (data) => { latest(data).treasuryChange++; }],
    ['duplicate land participants', (data) => { const sale = latest(data).landSales[0]; sale.seller = sale.buyer; }],
    ['history continuity', (data) => { latest(data).previousPrices.food = RULES.priceLimit.food[1]; }],
  ]) {
    const copy = structuredClone(state);
    corrupt(copy);
    assert.throws(() => readSave(JSON.stringify(copy)), /저장 데이터/, name);
  }
});

test('failed browser and file loads pause automatic saving until explicit recovery', () => {
  const state = createGame();
  let raw = '';
  const local = createLocalSaves(() => ({
    getItem(key) { assert.equal(key, 'little-kingdom:v1'); return raw; },
    setItem(key, value) { assert.equal(key, 'little-kingdom:v1'); raw = value; },
  }));
  assert.throws(() => local.load(), /JSON/);
  assert.ok(local.paused);
  advanceTurn(state);
  assert.equal(local.save(state), false);
  assert.equal(raw, '');
  assert.ok(local.save(state, true));
  assert.ok(!local.paused);
  const previous = raw;

  // File validation fails before replacement. The application pauses this slot as well.
  assert.throws(() => readSave('{broken'), /JSON/);
  local.pause();
  advanceTurn(state);
  assert.equal(local.save(state), false);
  assert.equal(raw, previous);
  assert.equal(local.load().turn, 1);
  assert.ok(!local.paused);
  assert.ok(local.save(state));
  assert.equal(JSON.parse(raw).turn, 2);
});

test('relief and poverty use cash even when the household owns valuable land', () => {
  const state = createGame();
  state.laws.land = 'frozen';
  const house = state.houses[0];
  const cutoff = RULES.reliefBelowCash;
  house.cash = cutoff;
  assert.equal(summarize(state).poor, 0);
  house.cash--;
  assert.equal(summarize(state).poor, 1);
  house.cash = 0;
  house.stock = { food: 0, wares: 0 };
  advanceTurn(state);
  assert.ok(house.last.aid > 0);
  assert.ok(house.cash + house.land * RULES.landPrice >= cutoff);
  assert.match(overview(state), new RegExp(`보유 현금 ${cutoff}닢 미만`));
  assert.match(laws(state), new RegExp(`보유 현금이 ${cutoff}닢 미만이고 식량이나 생활 물품 소비가 부족한`));
  assert.match(treasury(state), /보유 현금이 적은 순서/);
  assert.match(reports(state, {}), new RegExp(`계절 말 보유 현금 ${cutoff}닢 미만`));
});
