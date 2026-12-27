import { getPopulation } from './population.js';

export const LABOR_ACTIVITIES = Object.freeze({
  farm: Object.freeze({ ongoing: true }),
  gather: Object.freeze({ ongoing: true, maxLabor: 2 }),
  log: Object.freeze({ ongoing: true }),
  clearField: Object.freeze({ ongoing: false, laborPerProject: 1 }),
  buildStorehouse: Object.freeze({ ongoing: false, laborPerProject: 2 }),
  buildHouse: Object.freeze({ ongoing: false, laborPerProject: 2 }),
});

function readAssignments(plan) {
  if (!plan || ![Object.prototype, null].includes(Object.getPrototypeOf(plan))) {
    throw new TypeError('A labor plan must map activity IDs to labor counts.');
  }
  return Reflect.ownKeys(plan).map((id) => {
    if (!Object.hasOwn(LABOR_ACTIVITIES, id)) throw new RangeError(`Unknown labor activity: ${String(id)}.`);
    const labor = plan[id];
    const { maxLabor = Infinity, laborPerProject = 1 } = LABOR_ACTIVITIES[id];
    if (!Number.isSafeInteger(labor) || labor < 0 || labor > maxLabor || labor % laborPerProject !== 0) {
      throw new RangeError(`Invalid labor count for ${id}.`);
    }
    return [id, labor];
  });
}

function laborBalance({ households, fields, availableLabor }, assignments) {
  const { baseLabor } = getPopulation(households);
  // The caller may supply a seasonal limit after applying any population-state rules.
  const available = availableLabor === undefined ? baseLabor : availableLabor;
  if (!Number.isSafeInteger(available) || available < 0 || available > baseLabor) {
    throw new RangeError('Available labor must be a whole count between zero and base labor.');
  }
  if (!Number.isSafeInteger(fields) || fields < 0) {
    throw new RangeError('Fields must be a nonnegative whole count.');
  }

  const assignedLabor = Object.values(assignments).reduce((total, labor) => total + labor, 0);
  if (!Number.isSafeInteger(assignedLabor)) throw new RangeError('Total assigned labor is too large.');
  const laborShortage = Math.max(0, assignedLabor - available);
  return {
    baseLabor,
    availableLabor: available,
    assignedLabor,
    unassignedLabor: Math.max(0, available - assignedLabor),
    laborShortage,
    // An overbooked plan needs an explicit edit before any allocation can be used.
    cultivatedFields: laborShortage ? null : Math.min(fields, assignments.farm ?? 0),
  };
}

// Recheck an existing plan when the household count, labor limit or fields change.
export function reviewLaborPlan(context, plan) {
  return laborBalance(context, Object.fromEntries(readAssignments(plan)));
}

// Apply changes together so labor can move between activities in one edit. Zero cancels an assignment.
export function updateLaborPlan(context, plan, changes) {
  const assignments = Object.fromEntries([...readAssignments(plan), ...readAssignments(changes)]);
  const { laborShortage } = laborBalance(context, assignments);
  if (laborShortage) throw new RangeError(`Labor plan exceeds available labor by ${laborShortage}.`);
  return Object.fromEntries(Object.entries(assignments).filter(([, labor]) => labor > 0));
}

// At a season boundary, carry ongoing assignments forward and review them against the new context.
export function carryLaborPlan(plan) {
  return Object.fromEntries(readAssignments(plan).filter(([id, labor]) => labor > 0 && LABOR_ACTIVITIES[id].ongoing));
}
