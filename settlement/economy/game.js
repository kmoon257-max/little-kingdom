import { carryLaborPlan, LABOR_ACTIVITIES, reviewLaborPlan, updateLaborPlan } from '../labor.js';
import { getPopulation, POPULATION_RULES } from '../population.js';

export const RULES = Object.freeze({
  initial: Object.freeze({ households: POPULATION_RULES.initialHouseholds, food: 12, wood: 4, fields: 4, capacity: 14, homes: 3 }),
  foodPerHousehold: 8,
  farmYield: Object.freeze([4, 6, 8, 1]),
  gatherYield: Object.freeze([2, 3, 3, 1]),
  logYield: 2,
  villageHouseholds: 6,
  firstArrivalTurn: 4,
});

export const PROJECTS = Object.freeze({
  clearField: Object.freeze({ wood: 0, adds: 1, facility: 'fields' }),
  buildStorehouse: Object.freeze({ wood: 4, adds: 18, facility: 'capacity' }),
  buildHouse: Object.freeze({ wood: 6, adds: 1, facility: 'homes' }),
});

export function newGame() {
  return {
    version: 2, turn: 0, ...RULES.initial, hunger: 0,
    availableLabor: getPopulation(RULES.initial.households).baseLabor,
    plan: { farm: RULES.initial.fields }, welcome: false, villageReached: false, last: null,
  };
}

export function reviewPlan(state, plan = state.plan) {
  const labor = reviewLaborPlan(state, plan);
  const projects = {};
  let woodCost = 0;
  for (const [id, project] of Object.entries(PROJECTS)) {
    const count = (plan[id] ?? 0) / LABOR_ACTIVITIES[id].laborPerProject;
    projects[id] = count;
    woodCost += count * project.wood;
  }
  if (!Number.isSafeInteger(woodCost)) throw new RangeError('Construction wood cost is too large.');
  const woodShortage = Math.max(0, woodCost - state.wood);
  return { ...labor, projects, woodCost, woodShortage, valid: state.households > 0 && !labor.laborShortage && !woodShortage };
}

function foodBalance(state, cultivatedFields, gatherLabor) {
  const season = state.turn % RULES.farmYield.length;
  const farmFood = cultivatedFields * RULES.farmYield[season];
  const gatheredFood = gatherLabor * RULES.gatherYield[season];
  const harvest = farmFood + gatheredFood;
  const needed = state.households * RULES.foodPerHousehold;
  const consumed = Math.min(needed, state.food + harvest);
  const surplus = state.food + harvest - consumed;
  return {
    worked: cultivatedFields, farmFood, gatheredFood, harvest, needed, consumed, shortage: needed - consumed,
    food: Math.min(state.capacity, surplus), overflow: Math.max(0, surplus - state.capacity),
  };
}

function maxFoodProduction({ turn, fields, availableLabor }) {
  const season = turn % RULES.farmYield.length;
  let maximum = 0;
  for (let gather = 0; gather <= Math.min(availableLabor, LABOR_ACTIVITIES.gather.maxLabor); gather++) {
    const worked = Math.min(fields, availableLabor - gather);
    maximum = Math.max(maximum, worked * RULES.farmYield[season] + gather * RULES.gatherYield[season]);
  }
  return maximum;
}

function arrivalEligibility(state, next, shortage) {
  const households = next.households + 1;
  const availableLabor = getPopulation(households).baseLabor;
  const withArrival = { ...next, households, availableLabor };
  const needed = households * RULES.foodPerHousehold;
  const maxProduction = maxFoodProduction(withArrival);
  const maxSupply = next.food + maxProduction;
  let reason = null;
  if (state.turn < RULES.firstArrivalTurn) reason = 'season';
  else if (!next.households || shortage) reason = 'shortage';
  else if (next.homes <= next.households) reason = 'housing';
  else if (next.food < RULES.foodPerHousehold) reason = 'reserve';
  else if (maxSupply < needed) reason = 'nextFood';

  const kept = reviewLaborPlan(withArrival, next.plan);
  const keptFood = kept.laborShortage ? null : foodBalance(withArrival, kept.cultivatedFields, next.plan.gather ?? 0);
  return { reason, needed, maxProduction, maxSupply, keptShortage: keptFood?.shortage ?? null };
}

function resolveSeason(state, review) {
  const opening = {
    turn: state.turn, households: state.households, food: state.food, wood: state.wood,
    fields: state.fields, capacity: state.capacity, homes: state.homes, hunger: state.hunger,
    availableLabor: state.availableLabor, villageReached: state.villageReached,
  };
  const remainingWood = opening.wood - review.woodCost;
  const current = foodBalance(opening, review.cultivatedFields, state.plan.gather ?? 0);
  const loggedWood = (state.plan.log ?? 0) * RULES.logYield;
  const next = {
    turn: opening.turn + 1, fields: opening.fields, capacity: opening.capacity, homes: opening.homes,
    food: current.food, wood: remainingWood + loggedWood, plan: carryLaborPlan(state.plan),
  };
  for (const [id, project] of Object.entries(PROJECTS)) {
    next[project.facility] += project.adds * review.projects[id];
  }

  const hunger = current.shortage ? opening.hunger + 1 : 0;
  const departures = current.shortage && (current.shortage * 3 >= current.needed || hunger >= 2)
    ? Math.min(opening.households, Math.max(1, Math.floor(current.shortage / RULES.foodPerHousehold))) : 0;
  next.households = opening.households - departures;
  const arrival = arrivalEligibility(state, next, current.shortage);
  const arrivals = Number(!arrival.reason && state.welcome);
  next.households += arrivals;

  const { baseLabor } = getPopulation(next.households);
  const lostLabor = current.needed && baseLabor
    ? Math.min(Math.floor(baseLabor / 2), Math.ceil(baseLabor * current.shortage / current.needed)) : 0;
  next.availableLabor = baseLabor - lostLabor;
  if (!next.households) next.plan = {};
  next.hunger = hunger;
  next.welcome = false;
  next.villageReached = opening.villageReached || next.households >= RULES.villageHouseholds;
  const last = {
    opening, plan: { ...state.plan }, welcome: Boolean(arrivals), ...current, loggedWood, woodCost: review.woodCost,
    wood: next.wood, projects: review.projects, departures, arrivals, lostLabor,
    becameVillage: next.villageReached && !opening.villageReached,
  };
  return { last, next, arrival };
}

export function outlook(state) {
  if (!state.households) return null;
  const review = reviewPlan(state);
  return {
    laborShortage: review.laborShortage,
    food: review.valid ? foodBalance(state, review.cultivatedFields, state.plan.gather ?? 0) : null,
  };
}

export function forecast(state) {
  const review = reviewPlan(state);
  if (!review.valid) return { review, current: null, next: null, arrival: null, canWelcome: false };
  const { last, next, arrival } = resolveSeason(state, review);
  return { review, current: last, next, outlook: outlook(next), arrival, canWelcome: !arrival.reason };
}

export function planWork(state, changes) {
  if (!state.households) return state;
  const draft = { ...state, plan: updateLaborPlan(state, state.plan, changes) };
  const result = forecast(draft);
  if (!result.review.valid) return state;
  if (!result.canWelcome) draft.welcome = false;
  return draft;
}

export function planWelcome(state, welcome) {
  return { ...state, welcome: Boolean(welcome && forecast(state).canWelcome) };
}

export function advance(state) {
  const result = forecast(state);
  if (!result.current) return state;
  return { version: 2, ...result.next, last: result.current };
}
