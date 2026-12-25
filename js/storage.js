import { GOODS, LABOR_LAWS, LAND_LAWS, ORDER, RELIEF_LAWS, RULES, VERSION } from './config.js';
import { householdIndicators, operatingIncome, samePolicies } from './insights.js';
import { createGame, levelOf, need, summarize } from './kingdom.js';

// Keep using the original browser slot so earlier saves can be recovered.
const KEY = 'little-kingdom:v1';
const PRE_SALE_LEVEL_VERSION = 1;
const PRE_INDICATORS_VERSION = 2;
const PRE_INDICATOR_START_VERSION = 3;
export const MAX_SAVE_SIZE = 1_000_000;
const opening = createGame();
const initial = summarize(opening);
const openingReport = {
  treasury: opening.treasury, prices: opening.prices, stock: { food: initial.food, wares: initial.wares },
  poor: initial.poor, satisfaction: initial.satisfaction,
};

const integer = (value, min = 0, max = 1_000_000_000) => Number.isSafeInteger(value) && value >= min && value <= max;
const score = (value) => typeof value === 'number' && value >= 0 && value <= 100;
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const goodMap = (value, check) => record(value) && GOODS.every((good) => check(value[good], good));
const classMap = (value, check) => record(value) && ORDER.every((type) => check(value[type]));
const fields = (value, names, check = (number) => integer(number)) => record(value) && names.every((name) => check(value[name]));
const id = (number) => integer(number, 1, initial.households);
const cashChange = (number) => integer(number, -initial.cash, initial.cash);
const price = (number, good) => integer(number, ...RULES.priceLimit[good]);
const option = (set, choice) => typeof choice === 'string' && Object.hasOwn(set, choice);
const sum = (items, get) => items.reduce((total, item) => total + get(item), 0);
const unique = (items) => new Set(items).size === items.length;
const matches = (actual, expected, keys = Object.keys(expected)) => keys.every((key) => actual[key] === expected[key]);

const ACCOUNT_FIELDS = ['sales', 'wholesale', 'purchases', 'rentIn', 'rentOut', 'tax', 'aid'];
const GROUP_FIELDS = ['households', 'population', 'cash', 'wealth', 'land', 'level', 'satisfaction'];

function lawsValid(laws) {
  return record(laws) && classMap(laws.taxes, (rate) => integer(rate, 0, 60))
    && option(LAND_LAWS, laws.land) && option(LABOR_LAWS, laws.labor) && option(RELIEF_LAWS, laws.relief)
    && integer(laws.budget, 0, RULES.reliefMaximum);
}

function householdValid(house, original, turn) {
  return record(house) && matches(house, original, ['id', 'social', 'members'])
    && ORDER.includes(house.job)
    && fields(house, ['cash', 'land', 'leased', 'letOut'])
    && integer(house.level, 0, 100) && integer(house.satisfaction, 0, 100) && integer(house.lastJob, 0, turn)
    && goodMap(house.stock, (amount) => integer(amount))
    && goodMap(house.coverage, (ratio, good) => typeof ratio === 'number' && ratio >= 0 && ratio <= 1
      && (turn === 0 || ratio === Math.round(ratio * need(house, good)) / need(house, good)))
    && fields(house.last, ACCOUNT_FIELDS) && cashChange(house.last.savings);
}

function insightsValid(report) {
  const data = report.insights;
  if (data === undefined) return true;
  return record(data)
    && classMap(data.groups, (group) => record(group) && integer(group.income, -1_000_000_000)
      && integer(group.poor, 0, initial.households))
    && fields(data.shortage, ['food', 'wares', 'any'], (value) => integer(value, 0, initial.households))
    && (data.retail === undefined ? data.policy === undefined : (
      goodMap(data.retail, (retail) => fields(retail, ['demand', 'supply']))
      && (report.lawsChanged
        ? record(data.policy) && lawsValid(data.policy.before) && lawsValid(data.policy.after)
          && !samePolicies(data.policy.before, data.policy.after)
        : data.policy === null)
    ));
}

function reportValid(report, turn) {
  return record(report) && report.turn === turn
    && fields(report, ['workedLand', 'leasedLand', 'tax', 'rent', 'relief', 'recipients', 'treasury', 'cash', 'land', 'poor', 'population'])
    && cashChange(report.treasuryChange) && integer(report.poorChange, -initial.households, initial.households)
    && score(report.satisfaction) && score(report.level)
    && typeof report.satisfactionChange === 'number' && score(Math.abs(report.satisfactionChange))
    && typeof report.lawsChanged === 'boolean'
    && classMap(report.taxByClass, (tax) => integer(tax))
    && classMap(report.groups, (group) => fields(group, GROUP_FIELDS))
    && goodMap(report.previousPrices, price)
    && fields(report.made, GOODS) && fields(report.used, GOODS) && fields(report.stock, GOODS)
    && goodMap(report.market, (market, good) => record(market) && price(market.price, good)
      && fields(market, ['wholesalePrice', 'demand', 'supply', 'sold', 'wholesale']))
    && Array.isArray(report.moves) && report.moves.length <= RULES.maxMoves
    && report.moves.every((move) => record(move) && id(move.id) && ORDER.includes(move.from) && ORDER.includes(move.to) && move.from !== move.to)
    && unique(report.moves.map((move) => move.id))
    && Array.isArray(report.landSales) && report.landSales.length <= RULES.maxSales
    && report.landSales.every((sale) => record(sale) && id(sale.buyer) && id(sale.seller) && sale.plots === 1 && sale.price === RULES.landPrice)
    && unique(report.landSales.flatMap(({ buyer, seller }) => [buyer, seller]))
    && insightsValid(report);
}

function insightsConsistent(report) {
  if (!report.insights) return true;
  const { groups, retail, shortage } = report.insights;
  const retailIncome = sum(GOODS, (good) => report.market[good].sold * report.market[good].price);
  return sum(ORDER, (type) => groups[type].income) === retailIncome
    && sum(ORDER, (type) => groups[type].poor) === report.poor
    && ORDER.every((type) => groups[type].poor <= report.groups[type].households)
    && shortage.any >= Math.max(shortage.food, shortage.wares) && shortage.any <= shortage.food + shortage.wares
    && GOODS.every((good) => {
      const perHouse = need(opening.houses[0], good);
      const unfilled = initial.households * perHouse - report.used[good];
      if (shortage[good] > unfilled || unfilled > shortage[good] * perHouse) return false;
      if (!retail) return true;
      const { demand, supply } = retail[good];
      const market = report.market[good];
      const wholesaleForOwnUse = market.demand - demand;
      return unfilled === demand - market.sold
        && wholesaleForOwnUse >= 0 && wholesaleForOwnUse <= market.wholesale
        && market.supply - supply === wholesaleForOwnUse
        && market.sold <= supply;
    });
}

function reportConsistent(report, previous) {
  const groups = Object.values(report.groups);
  if (report.cash !== initial.cash || report.land !== initial.land || report.population !== initial.population
    || report.poor > initial.households || report.recipients > initial.households
    || report.treasuryChange !== report.tax - report.relief || report.tax !== sum(ORDER, (type) => report.taxByClass[type])
    || report.workedLand > report.land || report.leasedLand > report.workedLand || report.rent > report.leasedLand * RULES.rentPerPlot
    || report.cash !== report.treasury + sum(groups, (group) => group.cash)
    || report.land !== sum(groups, (group) => group.land)
    || report.level !== sum(groups, (group) => group.level) / initial.households || !insightsConsistent(report)
    || report.satisfaction !== sum(groups, (group) => group.satisfaction) / initial.households) return false;
  if (!ORDER.every((type) => {
    const group = report.groups[type];
    return matches(group, initial.groups[type], ['households', 'population'])
      && group.wealth === group.cash + group.land * RULES.landPrice
      && group.level <= group.households * 100 && group.satisfaction <= group.households * 100;
  })) return false;
  if (!GOODS.every((good) => {
    const market = report.market[good];
    return market.wholesalePrice === Math.max(1, Math.floor(market.price * RULES.wholesaleRate))
      && market.sold <= Math.min(market.demand, market.supply) && market.wholesale <= market.supply
      && report.used[good] <= initial.households * need(opening.houses[0], good);
  })) return false;
  if (!previous) return true;
  return report.treasury === previous.treasury + report.treasuryChange
    && report.poorChange === report.poor - previous.poor
    && report.satisfactionChange === report.satisfaction - previous.satisfaction
    && matches(report.previousPrices, previous.prices, GOODS)
    && GOODS.every((good) => report.stock[good] === previous.stock[good] + report.made[good] - report.used[good]);
}

function validLeases(houses) {
  return sum(houses, (house) => house.leased) === sum(houses, (house) => house.letOut)
    && houses.every((house) => {
      const ownUse = house.job === 'farmer' ? Math.min(RULES.farmTarget, house.land) : 0;
      const tenantLimit = house.job === 'farmer' ? Math.min(RULES.farmTarget - ownUse, Math.floor(house.cash / RULES.rentPerPlot)) : 0;
      return house.leased <= tenantLimit && house.letOut <= house.land - ownUse;
    });
}

function openingConsistent(state) {
  return state.treasury === opening.treasury && matches(state.prices, opening.prices, GOODS)
    && matches(state.appliedLaws, opening.appliedLaws, ['land', 'labor', 'relief', 'budget'])
    && matches(state.appliedLaws.taxes, opening.appliedLaws.taxes, ORDER)
    && state.houses.every((house, index) => {
      const original = opening.houses[index];
      return matches(house, original, ['cash', 'land', 'job', 'lastJob', 'leased', 'letOut', 'level', 'satisfaction'])
        && matches(house.stock, original.stock, GOODS) && matches(house.coverage, original.coverage, GOODS)
        && matches(house.last, original.last, [...ACCOUNT_FIELDS, 'savings']);
    });
}

function cashFromLandSales(report) {
  const cash = new Map();
  for (const { buyer, seller, price } of report.landSales) {
    cash.set(buyer, -price);
    cash.set(seller, price);
  }
  return cash;
}

function latestConsistent(state, summary, legacy) {
  const [report, previous] = state.reports;
  const { houses, appliedLaws: laws } = state;
  if (!matches(report, summary, ['population', 'cash', 'land', 'level', 'satisfaction', 'poor'])
    || report.treasury !== state.treasury
    || !matches(report.stock, summary, GOODS)
    || !ORDER.every((type) => matches(report.groups[type], summary.groups[type], GROUP_FIELDS))
    || report.relief > laws.budget || (laws.relief === 'off' && report.relief !== 0)
    || (laws.land === 'frozen' && report.landSales.length > 0)
    || (laws.labor === 'fixed' && report.moves.length > 0)) return false;

  if (!GOODS.every((good) => state.prices[good] === report.market[good].price
    && report.used[good] === sum(houses, (house) => Math.round(house.coverage[good] * need(house, good))))) return false;
  if (report.insights) {
    const indicators = householdIndicators(houses);
    if (!matches(report.insights.shortage, indicators.shortage)
      || !ORDER.every((type) => matches(report.insights.groups[type], indicators.groups[type]))) return false;
  }
  const cashFromLand = cashFromLandSales(report);
  const moves = new Map(report.moves.map((move) => [move.id, move]));
  const priorGroups = previous?.groups ?? (state.turn === 1 ? initial.groups : null);

  for (const house of houses) {
    const account = house.last;
    const landCash = cashFromLand.get(house.id) ?? 0;
    const earned = operatingIncome(account);
    const priorCash = house.cash - account.savings;
    const beforeRelief = house.cash - landCash - account.aid;
    const beforeTax = beforeRelief + account.tax;
    const move = moves.get(house.id);
    if (account.savings !== earned - account.purchases - account.tax + account.aid + landCash
      || priorCash < 0 || beforeRelief < 0
      || account.tax !== Math.min(beforeTax, Math.floor(Math.max(0, earned) * laws.taxes[house.social] / 100))
      || house.level !== levelOf(house, legacy ? house.cash - landCash : house.cash)
      || (house.lastJob === report.turn) !== moves.has(house.id)
      || (move && (move.to !== house.job || (laws.labor === 'guild'
        && ![move.from, move.to].every((job) => job === 'farmer' || job === 'artisan'))))) return false;
    if (account.aid > 0 && (laws.relief === 'off' || account.aid > RULES.reliefPerHousehold[laws.relief]
      || beforeRelief + account.aid > RULES.reliefBelowCash
      || (laws.relief === 'targeted' && house.coverage.food === 1 && house.coverage.wares === 1))) return false;
  }

  if (!report.landSales.every(({ buyer, plots }) => houses[buyer - 1].land >= plots
    && (laws.land !== 'restricted' || houses[buyer - 1].social === 'landlord'))) return false;
  if (!ORDER.every((type) => {
    const group = houses.filter((house) => house.social === type);
    return report.taxByClass[type] === sum(group, (house) => house.last.tax)
      && (!priorGroups || priorGroups[type].cash === sum(group, (house) => house.cash - house.last.savings));
  })) return false;

  const wholesale = sum(GOODS, (good) => report.market[good].wholesale * report.market[good].wholesalePrice);
  const retail = sum(GOODS, (good) => report.market[good].sold * report.market[good].price);
  return sum(houses, (house) => house.last.sales) === wholesale + retail
    && sum(houses, (house) => house.last.wholesale) === wholesale
    && sum(houses, (house) => house.last.purchases) === retail
    && sum(houses, (house) => house.last.rentIn) === report.rent
    && sum(houses, (house) => house.last.rentOut) === report.rent
    && sum(houses, (house) => house.last.aid) === report.relief
    && houses.filter((house) => house.last.aid > 0).length === report.recipients;
}

function migrateLegacy(state) {
  if (!state.turn) return;
  // Historical satisfaction is already recorded. Recalculate the live level and its latest snapshot.
  for (const house of state.houses) house.level = levelOf(house);
  const summary = summarize(state);
  state.reports[0].level = summary.level;
  state.reports[0].groups = summary.groups;
}

function indicatorHistoryConsistent(state, startTurn) {
  if (!integer(startTurn, 1, state.turn + 1)) return false;
  let policies = state.appliedLaws;
  for (const report of state.reports) {
    if (report.turn < startTurn) {
      // The last pre-indicator season has a partial snapshot from the saved household accounts.
      if (report.insights?.retail || Boolean(report.insights) !== (report.turn === startTurn - 1)) return false;
      continue;
    }
    if (!report.insights?.retail) return false;
    const update = report.insights.policy;
    if (update) {
      if (!samePolicies(policies, update.after)) return false;
      policies = update.before;
    }
    if (report.turn === 1 && !samePolicies(policies, opening.appliedLaws)) return false;
  }
  return true;
}

export function readSave(text) {
  if (typeof text !== 'string' || text.length > MAX_SAVE_SIZE) throw new Error('저장 파일 크기를 확인해 주세요.');
  let state;
  try {
    state = JSON.parse(text);
  } catch {
    throw new Error('저장 파일을 읽을 수 없습니다. JSON 형식을 확인해 주세요.');
  }
  const legacy = state?.version === PRE_SALE_LEVEL_VERSION;
  if (![PRE_SALE_LEVEL_VERSION, PRE_INDICATORS_VERSION, PRE_INDICATOR_START_VERSION, VERSION].includes(state?.version)) {
    throw new Error('이 게임 버전과 호환되는 저장 파일을 선택해 주세요.');
  }
  if (!integer(state.turn) || !integer(state.treasury) || !lawsValid(state.laws) || !lawsValid(state.appliedLaws)
    || !goodMap(state.prices, price) || !Array.isArray(state.houses) || state.houses.length !== initial.households
    || !state.houses.every((house, index) => householdValid(house, opening.houses[index], state.turn))
    || !Array.isArray(state.reports) || state.reports.length !== Math.min(state.turn, RULES.reportLimit)
    || !state.reports.every((report, index) => reportValid(report, state.turn - index))) {
    throw new Error('저장 데이터에 누락되거나 잘못된 값이 있습니다.');
  }
  const summary = summarize(state);
  const preIndicators = state.version < PRE_INDICATOR_START_VERSION;
  // Version 3 can prove only the seasons that remain in the report window.
  const startTurn = state.version === VERSION ? state.insightsStartTurn
    : state.reports.findLast((report) => report.insights?.retail)?.turn ?? state.turn + 1;
  const validHistory = preIndicators ? state.reports.every((report) => !report.insights)
    : indicatorHistoryConsistent(state, startTurn);
  const reportsConsistent = state.reports.every((report, index) => {
    const prior = state.reports[index + 1];
    const previous = prior ? { ...prior, prices: Object.fromEntries(GOODS.map((good) => [good, prior.market[good].price])) }
      : report.turn === 1 ? openingReport : null;
    return reportConsistent(report, previous);
  });
  if (!matches(summary, initial, ['cash', 'population', 'land']) || !validLeases(state.houses) || !reportsConsistent
    || !validHistory
    || !(state.turn ? latestConsistent(state, summary, legacy) : openingConsistent(state))) {
    throw new Error('저장 데이터의 왕국 집계나 계절 기록이 일치하지 않습니다.');
  }
  if (legacy) migrateLegacy(state);
  if (preIndicators && state.turn) {
    state.reports[0].insights = householdIndicators(state.houses);
  }
  state.insightsStartTurn = startTurn;
  state.version = VERSION;
  return state;
}

export function createLocalSaves(getStorage = () => localStorage) {
  let paused = false;
  return {
    get paused() { return paused; },
    pause() { paused = true; },
    load() {
      try {
        const saved = getStorage().getItem(KEY);
        if (saved === null) return null;
        const state = readSave(saved);
        paused = false;
        return state;
      } catch (error) {
        paused = true;
        throw error;
      }
    },
    save(state, replace = false) {
      if (paused && !replace) return false;
      getStorage().setItem(KEY, JSON.stringify(state));
      paused = false;
      return true;
    },
  };
}
