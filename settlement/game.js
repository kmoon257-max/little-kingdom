export const SEASONS = ['봄', '여름', '가을', '겨울'];

export const RULES = {
  peoplePerHousehold: 4,
  foodPerHousehold: 8,
  plotsPerHousehold: 2,
  seasonalYield: [4, 6, 8, 1],
  hungryLabor: 0.6,
  initial: { households: 3, food: 10, fields: 4, capacity: 14, homes: 3 },
  fieldWork: 1,
  storageWork: 18,
  housingWork: 1,
  villageHouseholds: 6,
};

export function newGame() {
  return {
    version: 1, turn: 0, ...RULES.initial, hunger: 0,
    work: 'wait', welcome: false, villageReached: false, last: null,
  };
}

export function seasonName(turn) {
  return `${Math.floor(turn / 4) + 1}년차 ${SEASONS[turn % 4]}`;
}

export function availableWork(state) {
  if (!state.households) return [];
  const work = ['farm'];
  if (state.turn >= 1) work.push('store');
  if (state.turn >= 4) work.push('home');
  return [...work, 'wait'];
}

function foodBalance({ turn, households, fields, hunger, food, capacity }) {
  const worked = Math.min(fields, households * RULES.plotsPerHousehold);
  const harvest = Math.floor(worked * RULES.seasonalYield[turn % 4] * (hunger ? RULES.hungryLabor : 1));
  const needed = households * RULES.foodPerHousehold;
  const consumed = Math.min(needed, food + harvest);
  const shortage = needed - consumed;
  const surplus = food + harvest - consumed;
  return { worked, harvest, needed, consumed, shortage, food: Math.min(capacity, surplus), overflow: Math.max(0, surplus - capacity) };
}

export function forecast(state) {
  const fields = state.fields + (state.work === 'farm' ? RULES.fieldWork : 0);
  const capacity = state.capacity + (state.work === 'store' ? RULES.storageWork : 0);
  const homes = state.homes + (state.work === 'home' ? RULES.housingWork : 0);
  const current = foodBalance({ ...state, fields, capacity });
  const hunger = current.shortage ? state.hunger + 1 : 0;
  // A mild first shortage weakens labor. A severe or repeated shortage also drives households away.
  const severe = current.shortage > 0 && current.shortage * 3 >= current.needed;
  const departures = severe || hunger >= 2
    ? Math.min(state.households, Math.max(1, Math.floor(current.shortage / RULES.foodPerHousehold))) : 0;
  const residents = state.households - departures;
  const upcoming = { turn: state.turn + 1, fields, hunger, food: current.food, capacity };
  const canWelcome = Boolean(state.turn >= 4 && residents && !current.shortage && homes > residents
    && current.food >= RULES.foodPerHousehold && !foodBalance({ ...upcoming, households: residents + 1 }).shortage);
  const arrivals = canWelcome && state.welcome ? 1 : 0;
  const households = residents + arrivals;
  return {
    current, next: households ? foodBalance({ ...upcoming, households }) : null,
    fields, capacity, homes, hunger, departures, arrivals, canWelcome, households,
  };
}

export function planWork(state, work) {
  if (!availableWork(state).includes(work)) return state;
  const planned = { ...state, work };
  if (planned.welcome && !forecast(planned).canWelcome) planned.welcome = false;
  return planned;
}

export function planWelcome(state, welcome) {
  return { ...state, welcome: Boolean(welcome && forecast(state).canWelcome) };
}

export function advance(state) {
  if (!state.households) return state;
  const result = forecast(state);
  const villageReached = state.villageReached || result.households >= RULES.villageHouseholds;
  return {
    ...state,
    turn: state.turn + 1, households: result.households, food: result.current.food,
    fields: result.fields, capacity: result.capacity, homes: result.homes,
    hunger: result.hunger, villageReached, work: 'wait', welcome: false,
    last: {
      ...result.current, work: state.work, openingFood: state.food, startingHouseholds: state.households,
      departures: result.departures, arrivals: result.arrivals, becameVillage: villageReached && !state.villageReached,
    },
  };
}
