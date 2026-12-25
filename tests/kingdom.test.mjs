import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_LAWS, GOODS, ORDER, RULES } from '../js/config.js';
import { advanceTurn, createGame, seasonOf, summarize, totals } from '../js/kingdom.js';
import { readSave } from '../js/storage.js';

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
  assert.throws(() => readSave('{"version":2}'), /호환/);
  loaded.houses[0].cash = -4;
  assert.throws(() => readSave(JSON.stringify(loaded)), /잘못된/);
  loaded.houses[0].cash = 0;
  loaded.houses[0].land += 100;
  assert.throws(() => readSave(JSON.stringify(loaded)), /집계/);
});
