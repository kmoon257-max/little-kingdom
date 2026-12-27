import { seasonName } from '../game.js';
import { LABOR_ACTIVITIES } from '../labor.js';
import { getPopulation } from '../population.js';
import { entryView as settlementEntry, welcomeCancellation } from '../views.js';
import { forecast, outlook, planWork, PROJECTS, reviewPlan, RULES } from './game.js';

export { welcomeCancellation };
export const entryView = (save, canReturn) => settlementEntry(save, canReturn, '../assets/hamlet.webp');

export const places = {
  farm: ['농지', '❧', ['farm', 'clearField']],
  store: ['창고', '▤', ['buildStorehouse']],
  home: ['주거지', '⌂', ['buildHouse']],
  woods: ['숲', '♣', ['gather', 'log']],
  record: ['계절 기록', '◷'],
  plan: ['노동력 배분', '', Object.keys(LABOR_ACTIVITIES)],
};

const activityNames = {
  farm: '농업', gather: '채집', log: '벌목', clearField: '농지 개간',
  buildStorehouse: '창고 건설', buildHouse: '주택 건설',
};
const format = new Intl.NumberFormat('ko-KR');
const qty = (amount) => format.format(amount) + '개';
const households = (amount) => format.format(amount) + '가구';
const fields = (amount) => format.format(amount) + '필지';
const number = (amount) => format.format(amount);
const item = (id, label, value, total = false) => `<div${total ? ' class="total"' : ''}><dt data-feedback-id="${id}.label">${label}</dt><dd data-feedback-id="${id}.value">${value}</dd></div>`;
const heading = (id, text) => `<header class="section-heading"><h2 data-feedback-id="${id}">${text}</h2></header>`;
const warning = (id, text) => `<p class="warning" data-feedback-id="${id}">${text}</p>`;
const note = (id, text) => `<p class="note" data-feedback-id="${id}">${text}</p>`;
const button = (id, feedback, label, style = 'quiet', disabled = false) =>
  `<button class="button ${style}" id="${id}" type="button" data-feedback-id="${feedback}"${disabled ? ' disabled' : ''}>${label}</button>`;
const planLink = (id, feedback, label) =>
  `<a href="#plan" class="button quiet" id="${id}" data-place="plan" data-feedback-id="${feedback}">${label}</a>`;

function statusBar(state) {
  const population = getPopulation(state.households);
  return `<dl class="village-status" aria-label="정착지 현황" data-feedback-region="정착지 현황">
    <div><dt class="sr-only">시점</dt><dd class="season" data-feedback-id="hero.season">${seasonName(state.households ? state.turn : state.turn - 1)}</dd></div>
    ${item('stat.population', '인구', `${number(population.people)}명 · ${households(population.households)}`)}
    ${item('stat.food', '비축 식량', qty(state.food))}
    ${item('stat.wood', '보유 목재', qty(state.wood))}
    ${item('stat.labor', '가용 노동력', `${number(state.availableLabor)} / ${number(population.baseLabor)}`)}
  </dl>`;
}

function landscape(state, place) {
  const title = state.households ? (state.villageReached ? '작은 마을' : '작은 정착지') : '정착지가 비었습니다';
  const goal = state.villageReached ? '도달한 단계 · 마을' : `성장 목표 · ${households(RULES.villageHouseholds)}의 마을`;
  return `<div class="landscape" data-feedback-region="정착지 전경">
    <img src="../assets/hamlet.webp" alt="" width="1600" height="533" fetchpriority="high">
    ${place ? '' : `<div class="landscape-caption">
      <h1 id="view-title" tabindex="-1" data-feedback-id="hero.heading">${title}</h1>
      ${state.households ? `<p data-feedback-id="goal.progress">${goal}</p>` : ''}
    </div>`}
  </div>`;
}

function villageMenu(state) {
  const routes = state.households ? ['farm', 'store', 'home', 'woods', 'record'] : ['record'];
  return `<nav class="places" aria-label="마을 장소" data-feedback-region="마을 장소">${routes.map((key) => {
    const [label, icon] = places[key];
    return `<a class="place-link" id="place-${key}" href="#${key}" data-place="${key}" data-feedback-id="place.${key}.entry"><span class="place-icon" aria-hidden="true">${icon}</span>${label}<span class="place-arrow" aria-hidden="true">›</span></a>`;
  }).join('')}</nav>`;
}

export function workSummary(plan) {
  return Object.keys(activityNames).filter((id) => plan[id]).map((id) => `${activityNames[id]} ${number(plan[id])}`).join(' · ') || '배정 없음';
}

function shortageText(review) {
  const messages = [];
  if (review.laborShortage) messages.push(`가용 노동력 ${number(review.laborShortage)} 부족. 배분을 줄여 주세요.`);
  if (review.woodShortage) messages.push(`시작 목재 ${qty(review.woodShortage)} 부족. 건설 수량을 줄여 주세요.`);
  return messages.join(' ');
}

function planBar(state, review, cancelled, place) {
  if (!state.households) {
    return `<section class="panel game-over" data-feedback-region="정착 종료"><h2 data-feedback-id="end.heading">주민이 모두 떠났습니다</h2>${button('restart', 'end.restart', '다시 시작', 'primary')}</section>`;
  }
  return `<section class="plan-bar" aria-labelledby="plan-title" data-feedback-region="계절 작업">
    <div class="plan-info">
      <h2 id="plan-title" data-feedback-id="work.title">작업 계획</h2>
      <div class="plan-current"><strong data-feedback-id="plan.work">${workSummary(state.plan)}</strong>${state.welcome ? ' <span data-feedback-id="plan.welcome">· 새 가구 맞이하기</span>' : ''}</div>
      <p class="section-context" data-feedback-id="economy.plan.balance">배정 ${number(review.assignedLabor)} / 가용 ${number(review.availableLabor)} · 미배정 ${number(review.unassignedLabor)}</p>
      ${review.valid ? '' : warning('economy.plan.invalid', shortageText(review))}
      ${cancelled ? `<p class="plan-notice" data-feedback-id="plan.welcome.cancelled">${welcomeCancellation}</p>` : ''}
    </div>
    <div class="plan-actions">
      ${place === 'plan' ? '' : planLink('open-plan', 'economy.plan.open', '배분 조정')}
      ${button('advance', 'work.advance', '계절 진행 <span aria-hidden="true">→</span>', 'primary', !review.valid)}
    </div>
  </section>`;
}

function seasonRows(id, result, actual = false) {
  const opening = result.opening;
  const { projects } = result;
  const effects = [
    projects.clearField && `농지 +${fields(projects.clearField * PROJECTS.clearField.adds)}`,
    projects.buildStorehouse && `저장 한도 +${qty(projects.buildStorehouse * PROJECTS.buildStorehouse.adds)}`,
    projects.buildHouse && `거주 공간 +${households(projects.buildHouse * PROJECTS.buildHouse.adds)}`,
  ].filter(Boolean);
  return `<dl class="forecast-rows">
    ${item(id + '.opening', '시작 식량', qty(opening.food))}
    ${item(id + '.worked', '경작', fields(result.worked))}
    ${item(id + '.harvest', '식량 생산', `${qty(result.harvest)} <small>(농업 ${number(result.farmFood)} · 채집 ${number(result.gatheredFood)})</small>`)}
    ${item(id + '.needed', '식량 수요', qty(result.needed))}
    ${item(id + '.consumed', actual ? '식량 소비' : '예상 식량 소비', qty(result.consumed))}
    ${result.shortage ? item(id + '.shortage', '부족 식량', qty(result.shortage)) : ''}
    ${item(id + '.storage', '이번 계절 저장 한도', qty(opening.capacity))}
    ${item(id + '.overflow', '저장 초과 손실', qty(result.overflow))}
    ${item(id + '.stock', '계절 말 비축 식량', qty(result.food), true)}
    ${item(id + '.wood.opening', '시작 목재', qty(opening.wood))}
    ${item(id + '.wood.cost', '건설에 쓰는 목재', qty(result.woodCost))}
    ${item(id + '.wood.production', '벌목 생산', qty(result.loggedWood))}
    ${item(id + '.wood.stock', '계절 말 보유 목재', qty(result.wood), true)}
    ${effects.length ? item(id + '.construction', '계절 말 완공 효과', effects.join(' · ')) : ''}
    ${result.departures || result.arrivals
      ? item(id + '.households', '계절 말 가구 변동', result.arrivals ? `합류 ${households(result.arrivals)}` : `이탈 ${households(result.departures)}`) : ''}
  </dl>`;
}

function nextSeason(id, state, next) {
  if (!state.households) return warning(id + '.end', '남은 가구가 없어 정착이 끝납니다.');
  const available = `가용 노동력 ${number(state.availableLabor)} / 기본 ${number(getPopulation(state.households).baseLabor)}`;
  const description = next.food
    ? (next.food.shortage ? `유지 배분 기준 식량 ${qty(next.food.shortage)} 부족 예상.` : `유지 배분 기준 비축 식량 ${qty(next.food.food)} 예상.`)
    : `유지 배분이 가용 노동력을 ${number(next.laborShortage)} 초과합니다. 배분을 조정해 주세요.`;
  return `<section class="detail-section forecast" data-feedback-region="다음 계절 전망">
    ${heading(id + '.title', '다음 계절 전망')}
    <p class="section-context" data-feedback-id="${id}.labor">${seasonName(state.turn)} · ${available}</p>
    ${next.food && !next.food.shortage ? note(id + '.outlook', description) : warning(id + '.outlook', description)}
  </section>`;
}

const arrivalReasons = {
  season: '둘째 해 봄부터 새 가구를 맞이할 수 있습니다.',
  shortage: '이번 계절에 식량이 부족하면 새 가구를 맞이할 수 없습니다.',
  housing: '계절 말에 빈집이 필요합니다.',
  reserve: '계절 말 비축 식량이 8개 이상이어야 합니다.',
  nextFood: '노동력을 식량 생산에 모두 써도 다음 계절 수요를 충족할 수 없습니다.',
};

function welcomePanel(state, result) {
  const arrival = result.arrival;
  return `<section class="detail-section welcome-option" data-feedback-region="새 가구 맞이하기">
    ${heading(result.canWelcome ? 'welcome.title' : 'welcome.unavailable.title', '새 가구 맞이하기')}
    <p class="section-context" data-feedback-id="welcome.labor">다음 계절 기본 노동력 +${getPopulation(1).baseLabor} · 계절 식량 수요 +${qty(RULES.foodPerHousehold)} · 빈집 1채 사용</p>
    ${arrival ? `<dl class="forecast-rows">
      ${item('economy.welcome.max', '합류 시 다음 계절 최대 확보 식량', qty(arrival.maxSupply) + ' / 수요 ' + qty(arrival.needed))}
      ${item('economy.welcome.kept', '합류 시 유지 배분 기준', arrival.keptShortage === null ? '노동력 배분 조정 필요'
        : arrival.keptShortage ? `식량 ${qty(arrival.keptShortage)} 부족 예상` : '식량 수요 충족 예상')}
    </dl>` : ''}
    ${result.canWelcome ? `<label class="welcome"><input id="welcome" type="checkbox"${state.welcome ? ' checked' : ''}><span data-feedback-id="welcome.select">이번 계절 말 새 가구 맞이하기</span></label>`
      : note('economy.welcome.reason', arrival ? arrivalReasons[arrival.reason] : '작업 계획을 조정하면 합류 조건을 확인할 수 있습니다.')}
  </section>`;
}

function activityHint(state, id) {
  const season = state.turn % RULES.farmYield.length;
  if (id === 'farm') return `노동력 1당 농지 1필지 · 필지당 식량 ${qty(RULES.farmYield[season])}`;
  if (id === 'gather') return `노동력 1당 식량 ${qty(RULES.gatherYield[season])} · 최대 노동력 ${LABOR_ACTIVITIES.gather.maxLabor}`;
  if (id === 'log') return `노동력 1당 목재 ${qty(RULES.logYield)}`;
  const { wood, adds } = PROJECTS[id];
  const effects = { clearField: `농지 +${fields(adds)}`, buildStorehouse: `저장 한도 +${qty(adds)}`, buildHouse: `거주 공간 +${households(adds)}` };
  return `1건당 노동력 ${LABOR_ACTIVITIES[id].laborPerProject} · 목재 ${qty(wood)} · ${effects[id]}`;
}

function editor(state, place, ids) {
  return `<form id="allocation-editor" class="detail-section labor-editor" novalidate data-feedback-region="노동력 배분">
    ${place === 'plan' ? '' : heading(`economy.${place}.editor`, '배분 조정')}
    ${ids.map((id) => {
      const count = (state.plan[id] ?? 0) / (LABOR_ACTIVITIES[id].laborPerProject ?? 1);
      const inputId = 'labor-' + id;
      const label = activityNames[id] + (PROJECTS[id] ? ' 건수' : ' 노동력');
      return `<div class="labor-row">
        <div><label for="${inputId}" data-feedback-id="economy.activity.${id}.label">${label}</label>
        <p id="${inputId}-hint" data-feedback-id="economy.activity.${id}.hint">${activityHint(state, id)}</p></div>
        <div class="labor-stepper">
          <button class="button quiet" type="button" data-step="-1" aria-label="${label} 줄이기" aria-controls="${inputId}">−</button>
          <input id="${inputId}" name="${id}" type="number" min="0" step="1" inputmode="numeric" value="${count}" aria-describedby="${inputId}-hint">
          <button class="button quiet" type="button" data-step="1" aria-label="${label} 늘리기" aria-controls="${inputId}">+</button>
        </div>
      </div>`;
    }).join('')}
    <p class="note" id="draft-budget" tabindex="-1" role="status" data-feedback-id="economy.draft.budget"></p>
    <p class="warning" id="draft-invalid" role="status" data-feedback-id="economy.draft.invalid" hidden></p>
    <div class="season-actions">
      <button class="button quiet" id="reset-allocation" type="reset" data-feedback-id="economy.draft.reset">편집 취소</button>
      <button class="button primary" id="apply-allocation" type="submit" data-feedback-id="economy.draft.apply">배분 적용</button>
    </div>
    <details class="detail-section forecast economy-preview">
      <summary data-feedback-id="economy.draft.preview.title">예상 생산과 계절 말 재고</summary>
      <div id="draft-preview"></div>
    </details>
  </form>`;
}

export function mountEditor(root, state, apply) {
  const form = root.querySelector('#allocation-editor');
  if (!form) return;
  const fields = [...form.querySelectorAll('input[type="number"]')];
  const budget = form.querySelector('#draft-budget');
  const warning = form.querySelector('#draft-invalid');
  const preview = form.querySelector('#draft-preview');
  const submit = form.querySelector('#apply-allocation');
  const advance = root.querySelector('#advance');
  const reset = form.querySelector('#reset-allocation');
  const welcome = root.querySelector('#welcome');
  const committedValid = reviewPlan(state).valid;
  const details = preview.closest('details');
  let draft = null;

  function update() {
    const dirty = fields.some((field) => field.value !== field.defaultValue);
    draft = null;
    let message = '';
    let totals = '';
    let projection = '';
    const changes = {};
    for (const field of fields) {
      const count = field.valueAsNumber;
      const activity = LABOR_ACTIVITIES[field.name];
      if (!Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(count * (activity.laborPerProject ?? 1))) {
        message = '배분과 건수는 0 이상의 정수로 입력해 주세요.';
        break;
      }
      if (count > (activity.maxLabor ?? Infinity)) {
        message = `채집 노동력은 최대 ${activity.maxLabor}까지 배정할 수 있습니다.`;
        break;
      }
      changes[field.name] = count * (activity.laborPerProject ?? 1);
    }
    if (!message) {
      const candidate = { ...state, plan: { ...state.plan, ...changes } };
      try {
        const review = reviewPlan(candidate);
        totals = `배정 ${number(review.assignedLabor)} / 가용 ${number(review.availableLabor)} · 미배정 ${number(review.unassignedLabor)} · 건설 목재 ${number(review.woodCost)} / 보유 ${number(state.wood)}`;
        message = shortageText(review);
        if (review.valid) {
          draft = changes;
          const result = forecast(candidate);
          projection = seasonRows('economy.draft.preview', result.current);
        }
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        message = '배분 수치가 너무 큽니다.';
      }
    }
    budget.textContent = totals;
    budget.hidden = !totals;
    warning.textContent = message;
    warning.hidden = !message;
    if (preview.innerHTML !== projection) preview.innerHTML = projection;
    details.hidden = !projection;
    submit.disabled = !dirty || !draft;
    reset.disabled = !dirty;
    advance.disabled = dirty || !committedValid;
    if (welcome) welcome.disabled = dirty;
  }

  form.addEventListener('beforeinput', (event) => {
    if (document.body.classList.contains('feedback-picking')) event.preventDefault();
  });
  form.addEventListener('keydown', (event) => {
    if (event.target.matches('input') && event.key !== 'Tab' && document.body.classList.contains('feedback-picking')) event.preventDefault();
  });
  form.addEventListener('input', update);
  form.addEventListener('reset', () => queueMicrotask(update));
  form.addEventListener('click', (event) => {
    const step = event.target.closest('[data-step]');
    if (!step) return;
    const input = form.querySelector('#' + step.getAttribute('aria-controls'));
    input.value = Math.max(0, (input.valueAsNumber || 0) + Number(step.dataset.step));
    update();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (document.body.classList.contains('feedback-picking') || submit.disabled || !draft) return;
    apply(planWork(state, draft));
  });
  update();
}

function placeFacts(state, place) {
  if (place === 'farm') return item('economy.farm.fields', '현재 농지', fields(state.fields));
  if (place === 'store') return item('place.store.stock', '현재 비축 식량', qty(state.food)) + item('place.store.capacity', '식량 저장 한도', qty(state.capacity));
  if (place === 'home') return item('economy.home.homes', '거주 가능 가구', households(state.homes)) + item('economy.home.empty', '빈집', `${state.homes - state.households}채`);
  if (place === 'woods') return item('economy.woods.wood', '현재 목재', qty(state.wood));
  return '';
}

function seasonRecord(state) {
  if (!state.last) return note('economy.record.empty', '아직 마친 계절이 없습니다.');
  return `<section class="detail-section last" data-feedback-region="지난 계절 결산">
    <p class="section-context" data-feedback-id="economy.last.date">${seasonName(state.last.opening.turn)} · ${workSummary(state.last.plan)}</p>
    ${seasonRows('last', state.last, true)}
    ${state.last.becameVillage ? note('economy.last.village', `${households(RULES.villageHouseholds)}의 마을에 도달했습니다.`) : ''}
    ${state.households ? nextSeason('economy.last.next', state, outlook(state)) : warning('economy.last.end', '주민이 모두 떠나 정착이 끝났습니다.')}
  </section>`;
}

function reviewSeason(state, result) {
  if (!result.current) return `${warning('economy.review.invalid', shortageText(result.review))}
    <div class="season-actions">${planLink('review-plan', 'economy.review.adjust', '배분 조정')}</div>`;
  return `<p class="section-context" data-feedback-id="economy.review.plan">${workSummary(state.plan)}</p>
    ${seasonRows('season.review', result.current)}
    ${nextSeason('economy.review.next', result.next, result.outlook)}
    <div class="season-actions">${button('cancel-season', 'season.review.cancel', '돌아가기')}${button('confirm-season', 'season.review.confirm', '계절 진행 확정', 'primary')}</div>`;
}

function detail(state, place, result) {
  const special = { review: '계절 진행 확인', result: '계절 결산' };
  const title = special[place] ?? places[place][0];
  const ids = places[place]?.[2];
  const close = button('return-village', 'place.back', '<span aria-hidden="true">←</span> 돌아가기');
  let content;
  if (place === 'review') content = reviewSeason(state, result);
  else if (place === 'record' || place === 'result') {
    content = seasonRecord(state);
    if (place === 'result') content += `<div class="season-actions">${button('finish-season', 'season.result.village', '마을로 돌아가기', 'primary')}</div>`;
  } else {
    const facts = placeFacts(state, place);
    content = `${facts ? `<dl class="place-metrics">${facts}</dl>` : ''}
      ${ids && state.households ? editor(state, place, ids) : ''}
      ${place === 'home' && state.households ? welcomePanel(state, result) : ''}`;
  }
  return `<section class="panel detail" aria-labelledby="view-title" data-feedback-region="${title}">
    <header class="detail-header"><h1 id="view-title" tabindex="-1" data-feedback-id="${special[place] ? 'season.' + place + '.title' : 'place.' + place + '.title'}">${title}</h1>${special[place] ? '' : close}</header>
    ${content}
  </section>`;
}

export function villageView(state, place, cancelled) {
  const result = forecast(state);
  return `${statusBar(state)}
    <div class="village-scene${place ? ' with-detail' : ''}">
      ${landscape(state, place)}
      ${place ? detail(state, place, result) : ''}
    </div>
    ${place ? '' : villageMenu(state)}
    ${place === 'review' || place === 'result' ? '' : planBar(state, result.review, cancelled, place)}`;
}
