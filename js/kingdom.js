import {
  DEFAULT_LAWS, GOODS, LABOR_LAWS, LAND_LAWS, ORDER, RELIEF_LAWS, RULES, VERSION,
} from './config.js';
import { householdIndicators, operatingIncome, samePolicies } from './insights.js';

const clone = (data) => JSON.parse(JSON.stringify(data));
const sum = (items, value) => items.reduce((total, item) => total + value(item), 0);
const clamp = (number, min, max) => Math.min(max, Math.max(min, number));
const goodsCounter = () => ({ food: 0, wares: 0 });
const workAccount = () => ({ sales: 0, wholesale: 0, purchases: 0, rentIn: 0, rentOut: 0, tax: 0, aid: 0, savings: 0 });
export const need = (house, good) => house.members * (good === 'food' ? RULES.foodPerPerson : RULES.waresPerPerson);
const surplus = (house, good) => Math.max(0, house.stock[good] - need(house, good));
const deficit = (house, good) => Math.max(0, need(house, good) - house.stock[good]);
export const levelOf = (house, cash = house.cash) => {
  const consumption = RULES.subsistenceWeight * house.coverage.food + (1 - RULES.subsistenceWeight) * house.coverage.wares;
  return Math.round(clamp(10 + 65 * consumption + cash / 15, 0, 100));
};

export function createGame() {
  const houses = [];
  for (const type of ORDER) {
    const starting = RULES.households[type];
    for (let index = 0; index < starting.count; index++) {
      const house = {
        id: houses.length + 1, members: RULES.householdSize, job: type, social: type,
        cash: starting.cash + (index % 9 - 4) * 3, land: starting.land,
        leased: 0, letOut: 0, level: 0, satisfaction: starting.satisfaction + (index % 7 - 3),
        stock: { food: starting.food, wares: starting.wares },
        coverage: { food: 0.9, wares: 0.75 }, lastJob: 0, last: workAccount(),
      };
      house.level = levelOf(house);
      houses.push(house);
    }
  }
  const state = {
    version: VERSION, turn: 0, insightsStartTurn: 1, houses, treasury: RULES.startTreasury,
    laws: clone(DEFAULT_LAWS), appliedLaws: clone(DEFAULT_LAWS),
    prices: { ...RULES.initialPrice }, reports: [],
  };
  allocateLeases(houses, 0);
  return state;
}

export function totals(state) {
  return state.houses.reduce((out, house) => {
    out.population += house.members;
    out.cash += house.cash;
    out.food += house.stock.food;
    out.wares += house.stock.wares;
    out.land += house.land;
    return out;
  }, { population: 0, cash: state.treasury, food: 0, wares: 0, land: 0 });
}

export function summarize(state) {
  const groups = Object.fromEntries(ORDER.map((type) => [type, {
    households: 0, population: 0, cash: 0, wealth: 0, level: 0, satisfaction: 0, land: 0,
  }]));
  const occupations = Object.fromEntries(ORDER.map((type) => [type, 0]));
  let satisfaction = 0;
  let level = 0;
  let poor = 0;
  for (const house of state.houses) {
    const group = groups[house.social];
    group.households++;
    group.population += house.members;
    group.cash += house.cash;
    group.wealth += house.cash + house.land * RULES.landPrice;
    group.level += house.level;
    group.satisfaction += house.satisfaction;
    group.land += house.land;
    occupations[house.job]++;
    satisfaction += house.satisfaction;
    level += house.level;
    if (house.cash < RULES.reliefBelowCash) poor++;
  }
  return {
    ...totals(state), groups, occupations, poor,
    households: state.houses.length, satisfaction: satisfaction / state.houses.length,
    level: level / state.houses.length,
    leased: sum(state.houses, (house) => house.leased),
  };
}

function rotate(items, offset) {
  const start = offset % (items.length || 1);
  return items.slice(start).concat(items.slice(0, start));
}

function ownUse(house) {
  return house.job === 'farmer' ? Math.min(RULES.farmTarget, house.land) : 0;
}

function allocateLeases(houses, turn) {
  for (const house of houses) {
    house.leased = 0;
    house.letOut = 0;
  }
  const owners = rotate(houses.filter((house) => house.land > ownUse(house)), turn * 11);
  const tenants = rotate(houses.filter((house) => house.job === 'farmer' && house.land < RULES.farmTarget), turn * 23);
  const leases = [];
  let ownerIndex = 0;
  for (const tenant of tenants) {
    const affordable = Math.floor(tenant.cash / RULES.rentPerPlot);
    let wanted = Math.min(RULES.farmTarget - tenant.land, affordable);
    while (wanted > 0 && ownerIndex < owners.length) {
      const owner = owners[ownerIndex];
      const available = owner.land - ownUse(owner) - owner.letOut;
      const plots = Math.min(wanted, available);
      if (plots > 0) {
        owner.letOut += plots;
        tenant.leased += plots;
        wanted -= plots;
        leases.push({ owner, tenant, plots });
      }
      if (plots === available) ownerIndex++;
    }
  }
  return leases;
}

function plannedProduction(house, good, capacity) {
  const leftover = surplus(house, good);
  return Math.max(0, Math.floor(capacity - leftover * RULES.productionStockFactor));
}

function produce(houses, season) {
  const made = goodsCounter();
  for (const house of houses) {
    if (house.job === 'farmer') {
      const capacity = (ownUse(house) + house.leased) * RULES.foodPerPlot * RULES.harvest[season];
      const amount = plannedProduction(house, 'food', capacity);
      house.stock.food += amount;
      made.food += amount;
    }
    if (house.job === 'artisan') {
      const amount = plannedProduction(house, 'wares', house.members * RULES.waresPerWorker);
      house.stock.wares += amount;
      made.wares += amount;
    }
  }
  return made;
}

function transferGoods(seller, buyer, good, units, price, wholesale) {
  const coins = units * price;
  seller.stock[good] -= units;
  buyer.stock[good] += units;
  seller.cash += coins;
  buyer.cash -= coins;
  seller.last.sales += coins;
  if (wholesale) buyer.last.wholesale += coins;
  else buyer.last.purchases += coins;
}

function trade(houses, previousPrices, turn) {
  const market = {};
  const retail = {};
  for (const [index, good] of GOODS.entries()) {
    const demand = sum(houses, (house) => deficit(house, good));
    const supply = sum(houses, (house) => surplus(house, good));
    const [min, max] = RULES.priceLimit[good];
    const pressure = demand / Math.max(1, supply);
    const target = RULES.initialPrice[good] * Math.pow(pressure, RULES.priceResponse);
    const price = Math.round(clamp(previousPrices[good] * RULES.priceSmoothing + target * (1 - RULES.priceSmoothing), min, max));
    const wholesalePrice = Math.max(1, Math.floor(price * RULES.wholesaleRate));
    const merchants = rotate(houses.filter((house) => house.job === 'merchant'), turn * 7);
    const producers = rotate(houses.filter((house) => house.job !== 'merchant' && surplus(house, good)), turn * 13);
    let producerIndex = 0;
    let wholesale = 0;
    const allocation = Math.ceil(demand * RULES.merchantDemandShare / (merchants.length || 1));

    // Merchants buy stock with their own money and carry the risk of unsold goods.
    for (const merchant of merchants) {
      let wanted = Math.min(
        Math.max(0, allocation + need(merchant, good) - merchant.stock[good]),
        Math.floor(merchant.cash * RULES.merchantBudgetShare / wholesalePrice),
      );
      while (wanted > 0 && producerIndex < producers.length) {
        const seller = producers[producerIndex];
        const available = surplus(seller, good);
        const units = Math.min(available, wanted);
        if (units > 0) {
          transferGoods(seller, merchant, good, units, wholesalePrice, true);
          wholesale += units;
          wanted -= units;
        }
        if (units === available) producerIndex++;
      }
    }

    const sellers = [...merchants, ...producers.slice(producerIndex)].filter((house) => surplus(house, good));
    const buyers = rotate(houses.filter((house) => deficit(house, good)), turn * 37 + index * 17);
    retail[good] = {
      demand: sum(buyers, (house) => deficit(house, good)),
      supply: sum(sellers, (house) => surplus(house, good)),
    };
    let sellerIndex = 0;
    let sold = 0;
    for (const buyer of buyers) {
      const rentReserve = buyer.leased * RULES.rentPerPlot;
      let wanted = Math.min(deficit(buyer, good), Math.floor(Math.max(0, buyer.cash - rentReserve) / price));
      while (wanted > 0 && sellerIndex < sellers.length) {
        const seller = sellers[sellerIndex];
        const available = surplus(seller, good);
        const units = Math.min(wanted, available);
        transferGoods(seller, buyer, good, units, price, false);
        sold += units;
        wanted -= units;
        if (units === available) sellerIndex++;
      }
    }
    market[good] = { price, wholesalePrice, demand, supply, sold, wholesale };
  }
  return { market, retail };
}

function consume(houses) {
  const used = goodsCounter();
  for (const house of houses) {
    for (const good of GOODS) {
      const amount = Math.min(house.stock[good], need(house, good));
      house.stock[good] -= amount;
      house.coverage[good] = amount / need(house, good);
      used[good] += amount;
    }
  }
  return used;
}

function settle(state, leases) {
  const { houses, appliedLaws: laws } = state;
  const taxByClass = Object.fromEntries(ORDER.map((type) => [type, 0]));
  let rent = 0;
  for (const { owner, tenant, plots } of leases) {
    const payment = Math.min(tenant.cash, plots * RULES.rentPerPlot);
    tenant.cash -= payment;
    owner.cash += payment;
    tenant.last.rentOut += payment;
    owner.last.rentIn += payment;
    rent += payment;
  }
  let tax = 0;
  for (const house of houses) {
    const account = house.last;
    const income = operatingIncome(account);
    const payment = Math.min(house.cash, Math.floor(Math.max(0, income) * laws.taxes[house.social] / 100));
    house.cash -= payment;
    state.treasury += payment;
    account.tax = payment;
    taxByClass[house.social] += payment;
    tax += payment;
  }

  let relief = 0;
  let recipients = 0;
  if (laws.relief !== 'off') {
    const candidates = houses.filter((house) => house.cash < RULES.reliefBelowCash
      && (laws.relief === 'broad' || house.coverage.food < 1 || house.coverage.wares < 1));
    candidates.sort((a, b) => a.cash - b.cash || a.coverage.food - b.coverage.food || a.id - b.id);
    const cap = RULES.reliefPerHousehold[laws.relief];
    for (const house of candidates) {
      const payment = Math.min(cap, RULES.reliefBelowCash - house.cash, laws.budget - relief, state.treasury);
      if (!payment) break;
      house.cash += payment;
      state.treasury -= payment;
      house.last.aid = payment;
      relief += payment;
      recipients++;
    }
  }
  return { tax, taxByClass, rent, relief, recipients };
}

function updateWellbeing(house) {
  house.level = levelOf(house);
  const target = clamp(house.level - (1 - house.coverage.food) * 16, 5, 100);
  house.satisfaction = Math.round(house.satisfaction * RULES.satisfactionMomentum + target * (1 - RULES.satisfactionMomentum));
}

function moveJobs(state, market, turn) {
  const mode = state.appliedLaws.labor;
  const moves = [];
  if (mode === 'fixed') return moves;
  const fallback = {
    farmer: (RULES.farmTarget * RULES.foodPerPlot - RULES.householdSize * RULES.foodPerPerson) * market.food.price
      - RULES.farmTarget * RULES.rentPerPlot,
    artisan: (RULES.householdSize * RULES.waresPerWorker - RULES.householdSize * RULES.waresPerPerson) * market.wares.price,
    merchant: (market.food.price - market.food.wholesalePrice) * 12 + (market.wares.price - market.wares.wholesalePrice) * 4,
    landlord: RULES.estateReserve * RULES.rentPerPlot,
  };
  const accounts = Object.fromEntries(ORDER.map((type) => [type, { profit: 0, count: 0 }]));
  for (const house of state.houses) {
    const group = accounts[house.job];
    const a = house.last;
    const consumedValue = sum(GOODS, (good) => house.coverage[good] * need(house, good) * market[good].price);
    const retained = Math.max(0, consumedValue - a.purchases);
    group.profit += a.sales + a.rentIn - a.wholesale - a.rentOut - a.tax + retained;
    group.count++;
  }
  const counts = Object.fromEntries(ORDER.map((type) => [type, accounts[type].count]));
  const commonInvestment = { farmer: 25, artisan: 50, merchant: 150, landlord: 0 };
  const farmRoom = sum(state.houses, (house) => house.land) / RULES.farmTarget;
  const targets = mode === 'guild' ? ['farmer', 'artisan'] : ORDER;
  for (const house of rotate(state.houses, turn * 47)) {
    if (moves.length >= RULES.maxMoves) break;
    if (turn - house.lastJob < RULES.mobilityCooldown) continue;
    if (mode === 'guild' && !targets.includes(house.job)) continue;

    const estimate = (type) => {
      const group = accounts[type];
      const average = group.count ? group.profit / group.count : fallback[type];
      if (type === 'farmer') {
        return average * Math.min(1, farmRoom / Math.max(1, counts.farmer + 1))
          + Math.min(RULES.farmTarget, house.land) * RULES.rentPerPlot;
      }
      if (type === 'landlord') {
        return Math.min(house.land, sum(state.houses, (owner) => owner.letOut)) * RULES.rentPerPlot
          * (1 - state.appliedLaws.taxes[house.social] / 100);
      }
      if (type === 'artisan') {
        const capacity = market.wares.demand + market.wares.supply;
        return average * Math.min(1, capacity / Math.max(1, (counts.artisan + 1) * house.members * RULES.waresPerWorker));
      }
      return average * Math.min(1, Math.max(4, market.food.demand / 26) / (counts.merchant + 1));
    };

    let next = house.job;
    let best = estimate(next) + RULES.mobilityPremium;
    for (const type of targets) {
      if (type === house.job || house.cash < commonInvestment[type]) continue;
      if (type === 'landlord' && house.land < RULES.estateReserve) continue;
      const expected = estimate(type);
      if (expected > best) {
        next = type;
        best = expected;
      }
    }
    if (next !== house.job) {
      moves.push({ id: house.id, from: house.job, to: next });
      counts[house.job]--;
      counts[next]++;
      house.job = next;
      house.lastJob = turn;
    }
  }
  return moves;
}

function tradeLand(state, turn) {
  const { houses, appliedLaws: laws } = state;
  const sales = [];
  if (laws.land === 'frozen') return sales;
  const buyers = rotate(houses.filter((house) => (laws.land === 'open' || house.social === 'landlord')
    && (house.job === 'farmer' || house.social === 'landlord')), turn * 19);
  const sellers = rotate(houses.filter((house) => house.land > 0
    && (house.cash < RULES.sellerCashThreshold || house.land > ownUse(house) + house.letOut + RULES.estateReserve)), turn * 9);
  const soldBy = new Set();
  const boughtBy = new Set();
  for (const buyer of buyers) {
    if (sales.length >= RULES.maxSales) break;
    if (soldBy.has(buyer.id) || buyer.cash < RULES.landPrice + RULES.buyerCashReserve) continue;
    if (buyer.job === 'farmer' && buyer.land >= RULES.farmTarget) continue;
    const seller = sellers.find((house) => house !== buyer && !boughtBy.has(house.id) && !soldBy.has(house.id)
      && (house.land > ownUse(house) + house.letOut || (house.cash < RULES.sellerCashThreshold && house.land > 0))
      && (buyer.social !== 'landlord' || buyer.job === 'farmer' || house.cash < RULES.sellerCashThreshold));
    if (!seller) continue;
    buyer.cash -= RULES.landPrice;
    seller.cash += RULES.landPrice;
    buyer.land++;
    seller.land--;
    boughtBy.add(buyer.id);
    soldBy.add(seller.id);
    sales.push({ buyer: buyer.id, seller: seller.id, plots: 1, price: RULES.landPrice });
  }
  return sales;
}

export function advanceTurn(state) {
  const before = summarize(state);
  const priorCash = state.houses.map((house) => house.cash);
  const previousPrices = { ...state.prices };
  const turn = state.turn + 1;
  const season = state.turn % 4;
  const oldLaws = state.appliedLaws;
  state.appliedLaws = clone(state.laws);
  const lawsChanged = !samePolicies(oldLaws, state.appliedLaws);
  for (const house of state.houses) house.last = workAccount();
  const leases = allocateLeases(state.houses, state.turn);
  const workedLand = sum(state.houses, (house) => ownUse(house) + house.leased);
  const leasedLand = sum(leases, (lease) => lease.plots);
  const made = produce(state.houses, season);
  const { market, retail } = trade(state.houses, state.prices, turn);
  const used = consume(state.houses);
  const ledger = settle(state, leases);
  const moves = moveJobs(state, market, turn);
  const landSales = tradeLand(state, turn);
  state.houses.forEach((house, index) => {
    house.last.savings = house.cash - priorCash[index];
    updateWellbeing(house);
  });
  allocateLeases(state.houses, turn);
  state.turn = turn;
  state.prices = Object.fromEntries(GOODS.map((good) => [good, market[good].price]));
  const after = summarize(state);
  const insights = {
    ...householdIndicators(state.houses),
    retail,
    policy: lawsChanged ? { before: clone(oldLaws), after: clone(state.appliedLaws) } : null,
  };
  const report = {
    turn, made, used, market, moves, landSales, lawsChanged, previousPrices, workedLand, leasedLand,
    ...ledger, treasury: state.treasury, treasuryChange: ledger.tax - ledger.relief,
    cash: after.cash, stock: { food: after.food, wares: after.wares }, land: after.land,
    satisfaction: after.satisfaction, satisfactionChange: after.satisfaction - before.satisfaction,
    level: after.level, poor: after.poor, poorChange: after.poor - before.poor,
    population: after.population, groups: after.groups, insights,
  };
  state.reports.unshift(report);
  state.reports.length = Math.min(state.reports.length, RULES.reportLimit);
  return report;
}


export function seasonOf(turn) {
  return { year: Math.floor(turn / 4) + 1, season: turn % 4 };
}
