import { GOODS, LABOR_LAWS, LAND_LAWS, ORDER, RELIEF_LAWS, RULES, VERSION } from './config.js';

const KEY = 'little-kingdom:v1';
export const MAX_SAVE_SIZE = 1_000_000;
const integer = (value, min = 0, max = 1_000_000_000) => Number.isSafeInteger(value) && value >= min && value <= max;
const score = (value) => typeof value === 'number' && value >= 0 && value <= 100;
const goodMap = (value, check) => value && GOODS.every((good) => check(value[good], good));
const classMap = (value, check) => value && ORDER.every((type) => check(value[type]));
const fields = (value, names, check = integer) => value && names.every((name) => check(value[name]));
const id = (number) => integer(number, 1, 250);
const cashChange = (number) => integer(number, -1_000_000_000);
const scoreChange = (number) => score(Math.abs(number)) && typeof number === 'number';
const price = (number, good) => integer(number, ...RULES.priceLimit[good]);
const option = (set, choice) => typeof choice === 'string' && Object.hasOwn(set, choice);

function lawsValid(laws) {
  return laws && classMap(laws.taxes, (rate) => integer(rate, 0, 60))
    && option(LAND_LAWS, laws.land) && option(LABOR_LAWS, laws.labor) && option(RELIEF_LAWS, laws.relief)
    && integer(laws.budget, 0, RULES.reliefMaximum);
}

function householdValid(house, turn) {
  return house && id(house.id) && integer(house.members, 1, 1000)
    && ORDER.includes(house.social) && ORDER.includes(house.job)
    && fields(house, ['cash', 'land', 'leased', 'letOut'])
    && house.letOut <= house.land && house.leased <= RULES.farmTarget
    && score(house.level) && score(house.satisfaction) && integer(house.lastJob, 0, turn)
    && goodMap(house.stock, integerCount) && goodMap(house.coverage, (value) => typeof value === 'number' && value >= 0 && value <= 1)
    && fields(house.last, ['sales', 'wholesale', 'purchases', 'rentIn', 'rentOut', 'tax', 'aid'])
    && cashChange(house.last.savings);
}

function integerCount(value) {
  return integer(value);
}

function reportValid(report, turn) {
  return report && report.turn === turn
    && fields(report, ['workedLand', 'leasedLand', 'tax', 'rent', 'relief', 'recipients', 'treasury', 'cash', 'land', 'poor', 'population'])
    && cashChange(report.treasuryChange) && cashChange(report.poorChange)
    && score(report.satisfaction) && score(report.level) && scoreChange(report.satisfactionChange)
    && typeof report.lawsChanged === 'boolean'
    && classMap(report.taxByClass, integerCount)
    && classMap(report.groups, (group) => fields(group, ['households', 'population', 'cash', 'wealth', 'land'])
      && fields(group, ['level', 'satisfaction']))
    && goodMap(report.previousPrices, price)
    && goodMap(report.made, integerCount) && goodMap(report.used, integerCount) && goodMap(report.stock, integerCount)
    && goodMap(report.market, (market, good) => market && price(market.price, good)
      && fields(market, ['wholesalePrice', 'demand', 'supply', 'sold', 'wholesale']))
    && Array.isArray(report.moves) && report.moves.length <= RULES.maxMoves
    && report.moves.every((move) => move && id(move.id) && ORDER.includes(move.from) && ORDER.includes(move.to))
    && Array.isArray(report.landSales) && report.landSales.length <= RULES.maxSales
    && report.landSales.every((sale) => sale && id(sale.buyer) && id(sale.seller) && fields(sale, ['plots', 'price']));
}

export function readSave(text) {
  if (typeof text !== 'string' || text.length > MAX_SAVE_SIZE) throw new Error('저장 파일 크기를 확인해 주세요.');
  let state;
  try {
    state = JSON.parse(text);
  } catch {
    throw new Error('저장 파일을 읽을 수 없습니다. JSON 형식을 확인해 주세요.');
  }
  if (state?.version !== VERSION) throw new Error('이 게임 버전과 호환되는 저장 파일을 선택해 주세요.');
  if (!integer(state.turn) || !integer(state.treasury) || !lawsValid(state.laws) || !lawsValid(state.appliedLaws)
    || !goodMap(state.prices, price) || !Array.isArray(state.houses) || state.houses.length !== 250
    || !state.houses.every((house, index) => householdValid(house, state.turn) && house.id === index + 1)
    || !Array.isArray(state.reports) || state.reports.length !== Math.min(state.turn, RULES.reportLimit)
    || !state.reports.every((report, index) => reportValid(report, state.turn - index))) {
    throw new Error('저장 데이터에 누락되거나 잘못된 값이 있습니다.');
  }
  const total = (field) => state.houses.reduce((amount, house) => amount + house[field], 0);
  const initialLand = ORDER.reduce((amount, type) => amount + RULES.households[type].count * RULES.households[type].land, 0);
  const classCount = Object.fromEntries(ORDER.map((type) => [type, 0]));
  state.houses.forEach((house) => { classCount[house.social]++; });
  if (total('members') !== 1000 || total('land') !== initialLand || total('leased') !== total('letOut')
    || ORDER.some((type) => classCount[type] !== RULES.households[type].count)) {
    throw new Error('저장 데이터의 왕국 집계가 일치하지 않습니다.');
  }
  return state;
}

export function saveLocal(state) {
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function loadLocal() {
  const saved = localStorage.getItem(KEY);
  return saved ? readSave(saved) : null;
}
