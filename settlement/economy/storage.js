import { MAX_SAVE_SIZE } from '../storage.js';
import { getPopulation } from '../population.js';
import { advance, forecast, newGame, reviewPlan, RULES } from './game.js';

export { MAX_SAVE_SIZE };
export const SAVE_KEY = 'little-kingdom:settlement:v2';

const whole = (value) => Number.isSafeInteger(value) && value >= 0;

function sameRecord(actual, expected) {
  if (expected === null || typeof expected !== 'object') return actual === expected;
  if (!actual || typeof actual !== 'object' || Array.isArray(actual)) return false;
  const keys = Object.keys(expected);
  return Object.keys(actual).length === keys.length
    && keys.every((key) => Object.hasOwn(actual, key) && sameRecord(actual[key], expected[key]));
}

function validOpening(opening) {
  if (!opening || !['turn', 'households', 'food', 'wood', 'fields', 'capacity', 'homes', 'hunger', 'availableLabor']
    .every((key) => whole(opening[key]))) return false;
  if (!opening.households || opening.households > opening.homes || opening.food > opening.capacity
    || opening.households > RULES.initial.households + Math.max(0, opening.turn - RULES.firstArrivalTurn)
    || opening.fields < RULES.initial.fields || opening.capacity < RULES.initial.capacity || opening.homes < RULES.initial.homes
    || opening.hunger > opening.turn || typeof opening.villageReached !== 'boolean'
    || (opening.households >= RULES.villageHouseholds && !opening.villageReached)) return false;

  const { baseLabor } = getPopulation(opening.households);
  if (opening.hunger) return opening.availableLabor >= Math.ceil(baseLabor / 2) && opening.availableLabor < baseLabor;
  if (opening.availableLabor !== baseLabor) return false;
  if (opening.turn) return true;
  return sameRecord(opening, {
    turn: 0, ...RULES.initial, hunger: 0, availableLabor: baseLabor, villageReached: false,
  });
}

function validPlan(plan) {
  return plan && typeof plan === 'object' && !Array.isArray(plan)
    && Object.values(plan).every((labor) => whole(labor) && labor > 0);
}

function validate(state) {
  if (!whole(state.turn) || !validPlan(state.plan) || typeof state.welcome !== 'boolean') return false;

  let expected;
  if (state.turn === 0) {
    expected = newGame();
  } else {
    const { opening, plan, welcome } = state.last ?? {};
    if (!validOpening(opening) || opening.turn !== state.turn - 1 || !validPlan(plan) || typeof welcome !== 'boolean') return false;
    const previous = { ...opening, plan, welcome };
    const result = forecast(previous);
    if (!result.current || (welcome && !result.canWelcome)) return false;
    expected = advance(previous);
  }
  if (!sameRecord(state, { ...expected, plan: state.plan, welcome: state.welcome })) return false;
  if (!['food', 'wood', 'fields', 'capacity', 'homes', 'households', 'availableLabor', 'hunger']
    .every((key) => whole(state[key]))) return false;
  if (!state.households) return !state.welcome && sameRecord(state.plan, {});
  const review = reviewPlan(state);
  if (review.valid) return !state.welcome || forecast(state).canWelcome;
  // Only the unchanged ongoing plan carried by the previous season can start over budget.
  return !state.welcome && !review.woodShortage && review.laborShortage > 0 && sameRecord(state.plan, expected.plan);
}

export function decodeSave(text) {
  if (typeof text !== 'string' || text.length > MAX_SAVE_SIZE) throw new Error('저장 파일 크기를 확인해 주세요.');
  let state;
  try {
    state = JSON.parse(text);
  } catch {
    throw new Error('저장 파일의 JSON 형식을 확인해 주세요.');
  }
  if (state?.version === 1) throw new Error('v1 저장은 이전 정착지에서 불러올 수 있습니다. 이 정착지는 v2 저장을 사용합니다.');
  if (state?.version !== 2) throw new Error('정착지 v2 저장 파일을 선택해 주세요.');
  try {
    if (validate(state)) return state;
  } catch {
    // Validation can fail inside the shared labor model on malformed assignments.
  }
  throw new Error('정착지 저장의 수치, 작업 계획 또는 계절 기록이 일치하지 않습니다.');
}
