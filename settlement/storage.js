import { availableWork, forecast, newGame, RULES } from './game.js';

export const SAVE_KEY = 'little-kingdom:settlement:v1';
export const MAX_SAVE_SIZE = 16_384;
const validInt = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const WORK = ['wait', 'farm', 'store', 'home'];

function validResult(state) {
  const last = state.last;
  if (!state.turn) return last === null && state.hunger === 0 && !state.villageReached
    && Object.entries(RULES.initial).every(([key, value]) => state[key] === value);
  return last && WORK.includes(last.work) && typeof last.becameVillage === 'boolean'
    && ['worked', 'harvest', 'needed', 'consumed', 'shortage', 'food', 'overflow', 'openingFood',
      'startingHouseholds', 'departures', 'arrivals'].every((key) => validInt(last[key], 0, 1_000_000))
    && last.startingHouseholds > 0 && last.departures <= last.startingHouseholds && last.arrivals <= 1
    && last.startingHouseholds - last.departures + last.arrivals === state.households
    && last.needed === last.startingHouseholds * RULES.foodPerHousehold
    && last.consumed === Math.min(last.needed, last.openingFood + last.harvest)
    && last.shortage === last.needed - last.consumed
    && last.food === state.food && last.food === Math.min(state.capacity, last.openingFood + last.harvest - last.consumed)
    && last.openingFood + last.harvest === last.consumed + last.food + last.overflow
    && last.worked === Math.min(state.fields, last.startingHouseholds * RULES.plotsPerHousehold)
    && Boolean(state.hunger) === Boolean(last.shortage)
    && (!last.becameVillage || (state.villageReached && state.households >= RULES.villageHouseholds));
}

export function decodeSave(text) {
  if (typeof text !== 'string' || text.length > MAX_SAVE_SIZE) throw new Error('저장 파일 크기를 확인해 주세요.');
  let state;
  try {
    state = JSON.parse(text);
  } catch {
    throw new Error('저장 파일의 JSON 형식을 확인해 주세요.');
  }
  if (state?.version !== newGame().version) throw new Error('정착지 실험판의 저장 파일을 선택해 주세요.');
  const { initial } = RULES;
  if (!validInt(state.turn, 0, 10_000)
    || !validInt(state.homes, initial.homes, initial.homes + state.turn * RULES.housingWork)
    || !validInt(state.households, 0, state.homes)
    || !validInt(state.fields, initial.fields, initial.fields + state.turn * RULES.fieldWork)
    || !validInt(state.capacity, initial.capacity, initial.capacity + state.turn * RULES.storageWork)
    || !validInt(state.food, 0, state.capacity) || !validInt(state.hunger, 0, state.turn)
    || typeof state.villageReached !== 'boolean' || typeof state.welcome !== 'boolean'
    || (state.households >= RULES.villageHouseholds && !state.villageReached)
    || (state.households ? !availableWork(state).includes(state.work) : state.work !== 'wait')
    || (state.welcome && (!state.households || !forecast(state).canWelcome)) || !validResult(state)) {
    throw new Error('정착지 저장의 수치나 계절 기록이 일치하지 않습니다.');
  }
  return state;
}
