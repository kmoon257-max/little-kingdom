import assert from 'node:assert/strict';
import test from 'node:test';
import { advance, availableWork, forecast, newGame, planWelcome, planWork, RULES, seasonName } from '../game.js';
import { decodeSave, SAVE_KEY } from '../storage.js';

const buildOrder = ['farm', 'store', 'farm', 'store', 'home', 'farm', 'home', 'farm', 'farm', 'home', 'farm', 'farm', 'farm', 'store'];

test('a season applies only the selected work and introduces facilities gradually', () => {
  const start = newGame();
  assert.deepEqual(availableWork(start), ['farm', 'wait']);
  assert.equal(planWork(start, 'home'), start);
  const plan = planWork(planWork(start, 'farm'), 'wait');
  assert.equal(advance(plan).fields, start.fields);
  const spring = advance(planWork(start, 'farm'));
  assert.equal(spring.fields, start.fields + 1);
  assert.equal(spring.capacity, start.capacity);
  assert.equal(spring.last.harvest, 20);
  assert.equal(spring.work, 'wait');
  assert.equal(seasonName(spring.turn), '1년차 여름');
  assert.deepEqual(availableWork(spring), ['farm', 'store', 'wait']);
  const summer = advance(planWork(spring, 'store'));
  assert.equal(summer.last.harvest, 30);
  assert.equal(summer.capacity, start.capacity + RULES.storageWork);
});

test('a mild shortage weakens the next harvest and does not immediately cause departures', () => {
  let state = newGame();
  for (const choose of ['farm', 'wait', 'farm', 'wait']) state = advance(planWork(state, choose));
  assert.equal(state.turn, 4);
  assert.equal(state.last.shortage, 4);
  assert.equal(state.last.departures, 0);
  assert.equal(state.households, 3);
  assert.equal(state.hunger, 1);
  assert.equal(forecast(state).current.harvest, 14);
});

test('an idle settlement loses households and ends on turn six', () => {
  let state = newGame();
  const population = [];
  for (let i = 0; i < 6; i++) {
    state = advance(state);
    population.push(state.households);
  }
  assert.deepEqual(population, [3, 3, 3, 2, 1, 0]);
  assert.equal(state.last.worked, 2);
  assert.deepEqual(availableWork(state), []);
  assert.equal(advance(state), state);
  assert.equal(newGame().households, 3);
});

test('planning protects food through the winter and allows the village to thrive', () => {
  let state = newGame();
  for (let turn = 0; turn < 24; turn++) {
    state = planWork(state, buildOrder[turn] ?? 'wait');
    if (forecast(state).canWelcome) state = planWelcome(state, true);
    const projection = forecast(state);
    const after = advance(state);
    assert.equal(after.last.shortage, 0);
    assert.equal(after.food, projection.current.food);
    assert.equal(after.households, projection.households);
    assert.equal(after.last.openingFood + after.last.harvest, after.last.consumed + after.food + after.last.overflow);
    assert.equal(after.households <= after.homes, true);
    assert.deepEqual(decodeSave(JSON.stringify(after)), after);
    if (turn === 9) assert.equal(after.last.becameVillage, true);
    state = after;
  }
  assert.equal(state.households, RULES.villageHouseholds);
  assert.equal(state.villageReached, true);
  assert.ok(state.food > 0);
});

test('a spare home alone is insufficient and arrivals are optional', () => {
  let state = newGame();
  for (const work of ['farm', 'store', 'farm', 'store']) state = advance(planWork(state, work));
  assert.equal(forecast(state).canWelcome, false);
  const planned = planWork(state, 'home');
  assert.equal(forecast({ ...planned, food: 0 }).canWelcome, false);
  assert.equal(forecast(planned).canWelcome, true);
  assert.equal(advance(planned).households, 3);
  const approved = planWelcome(planned, true);
  assert.equal(advance(approved).households, 4);
  assert.equal(planWork(approved, 'wait').welcome, false);
});

test('settlement saves have their own slot and restore a plan, a result and a game over', () => {
  assert.notEqual(SAVE_KEY, 'little-kingdom:v1');
  let state = newGame();
  for (const work of ['farm', 'store', 'farm', 'store']) state = advance(planWork(state, work));
  const planned = planWelcome(planWork(state, 'home'), true);
  const restored = decodeSave(JSON.stringify(planned));
  assert.deepEqual(restored, planned);
  assert.deepEqual(advance(restored), advance(planned));

  let failed = newGame();
  while (failed.households) failed = advance(failed);
  assert.deepEqual(decodeSave(JSON.stringify(failed)), failed);
  assert.throws(() => decodeSave('{broken'), /JSON/);
  assert.throws(() => decodeSave('{"version":4,"houses":[]}'), /실험판/);
  assert.throws(() => decodeSave(JSON.stringify({ ...planned, food: 9999 })), /일치/);
  assert.throws(() => decodeSave(JSON.stringify({ ...failed, households: 1 })), /일치/);
});
