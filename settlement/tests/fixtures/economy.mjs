import { advance, newGame, planWelcome, planWork } from '../../economy/game.js';

export const villageRoute = [
  { farm: 3, clearField: 1, buildStorehouse: 2 },
  { farm: 5, clearField: 1 },
  { farm: 6 },
  { log: 4, clearField: 2 },
  { farm: 5, log: 1 },
  { farm: 5, log: 1 },
  { farm: 6 },
  { log: 1, clearField: 1, buildStorehouse: 2, buildHouse: 2, welcome: true },
  { farm: 7, log: 1 },
  { farm: 6, buildHouse: 2, welcome: true },
  { farm: 9, gather: 1 },
  { log: 7, clearField: 3 },
  { farm: 10 },
  { farm: 7, gather: 1, buildHouse: 2, welcome: true },
];

export function setPlan(state, plan) {
  const cleared = Object.fromEntries(Object.keys(state.plan).map((id) => [id, 0]));
  return planWork(state, { ...cleared, ...plan });
}

export function playRoute(route, initial = newGame()) {
  return route.reduce((state, { welcome, ...plan }) =>
    advance(planWelcome(setPlan(state, plan), welcome)), initial);
}
