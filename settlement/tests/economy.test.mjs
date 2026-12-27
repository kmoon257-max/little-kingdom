import assert from 'node:assert/strict';
import test from 'node:test';
import { advance, forecast, newGame, outlook, planWelcome, planWork, reviewPlan } from '../economy/game.js';
import { decodeSave, SAVE_KEY } from '../economy/storage.js';
import { newGame as legacyGame } from '../game.js';
import { SAVE_KEY as LEGACY_SAVE_KEY } from '../storage.js';
import { playRoute, setPlan, villageRoute } from './fixtures/economy.mjs';

const roundTrip = (state) => decodeSave(JSON.stringify(state));

test('the initial v2 season uses the approved population, resources and seasonal yields', () => {
  const start = newGame();
  assert.deepEqual(
    [start.turn, start.households, start.availableLabor, start.food, start.wood, start.fields, start.capacity, start.homes],
    [0, 3, 6, 12, 4, 4, 14, 3],
  );
  assert.deepEqual(start.plan, { farm: 4 });
  assert.equal(reviewPlan(start).unassignedLabor, 2);
  for (const [turn, [farm, gather]] of [[4, 2], [6, 3], [8, 3], [1, 1]].entries()) {
    const state = setPlan({ ...start, turn }, { farm: 2, gather: 2, log: 2 });
    const { current } = forecast(state);
    assert.deepEqual([current.farmFood, current.gatheredFood, current.loggedWood, current.needed], [farm * 2, gather * 2, 4, 24]);
  }
});

test('plans validate labor, construction units and starting wood before forecast or confirmation', () => {
  const start = Object.freeze(newGame());
  Object.freeze(start.plan);
  assert.throws(() => planWork(start, { gather: 3 }), /Invalid labor count/);
  assert.throws(() => planWork(start, { farm: 5, log: 2 }), /exceeds available/);
  assert.throws(() => planWork(start, { buildHouse: 1 }), /Invalid labor count/);
  const invalid = { ...start, plan: { log: 4, buildHouse: 2 } };
  assert.equal(forecast(invalid).review.woodShortage, 2);
  assert.equal(forecast(invalid).current, null);
  assert.equal(advance(invalid), invalid);
  assert.equal(setPlan(start, invalid.plan), start);
  assert.deepEqual(planWork(start, { farm: 3, buildStorehouse: 2, log: 1 }).plan, { farm: 3, buildStorehouse: 2, log: 1 });
  assert.deepEqual(start, newGame());
});

test('season accounting uses old fields and storage, and consumes construction wood before logging', () => {
  const start = { ...newGame(), turn: 2 };
  const state = setPlan(start, { farm: 3, clearField: 1, buildStorehouse: 2 });
  const result = forecast(state);
  assert.equal(result.current.opening.capacity, 14);
  assert.equal(result.current.worked, 3);
  assert.equal(result.current.harvest, 24);
  assert.equal(result.current.woodCost, 4);
  assert.equal(result.current.wood, 0);
  assert.equal(result.current.consumed, 24);
  assert.equal(result.current.food, 12);
  const next = advance(state);
  assert.deepEqual(next.last, result.current);
  assert.deepEqual(next.plan, { farm: 3 });
  assert.equal(next.fields, 5);
  assert.equal(next.capacity, 32);

  const full = setPlan({ ...start, households: 5, availableLabor: 10 }, {
    farm: 5, clearField: 1, buildStorehouse: 2, gather: 1, log: 1,
  });
  assert.equal(forecast(full).current.worked, 4);
  assert.equal(forecast(full).current.wood, 2);

  const overflow = setPlan({ ...start, households: 4, availableLabor: 8, fields: 6, food: 14 }, { farm: 6, buildStorehouse: 2 });
  const after = advance(overflow);
  assert.equal(after.food, 14);
  assert.equal(after.last.overflow, 16);
  assert.equal(after.capacity, 32);
});

test('mild shortage reduces labor only, keeps excess allocations and allows full recovery', () => {
  const spring = playRoute([{ farm: 4, buildStorehouse: 2 }]);
  const hungry = advance(setPlan(spring, { farm: 3, log: 3 }));
  assert.equal(hungry.last.shortage, 2);
  assert.equal(hungry.last.lostLabor, 1);
  assert.equal(hungry.availableLabor, 5);
  assert.equal(hungry.households, 3);
  assert.deepEqual(roundTrip(hungry), hungry);
  assert.deepEqual(hungry.plan, { farm: 3, log: 3 });
  assert.deepEqual(outlook(hungry), { food: null, laborShortage: 1 });
  assert.equal(advance(hungry), hungry);

  const recovered = advance(planWork(hungry, { log: 2 }));
  assert.equal(recovered.last.farmFood, 24);
  assert.equal(recovered.last.shortage, 0);
  assert.equal(recovered.availableLabor, 6);
  assert.equal(recovered.hunger, 0);
});

test('an exact third triggers departures and a repeat shortage uses the new base labor', () => {
  const severe = advance(setPlan(newGame(), { farm: 1 }));
  assert.equal(severe.last.shortage, 8);
  assert.equal(severe.last.departures, 1);
  assert.equal(severe.households, 2);
  assert.equal(severe.last.lostLabor, 2);
  assert.equal(severe.availableLabor, 2);
  const repeated = advance(setPlan(severe, { farm: 2 }));
  assert.equal(repeated.last.shortage, 4);
  assert.equal(repeated.hunger, 2);
  assert.equal(repeated.last.departures, 1);
  assert.equal(repeated.availableLabor, 1);
  const ended = advance(setPlan(repeated, {}));
  assert.equal(ended.households, 0);
  assert.equal(ended.availableLabor, 0);
  assert.deepEqual(ended.plan, {});
  assert.equal(advance(ended), ended);
  assert.deepEqual(roundTrip(ended), ended);
});

test('completing a house can admit an opted-in household when a legal next plan can feed it', () => {
  const start = playRoute(villageRoute.slice(0, 7));
  const { welcome, ...work } = villageRoute[7];
  const planned = setPlan(start, work);
  const view = forecast(planned);
  assert.equal(start.households, 3);
  assert.equal(start.homes, 3);
  assert.equal(view.canWelcome, true);
  assert.ok(view.arrival.maxSupply >= view.arrival.needed);
  assert.ok(view.arrival.keptShortage > 0);
  assert.equal(advance(planned).households, 3);
  const accepted = planWelcome(planned, welcome);
  assert.equal(accepted.households, 3);
  assert.equal(accepted.food, start.food);
  const joined = advance(accepted);
  assert.equal(joined.homes, 4);
  assert.equal(joined.households, 4);
  assert.equal(joined.availableLabor, 8);
  assert.equal(joined.last.needed, 24);
  assert.equal(outlook(joined).food.needed, 32);
  assert.equal(joined.food, advance(planned).food);
  assert.equal(planWork(accepted, { buildHouse: 0 }).welcome, false);
});

test('arrival conditions distinguish the first-year boundary, reserves and next season capacity', () => {
  const state = { ...newGame(), turn: 3, food: 38, homes: 4, capacity: 50 };
  assert.equal(forecast(state).arrival.reason, 'season');
  assert.equal(forecast({ ...state, turn: 4, food: 12 }).arrival.reason, 'reserve');
  const beforeWinter = { ...state, turn: 6, food: 12, capacity: 14, plan: { farm: 4, gather: 2 } };
  assert.equal(forecast(beforeWinter).arrival.reason, 'nextFood');
  assert.equal(planWelcome(beforeWinter, true).welcome, false);
});

test('two distinct first-year strategies survive with full rations and all season forecasts match', () => {
  const routes = [
    [{ farm: 4, buildStorehouse: 2 }, { farm: 4, clearField: 2 }, { farm: 6 }, { farm: 2, log: 4 }],
    [{ farm: 4, gather: 2 }, { farm: 4, buildStorehouse: 2 }, { farm: 4, gather: 2 }, { farm: 4, gather: 2 }],
  ];
  const stocks = routes.map((route) => {
    let state = newGame();
    for (const plan of route) {
      const current = setPlan(state, plan);
      const predicted = forecast(current);
      state = advance(current);
      assert.deepEqual(predicted.current, state.last);
      assert.equal(predicted.next.food, state.food);
      assert.equal(state.last.shortage, 0);
      assert.equal(state.last.overflow + state.food + state.last.consumed, state.last.opening.food + state.last.harvest);
      assert.deepEqual(roundTrip(state), state);
    }
    assert.equal(state.turn, 4);
    assert.equal(state.households, 3);
    return [state.food, state.wood, state.fields];
  });
  assert.deepEqual(stocks, [[6, 8, 6], [4, 0, 4]]);
});

test('an executable route reaches six households without shortages and preserves the milestone', () => {
  let state = newGame();
  for (const { welcome, ...plan } of villageRoute) {
    const current = planWelcome(setPlan(state, plan), welcome);
    assert.equal(current.welcome, Boolean(welcome));
    const predicted = forecast(current);
    state = advance(current);
    assert.equal(state.last.shortage, 0);
    assert.deepEqual(state.last, predicted.current);
    assert.deepEqual(roundTrip(state), state);
  }
  assert.equal(state.turn, 14);
  assert.equal(state.households, 6);
  assert.equal(state.villageReached, true);
  assert.equal(state.last.becameVillage, true);
  const failed = advance(setPlan(state, {}));
  assert.equal(failed.villageReached, true);
  assert.deepEqual(roundTrip(failed), failed);
});

test('v2 decoding checks resource, last-season, welcome and over-budget invariants without migrating v1', () => {
  assert.notEqual(SAVE_KEY, LEGACY_SAVE_KEY);
  assert.throws(() => roundTrip(legacyGame()), /v1 저장/);
  assert.throws(() => decodeSave('{broken'), /JSON/);
  assert.throws(() => roundTrip({ ...newGame(), plan: { farm: 7 } }), /일치/);
  assert.throws(() => roundTrip({ ...newGame(), plan: { buildHouse: 2 } }), /일치/);
  assert.throws(() => roundTrip({ ...newGame(), plan: { farm: 0 } }), /일치/);
  assert.throws(() => roundTrip({ ...newGame(), welcome: true }), /일치/);

  const valid = playRoute(villageRoute.slice(0, 4));
  assert.deepEqual(roundTrip(valid), valid);
  for (const tampered of [
    { food: valid.food + 1 }, { availableLabor: 1 }, { plan: { farm: 7 } },
    { last: { ...valid.last, overflow: valid.last.overflow + 1 } },
    { last: { ...valid.last, projects: { ...valid.last.projects, clearField: 0 } } },
  ]) assert.throws(() => roundTrip({ ...valid, ...tampered }), /일치/);

  const excess = playRoute([{ farm: 4, buildStorehouse: 2 }, { farm: 3, log: 3 }]);
  assert.deepEqual(roundTrip(excess), excess);
  assert.throws(() => roundTrip({ ...excess, plan: { farm: 4, log: 2 } }), /일치/);
});
