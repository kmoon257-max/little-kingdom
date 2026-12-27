import assert from 'node:assert/strict';
import test from 'node:test';
import { carryLaborPlan, reviewLaborPlan, updateLaborPlan } from '../labor.js';
import { getPopulation, POPULATION_RULES } from '../population.js';

const start = Object.freeze({ households: POPULATION_RULES.initialHouseholds, fields: 4 });

test('household counts determine population and base labor', () => {
  assert.deepEqual(getPopulation(start.households), { households: 3, people: 12, baseLabor: 6 });
  assert.deepEqual(getPopulation(4), { households: 4, people: 16, baseLabor: 8 });
  assert.deepEqual(getPopulation(2), { households: 2, people: 8, baseLabor: 4 });
  assert.deepEqual(getPopulation(0), { households: 0, people: 0, baseLabor: 0 });

  for (const households of [-1, 1.5, NaN, Infinity, '3', 3n, null, undefined, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => getPopulation(households), RangeError);
  }
});

test('several activities share one labor budget, with unassigned labor allowed', () => {
  const plan = updateLaborPlan(start, {}, { farm: 2, gather: 1, log: 1, clearField: 1 });
  assert.deepEqual(reviewLaborPlan(start, plan), {
    baseLabor: 6, availableLabor: 6, assignedLabor: 5, unassignedLabor: 1, laborShortage: 0, cultivatedFields: 2,
  });
  const full = updateLaborPlan(start, plan, { gather: 2 });
  assert.equal(reviewLaborPlan(start, full).unassignedLabor, 0);
  assert.throws(() => updateLaborPlan(start, full, { log: 2 }), /exceeds available labor by 1/);
  assert.equal(reviewLaborPlan(start, full).assignedLabor, 6);
});

test('a change in population rechecks a plan without redistributing its labor', () => {
  const plan = Object.freeze(updateLaborPlan(start, {}, { farm: 4, log: 2 }));
  assert.equal(reviewLaborPlan({ ...start, households: 4 }, plan).unassignedLabor, 2);
  assert.deepEqual(reviewLaborPlan({ ...start, households: 2 }, plan), {
    baseLabor: 4, availableLabor: 4, assignedLabor: 6, unassignedLabor: 0, laborShortage: 2, cultivatedFields: null,
  });
  assert.equal(reviewLaborPlan({ ...start, households: 0 }, plan).laborShortage, 6);
  assert.deepEqual(plan, { farm: 4, log: 2 });

  const reduced = { ...start, households: 2 };
  assert.throws(() => updateLaborPlan(reduced, plan, { log: 1 }), /exceeds available labor by 1/);
  assert.deepEqual(updateLaborPlan(reduced, plan, { log: 0 }), { farm: 4 });
});

test('a caller can provide a lower labor cap without changing basic labor', () => {
  const context = { ...start, availableLabor: 3 };
  const plan = updateLaborPlan(context, {}, { farm: 3 });
  assert.deepEqual(reviewLaborPlan(context, plan), {
    baseLabor: 6, availableLabor: 3, assignedLabor: 3, unassignedLabor: 0, laborShortage: 0, cultivatedFields: 3,
  });
  assert.throws(() => updateLaborPlan(context, plan, { gather: 1 }), /exceeds available labor/);
  assert.equal(reviewLaborPlan({ ...context, availableLabor: 0 }, plan).laborShortage, 3);
  assert.equal(reviewLaborPlan(start, plan).availableLabor, 6);
});

test('cultivation uses the lesser of existing fields and farming labor', () => {
  const plan = updateLaborPlan(start, {}, { farm: 4, clearField: 2 });
  assert.equal(reviewLaborPlan({ ...start, fields: 0 }, plan).cultivatedFields, 0);
  assert.equal(reviewLaborPlan({ ...start, fields: 2 }, plan).cultivatedFields, 2);
  assert.equal(reviewLaborPlan({ ...start, fields: 7 }, plan).cultivatedFields, 4);
  assert.equal(reviewLaborPlan(start, plan).cultivatedFields, 4);
  assert.equal(reviewLaborPlan(start, { clearField: 2 }).cultivatedFields, 0);
  assert.equal(reviewLaborPlan({ ...start, fields: 3 }, { farm: 3, clearField: 2 }).cultivatedFields, 3);
});

test('an edit replaces allocations together, keeps untouched work and can cancel any assignment', () => {
  const original = Object.freeze({ farm: 3, gather: 1, buildStorehouse: 2 });
  const changes = Object.freeze({ farm: 5, buildStorehouse: 0 });
  const updated = updateLaborPlan(start, original, changes);
  assert.deepEqual(updated, { farm: 5, gather: 1 });
  assert.deepEqual(original, { farm: 3, gather: 1, buildStorehouse: 2 });
  assert.deepEqual(updateLaborPlan(start, updated, { gather: 0 }), { farm: 5 });
  assert.deepEqual(updateLaborPlan(start, updated, { farm: 0, gather: 0 }), {});
});

test('a season boundary carries only ongoing assignments and can expose a new shortage', () => {
  const context = { ...start, households: 5 };
  const plan = updateLaborPlan(context, {}, {
    farm: 3, gather: 1, log: 1, clearField: 1, buildStorehouse: 2, buildHouse: 2,
  });
  const carried = carryLaborPlan(plan);
  assert.deepEqual(carried, { farm: 3, gather: 1, log: 1 });
  assert.equal(reviewLaborPlan(start, carried).unassignedLabor, 1);
  assert.equal(reviewLaborPlan({ ...start, households: 2 }, carried).laborShortage, 1);
  assert.deepEqual(carryLaborPlan({ farm: 0, buildHouse: 2 }), {});
  assert.equal(reviewLaborPlan(context, plan).assignedLabor, 10);
});

test('bad plan and context inputs are rejected, including labor-only activity limits', () => {
  for (const plan of [null, undefined, 7, [], new Map()]) {
    assert.throws(() => updateLaborPlan(start, {}, plan), TypeError);
  }
  for (const plan of [{ wait: 1 }, { constructor: 1 }, { [Symbol()]: 1 }, { gather: 3 },
    { buildStorehouse: 1 }, { buildHouse: 3 }]) {
    assert.throws(() => reviewLaborPlan(start, plan), RangeError);
  }
  for (const labor of [-1, 1.5, '2', 2n, null, undefined, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => updateLaborPlan(start, {}, { farm: labor }), RangeError);
  }
  assert.throws(() => reviewLaborPlan(start, { farm: Number.MAX_SAFE_INTEGER, log: 1 }), RangeError);
  for (const value of [-1, 0.5, '2', Infinity, null]) {
    assert.throws(() => reviewLaborPlan({ ...start, fields: value }, {}), RangeError);
    assert.throws(() => reviewLaborPlan({ ...start, availableLabor: value }, {}), RangeError);
  }
  assert.throws(() => reviewLaborPlan({ ...start, availableLabor: 7 }, {}), RangeError);
});

test('reviewing, changing, canceling and carrying work leaves resources and game time intact', () => {
  const state = Object.freeze({ ...start, turn: 0, food: 12, wood: 4, capacity: 14, homes: 3 });
  const before = { ...state };
  const original = Object.freeze(updateLaborPlan(state, {}, { farm: 3, clearField: 1, buildStorehouse: 2 }));
  assert.equal(reviewLaborPlan(state, original).cultivatedFields, 3);
  const changed = updateLaborPlan(state, original, { buildStorehouse: 0, buildHouse: 2 });
  assert.deepEqual(carryLaborPlan(changed), { farm: 3 });
  assert.deepEqual(state, before);
  assert.deepEqual(original, { farm: 3, clearField: 1, buildStorehouse: 2 });
});
