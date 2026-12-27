export const POPULATION_RULES = Object.freeze({
  initialHouseholds: 3,
  peoplePerHousehold: 4,
  baseLaborPerHousehold: 2,
});

export function getPopulation(households) {
  const maxHouseholds = Math.floor(Number.MAX_SAFE_INTEGER / POPULATION_RULES.peoplePerHousehold);
  if (!Number.isSafeInteger(households) || households < 0 || households > maxHouseholds) {
    throw new RangeError('Households must be a nonnegative whole count with a safe population total.');
  }
  return {
    households,
    people: households * POPULATION_RULES.peoplePerHousehold,
    baseLabor: households * POPULATION_RULES.baseLaborPerHousehold,
  };
}
