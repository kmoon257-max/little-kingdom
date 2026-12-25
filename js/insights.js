import { CLASS_NAMES, LABOR_LAWS, LAND_LAWS, ORDER, RELIEF_LAWS, RULES } from './config.js';

export function operatingIncome(account) {
  return account.sales + account.rentIn - account.wholesale - account.rentOut;
}

export function householdIndicators(houses) {
  const groups = Object.fromEntries(ORDER.map((type) => [type, { income: 0, poor: 0 }]));
  const shortage = { food: 0, wares: 0, any: 0 };
  for (const house of houses) {
    const group = groups[house.social];
    group.income += operatingIncome(house.last);
    if (house.cash < RULES.reliefBelowCash) group.poor++;
    if (house.coverage.food < 1) shortage.food++;
    if (house.coverage.wares < 1) shortage.wares++;
    if (house.coverage.food < 1 || house.coverage.wares < 1) shortage.any++;
  }
  return { groups, shortage };
}

export function coverageRate(report, good) {
  const perPerson = good === 'food' ? RULES.foodPerPerson : RULES.waresPerPerson;
  return report.used[good] / (report.population * perPerson);
}

export function retailShortfalls(retail, sold) {
  return {
    goods: Math.max(0, retail.demand - retail.supply),
    purchasingPower: Math.min(retail.demand, retail.supply) - sold,
  };
}

export function policyChanges(before, after) {
  const changes = [];
  for (const type of ORDER) {
    if (before.taxes[type] !== after.taxes[type]) {
      changes.push({ label: `${CLASS_NAMES[type]} 세율`, before: `${before.taxes[type]}%`, after: `${after.taxes[type]}%` });
    }
  }
  for (const [key, label, options] of [
    ['land', '토지법', LAND_LAWS], ['labor', '노동법', LABOR_LAWS], ['relief', '구휼법', RELIEF_LAWS],
  ]) {
    if (before[key] !== after[key]) changes.push({ label, before: options[before[key]][0], after: options[after[key]][0] });
  }
  if (before.budget !== after.budget) {
    changes.push({ label: '계절 구휼 예산', before: `${before.budget.toLocaleString('ko-KR')}닢`, after: `${after.budget.toLocaleString('ko-KR')}닢` });
  }
  return changes;
}

export function samePolicies(before, after) {
  return ORDER.every((type) => before.taxes[type] === after.taxes[type])
    && before.land === after.land && before.labor === after.labor
    && before.relief === after.relief && before.budget === after.budget;
}

export function reportIndicators(state, report) {
  if (report.insights) return report.insights;
  if (report.turn === state.turn) return householdIndicators(state.houses);
  return null;
}
