import { availableWork, forecast, RULES, seasonName } from './game.js';

const num = new Intl.NumberFormat('ko-KR');
const number = (value) => num.format(value);
export const food = (value) => `${number(value)}개`;
const homes = (value) => `${number(value)}가구`;
const workInfo = {
  farm: ['농지 확대', `농지 +${RULES.fieldWork}필지 · 이번 계절부터 경작`, '❧'],
  store: ['저장 시설 확충', `식량 저장 한도 +${RULES.storageWork}개`, '▤'],
  home: ['거주 공간 확대', `거주 공간 +${RULES.housingWork}가구`, '⌂'],
  wait: ['정착지 유지'],
};

export const places = {
  farm: ['농지', '❧'],
  store: ['창고', '▤'],
  home: ['주거지', '⌂'],
  record: ['계절 기록', '◷'],
};

function guidance(state) {
  if (!state.households) return '식량난 끝에 주민이 모두 떠났습니다.';
  if (state.villageReached) return '마을에 도달했습니다. 이어서 계절을 보내며 마을을 유지할 수 있습니다.';
  if (state.hunger) return '지난 계절 식량이 부족해 이번에는 수확량이 줄어듭니다.';
  if (state.turn === 0) return '세 가구의 첫 겨울을 준비하세요. 농지를 일구고 수확을 비축합니다.';
  if (state.turn === 1) return '저장 시설을 확충할 수 있습니다.';
  if (state.turn === 4) return '첫해를 넘겼습니다. 집과 식량을 마련해 새 가구를 맞이하세요.';
  return '계절마다 한 가지 작업을 선택하고, 다음 계절까지 먹을 식량을 살펴보세요.';
}

function statusBar(state) {
  const turn = state.households ? state.turn : state.turn - 1;
  return `<dl class="village-status" aria-label="정착지 현황">
    <div data-feedback-region="정착지 현황"><dt class="sr-only">시점</dt><dd class="season" data-feedback-id="hero.season">${seasonName(turn)}</dd></div>
    <div data-feedback-region="인구"><dt data-feedback-id="stat.population.label">인구</dt><dd><strong data-feedback-id="stat.population.value">${number(state.households * RULES.peoplePerHousehold)}명</strong> <small data-feedback-id="stat.population.note">${homes(state.households)}</small></dd></div>
    <div data-feedback-region="비축 식량"><dt data-feedback-id="stat.food.label">비축 식량</dt><dd><strong data-feedback-id="stat.food.value">${food(state.food)}</strong></dd></div>
  </dl>`;
}

function landscape(state, place) {
  const heading = state.households ? (state.villageReached ? '작은 마을' : '작은 정착지') : '정착지가 비었습니다';
  return `<div class="landscape" data-feedback-region="정착지 전경">
    <img src="./assets/hamlet.webp" alt="" width="1600" height="533" fetchpriority="high">
    ${place ? '' : `<div class="landscape-caption">
      <h1 id="view-title" tabindex="-1" data-feedback-id="hero.heading">${heading}</h1>
      <p data-feedback-id="hero.guidance">${guidance(state)}</p>
    </div>`}
  </div>`;
}

function villageMenu(state) {
  return `<nav class="places" aria-label="마을 장소" data-feedback-region="마을 장소">
    ${Object.entries(places).map(([key, [label, icon]]) => `<a class="place-link" id="place-${key}" href="#${key}" data-place="${key}" data-feedback-id="place.${key}.entry">
      <span class="place-icon" aria-hidden="true">${icon}</span>${label}<span class="place-arrow" aria-hidden="true">›</span></a>`).join('')}
  </nav>
  ${state.households ? `<p class="goal" data-feedback-id="goal.progress" data-feedback-region="성장 목표">${state.villageReached ? '도달한 단계 · 마을' : `성장 목표 · ${RULES.villageHouseholds}가구의 마을`}</p>` : ''}`;
}

function forecastPanel(state, result) {
  const { current, next } = result;
  const notes = [];
  if (current.shortage) notes.push(`식량이 ${food(current.shortage)} 부족할 전망입니다.`);
  if (result.departures) notes.push(`${homes(result.departures)}가 떠날 전망입니다.`);
  if (current.overflow) notes.push(`저장 한도를 넘는 식량 ${food(current.overflow)}는 남길 수 없습니다.`);
  return `<section class="detail-section forecast" aria-labelledby="forecast-title" data-feedback-region="식량 전망">
    <header class="section-heading"><h2 id="forecast-title" data-feedback-id="forecast.title">식량 전망</h2><span data-feedback-id="forecast.season">${seasonName(state.turn)}</span></header>
    <dl class="forecast-rows">
      <div><dt data-feedback-id="forecast.harvest.label">예상 수확</dt><dd data-feedback-id="forecast.harvest.value">+${food(current.harvest)}</dd></div>
      <div><dt data-feedback-id="forecast.needed.label">필요 식량</dt><dd data-feedback-id="forecast.needed.value">${food(current.needed)}</dd></div>
      <div class="total"><dt data-feedback-id="forecast.stock.label">계절 말 예상 비축량</dt><dd data-feedback-id="forecast.stock.value">${food(current.food)}</dd></div>
    </dl>
    ${notes.length ? `<p class="${current.shortage ? 'warning' : 'note'}" data-feedback-id="forecast.notes">${notes.join(' ')}</p>` : ''}
    <div class="next-forecast">
      <div><strong data-feedback-id="forecast.next.heading">다음 계절 · ${seasonName(state.turn + 1)}</strong>
      <small data-feedback-id="forecast.next.detail">${next ? `예상 수확 ${food(next.harvest)} · 필요 ${food(next.needed)}` : '남는 주민이 없어 수확이 중단됩니다.'}</small></div>
      ${next ? `<strong data-feedback-id="forecast.next.result" class="${next.shortage ? 'short' : ''}">${next.shortage ? `${food(next.shortage)} 부족` : `비축 ${food(next.food)}`}</strong>` : ''}
    </div>
  </section>`;
}

function workChoice(state, id) {
  if (!availableWork(state).includes(id)) return '';
  const [title, detail, icon] = workInfo[id];
  return `<button class="choice" type="button" id="work-${id}" data-work="${id}" aria-pressed="${state.work === id}" data-feedback-region="계절 작업">
    <span class="work-icon" aria-hidden="true">${icon}</span>
    <span class="choice-text"><strong data-feedback-id="work.${id}.title">${title}</strong><small data-feedback-id="work.${id}.detail">${detail}</small></span>
  </button>`;
}

function welcomeChoice(state, result) {
  if (result.canWelcome) {
    return `<label class="welcome"><input type="checkbox" id="welcome" ${state.welcome ? 'checked' : ''}><span><strong data-feedback-id="work.welcome.title">새 가구 맞이하기</strong><small data-feedback-id="work.welcome.detail">계절 말에 한 가구가 들어옵니다. 다음 계절까지 먹을 식량과 거주 공간이 있습니다.</small></span></label>`;
  }
  if (state.turn >= 4 && result.homes > result.households) {
    return '<p class="note" data-feedback-id="work.welcome.unavailable">빈집은 있지만 새 가구를 맞이하려면 다음 계절까지 먹을 식량이 필요합니다.</p>';
  }
  return '';
}

function lastSeason(state) {
  if (!state.last) return '<p class="note" data-feedback-id="record.empty">아직 마친 계절이 없습니다.</p>';
  const last = state.last;
  const lines = [];
  if (last.shortage) lines.push(`식량 ${food(last.shortage)}가 부족했습니다.`);
  if (last.departures) lines.push(`${homes(last.departures)}가 정착지를 떠났습니다.`);
  if (last.arrivals) lines.push(`새 가구가 ${homes(last.arrivals)} 들어왔습니다.`);
  if (last.overflow) lines.push(`저장 한도를 넘긴 식량 ${food(last.overflow)}를 남기지 못했습니다.`);
  if (last.becameVillage) lines.push('여섯 가구가 모여 마을에 도달했습니다.');
  return `<section class="detail-section last" data-feedback-region="지난 계절 결산">
    <header class="section-heading"><h2 data-feedback-id="last.heading">${seasonName(state.turn - 1)} 결산</h2><span data-feedback-id="last.work">${workInfo[last.work][0]}</span></header>
    <p data-feedback-id="last.summary">수확 ${food(last.harvest)} · 소비 ${food(last.consumed)} · 남은 식량 ${food(last.food)}</p>
    ${lines.length ? `<p class="${last.shortage ? 'short' : ''}" data-feedback-id="last.notes">${lines.join(' ')}</p>` : ''}
  </section>`;
}

function placeContent(state, place) {
  switch (place) {
    case 'farm':
      return `<dl class="place-metrics" data-feedback-region="농지">
        <div><dt data-feedback-id="stat.fields.label">현재 농지</dt><dd data-feedback-id="stat.fields.value">${number(state.fields)}필지</dd></div>
        <div data-feedback-id="stat.fields.note"><dt>최대 경작</dt> <dd>${number(state.households * RULES.plotsPerHousehold)}필지</dd></div>
      </dl>
      ${workChoice(state, 'farm')}`;
    case 'store':
      return `<dl class="place-metrics" data-feedback-region="창고">
        <div><dt data-feedback-id="place.store.stock.label">현재 비축량</dt><dd data-feedback-id="place.store.stock.value">${food(state.food)}</dd></div>
        <div data-feedback-id="stat.food.note"><dt>저장 한도</dt> <dd>${food(state.capacity)}</dd></div>
      </dl>
      ${workChoice(state, 'store')}
      ${state.households ? forecastPanel(state, forecast(state)) : ''}`;
    case 'home':
      return `<dl class="place-metrics" data-feedback-region="주거지">
        <div><dt data-feedback-id="place.home.population.label">현재 가구</dt><dd data-feedback-id="place.home.population.value">${homes(state.households)}</dd></div>
        <div><dt data-feedback-id="stat.homes.label">거주 공간</dt><dd data-feedback-id="stat.homes.value">${homes(state.homes)}</dd></div>
        <div data-feedback-id="stat.homes.note"><dt>빈집</dt> <dd>${homes(state.homes - state.households)}</dd></div>
      </dl>
      ${workChoice(state, 'home')}
      ${state.households ? welcomeChoice(state, forecast(state)) : ''}`;
    case 'record':
      return lastSeason(state);
  }
}

function detail(state, place) {
  const [title] = places[place];
  return `<section class="panel detail" aria-labelledby="view-title" data-feedback-region="${title}">
    <header class="detail-header">
      <h1 id="view-title" tabindex="-1" data-feedback-id="place.${place}.title">${title}</h1>
      <button class="button quiet" type="button" id="return-village" data-feedback-id="place.back"><span aria-hidden="true">←</span> 마을</button>
    </header>
    ${placeContent(state, place)}
  </section>`;
}

function planBar(state) {
  if (!state.households) {
    return `<section class="panel game-over" data-feedback-region="정착 종료"><h2 data-feedback-id="end.heading">정착을 다시 시작할 수 있습니다</h2><button class="button primary" id="restart" type="button" data-feedback-id="end.restart">다시 시작</button></section>`;
  }
  return `<section class="plan-bar" aria-labelledby="plan-title" data-feedback-region="계절 작업">
    <div class="plan-info">
      <h2 id="plan-title" data-feedback-id="work.title">작업 계획</h2>
      <div class="plan-current"><strong data-feedback-id="plan.work">${workInfo[state.work][0]}</strong>${state.welcome ? ' <span data-feedback-id="plan.welcome">· 새 가구 맞이하기</span>' : ''}</div>
    </div>
    <div class="plan-actions">
      <button class="button quiet" id="work-wait" data-work="wait" type="button" aria-pressed="${state.work === 'wait'}" data-feedback-id="work.wait.title">${workInfo.wait[0]}</button>
      <button class="button primary advance" type="button" id="advance" data-feedback-id="work.advance">계절 진행 <span aria-hidden="true">→</span></button>
    </div>
  </section>`;
}

export function villageView(state, place) {
  return `${statusBar(state)}
    <div class="village-scene${place ? ' with-detail' : ''}">
      ${landscape(state, place)}
      ${place ? detail(state, place) : ''}
    </div>
    ${place ? '' : villageMenu(state)}
    ${planBar(state)}`;
}
