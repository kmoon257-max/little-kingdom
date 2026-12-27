import { availableWork, forecast, planWelcome, planWork, RULES, seasonName } from './game.js';

const num = new Intl.NumberFormat('ko-KR');
const number = (value) => num.format(value);
const food = (value) => `${number(value)}개`;
const homes = (value) => `${number(value)}가구`;
const plots = (value) => `${number(value)}필지`;
const workInfo = {
  farm: ['농지 확대', `농지 +${RULES.fieldWork}필지 · 이번 계절 적용`, '❧'],
  store: ['저장 시설 확충', `식량 저장 한도 +${RULES.storageWork}개 · 이번 계절 적용`, '▤'],
  home: ['거주 공간 확대', `거주 공간 +${RULES.housingWork}가구 · 계절 말 적용`, '⌂'],
  wait: ['정착지 유지', '현재 시설로 계절을 보냅니다.', '◷'],
};
export const welcomeCancellation = '작업 변경으로 새 가구 맞이하기가 취소되었습니다.';

export const places = {
  farm: ['농지', '❧'],
  store: ['창고', '▤'],
  home: ['주거지', '⌂'],
  record: ['계절 기록', '◷'],
};

const hamletImage = (src) => `<img src="${src}" alt="" width="1600" height="533" fetchpriority="high">`;
const hamlet = hamletImage('./assets/hamlet.webp');

export function entryView(save, canReturn, imagePath = './assets/hamlet.webp') {
  const game = save.game;
  const damaged = save.kind === 'damaged';
  const summary = game && `${seasonName(game.households ? game.turn : game.turn - 1)} · ${game.households ? homes(game.households) : '정착 종료'}`;
  const importButton = `<button class="button ${damaged && !canReturn ? 'primary' : 'quiet'}" type="button" id="entry-import" data-feedback-id="entry.import">저장 파일 불러오기</button>`;
  return `<section class="entry" aria-labelledby="view-title" data-feedback-region="진입 화면">
    <div class="landscape entry-landscape">
      ${hamletImage(imagePath)}
      <div class="landscape-caption"><h1 id="view-title" tabindex="-1" data-feedback-id="entry.heading">정착지</h1></div>
    </div>
    <div class="panel entry-panel">
      ${game ? `<p class="entry-save" data-feedback-id="entry.save.summary">저장된 정착지 · ${summary}</p>` : ''}
      ${damaged ? '<p class="warning entry-warning" data-feedback-id="entry.save.damaged">브라우저 저장을 읽을 수 없습니다. 저장 파일로 복구하거나 기존 저장을 보관한 채 시작할 수 있습니다.</p>' : ''}
      ${save.kind === 'unavailable' ? '<p class="warning entry-warning" data-feedback-id="entry.save.unavailable">브라우저 저장을 사용할 수 없습니다. 진행 내용은 파일로 내보낼 수 있습니다.</p>' : ''}
      <div class="entry-actions">
        ${canReturn ? '<button class="button primary" type="button" id="entry-return" data-feedback-id="entry.return">현재 플레이로 돌아가기</button>' : ''}
        ${game ? `<button class="button ${canReturn ? 'quiet' : 'primary'}" type="button" id="entry-continue" data-feedback-id="entry.continue">이어하기</button>` : ''}
        ${damaged ? importButton : ''}
        ${damaged ? '<button class="button quiet" type="button" id="entry-protected" data-feedback-id="entry.protected">저장 없이 시작</button>' : ''}
        <button class="button ${game || canReturn || damaged ? 'quiet' : 'primary'}" type="button" id="entry-new" data-feedback-id="entry.new">새 게임</button>
        ${damaged ? '' : importButton}
      </div>
      <p id="entry-message" class="entry-message" role="status" data-feedback-id="entry.message"></p>
    </div>
  </section>`;
}

function guidance(state) {
  if (!state.households) return '식량난 끝에 주민이 모두 떠났습니다.';
  if (state.villageReached) return '마을에 도달했습니다. 이어서 계절을 보내며 마을을 유지할 수 있습니다.';
  if (state.hunger) return '지난 계절 식량이 부족해 이번에는 수확량이 줄어듭니다.';
  if (state.turn === 0) return '세 가구의 첫 겨울을 준비하세요. 농지를 일구고 수확을 비축합니다.';
  if (state.turn === 1) return '저장 시설을 확충할 수 있습니다.';
  if (state.turn === 4) return '첫해를 넘겼습니다. 집과 식량을 마련해 새 가구를 맞이하세요.';
  return '계절마다 작업 한 가지를 계획할 수 있습니다. 다음 계절까지 먹을 식량을 살펴보세요.';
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
    ${hamlet}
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

function metric(id, label, value, { total = false, delta = 0 } = {}) {
  const difference = delta ? `<small class="metric-delta" data-feedback-id="${id}.delta">(${delta > 0 ? '+' : '−'}${food(Math.abs(delta))})</small>` : '';
  return `<div${total ? ' class="total"' : ''}>
    <dt data-feedback-id="${id}.label">${label}</dt>
    <dd><span data-feedback-id="${id}.value">${value}</span> ${difference}</dd>
  </div>`;
}

function expectedFood(id, balance, comparison = balance) {
  return `<dl class="forecast-rows">
    ${metric(`${id}.harvest`, '예상 수확', food(balance.harvest), { delta: balance.harvest - comparison.harvest })}
    ${metric(`${id}.consumed`, '예상 소비', food(balance.consumed), { delta: balance.consumed - comparison.consumed })}
    ${balance.shortage ? metric(`${id}.needed`, '필요 식량', food(balance.needed)) : ''}
    ${metric(`${id}.stock`, '계절 말 예상 비축량', food(balance.food), { total: true, delta: balance.food - comparison.food })}
  </dl>`;
}

function forecastNotes(result, id) {
  const { current } = result;
  const notes = [];
  if (current.shortage) notes.push(`식량 ${food(current.shortage)} 부족 예상.`);
  if (result.departures) notes.push(`식량 부족으로 ${homes(result.departures)}가 떠날 전망입니다.`);
  if (current.overflow) notes.push(`저장 한도를 넘는 식량 ${food(current.overflow)} 손실 예상.`);
  return notes.length ? `<p class="${current.shortage ? 'warning' : 'note'}" data-feedback-id="${id}">${notes.join(' ')}</p>` : '';
}

function forecastPanel(state, result) {
  const { current, next } = result;
  return `<section class="detail-section forecast" aria-labelledby="forecast-title" data-feedback-region="식량 전망">
    <header class="section-heading"><h2 id="forecast-title" data-feedback-id="forecast.title">식량 전망</h2><span data-feedback-id="forecast.season">${seasonName(state.turn)}</span></header>
    <p class="section-context" data-feedback-id="forecast.plan">현재 계획 · ${workInfo[state.work][0]}</p>
    ${expectedFood('forecast', current)}
    ${forecastNotes(result, 'forecast.notes')}
    <div class="next-forecast">
      <div><strong data-feedback-id="forecast.next.heading">다음 계절 · ${seasonName(state.turn + 1)}</strong>
      <small data-feedback-id="forecast.next.detail">${next ? `예상 수확 ${food(next.harvest)} · 필요 ${food(next.needed)}` : '주민이 모두 떠날 전망입니다.'}</small></div>
      ${next ? `<strong data-feedback-id="forecast.next.result" class="${next.shortage ? 'short' : ''}">${next.shortage ? `${food(next.shortage)} 부족` : `예상 비축 ${food(next.food)}`}</strong>` : ''}
    </div>
  </section>`;
}

function workConstraint(state, id, result) {
  if (id === 'farm' && result.current.worked < result.fields) {
    return '일손이 부족해 늘어난 농지는 이번 계절에 경작하지 못합니다.';
  }
  if (id === 'store' && !forecast(planWork(state, 'wait')).current.overflow) {
    return '이번 계절에는 한도를 늘려도 비축량이 증가하지 않습니다.';
  }
  if (id === 'home') {
    return '새 가구의 합류는 맞이하기 계획에 따릅니다.';
  }
  return '';
}

function workChoice(state, id, resultForCurrentPlan) {
  if (!availableWork(state).includes(id)) return '';
  const [title, effect, icon] = workInfo[id];
  const planned = planWork(state, id);
  const current = resultForCurrentPlan ?? forecast(state);
  const selected = state.work === id;
  const result = selected ? current : forecast(planned);
  const showProjection = !(id === 'store' && selected);
  const showsChange = ['harvest', 'consumed', 'food'].some((key) => result.current[key] !== current.current[key]);
  const constraint = workConstraint(state, id, result);
  const replacesWork = !selected && state.work !== 'wait';
  const label = `work.${id}`;
  return `<section class="work-option" aria-labelledby="work-${id}-title">
    <header class="option-heading"><span class="work-icon" aria-hidden="true">${icon}</span><h2 id="work-${id}-title" data-feedback-id="${label}.title">${title}</h2></header>
    <dl class="option-facts">
      ${metric(`${label}.cost`, '비용', id === 'wait' ? '없음' : '계절 작업 1회 · 필요 재료 없음')}
      <div><dt data-feedback-id="${label}.effect.label">효과</dt><dd data-feedback-id="${label}.detail">${effect}</dd></div>
      ${id === 'farm' ? metric(`${label}.worked`, '예상 경작', plots(result.current.worked)) : ''}
    </dl>
    ${id === 'farm' && state.hunger ? `<p class="option-context" data-feedback-id="${label}.hunger">지난 계절 식량 부족으로 이번 수확량이 줄어듭니다.</p>` : ''}
    ${constraint ? `<p class="option-context" data-feedback-id="${label}.constraint">${constraint}</p>` : ''}
    ${showProjection ? `
      <p class="section-context comparison-label" data-feedback-id="${label}.comparison">${selected ? '현재 계획의 전망' : '선택 시 전망'}${showsChange ? ' · 괄호는 현재 계획 대비 변화량' : ''}</p>
      ${expectedFood(`${label}.forecast`, result.current, current.current)}
      ${forecastNotes(result, `${label}.forecast.notes`)}` : ''}
    ${replacesWork ? `<p class="option-context" data-feedback-id="${label}.replace">현재 작업 ‘${workInfo[state.work][0]}’을 대체합니다.</p>` : ''}
    ${state.welcome && !planned.welcome ? `<p class="warning" data-feedback-id="${label}.welcome">이 작업을 선택하면 새 가구 맞이하기가 취소됩니다.</p>` : ''}
    <button class="button quiet option-select" type="button" id="work-${id}" data-work="${id}" aria-pressed="${selected}" data-feedback-id="${label}.select">${selected ? '계획에 반영됨' : `${title} 선택`}</button>
  </section>`;
}

function welcomeReason(result) {
  if (result.current.shortage) return '이번 계절에 필요한 식량이 부족할 전망입니다.';
  if (result.homes <= result.households) return '계절 말에 빈집이 있을 때 새 가구를 맞이할 수 있습니다.';
  if (result.current.food < RULES.foodPerHousehold) return `계절 말 비축 식량이 ${food(RULES.foodPerHousehold)} 이상 필요합니다.`;
  return '새 가구를 맞이하면 다음 계절에 식량이 부족할 전망입니다.';
}

function welcomeChoice(state, result) {
  if (state.turn < 4) return '';
  if (!result.canWelcome) {
    return `<section class="detail-section welcome-option">
      <h2 data-feedback-id="welcome.unavailable.title">새 가구 맞이하기</h2>
      <p class="note" data-feedback-id="work.welcome.unavailable">${welcomeReason(result)}</p>
    </section>`;
  }
  const withWelcome = forecast(planWelcome(state, true));
  const withoutWelcome = forecast(planWelcome(state, false));
  return `<section class="detail-section welcome-option" aria-labelledby="welcome-title">
    <h2 id="welcome-title" data-feedback-id="work.welcome.title">새 가구 맞이하기</h2>
    <p class="option-context" data-feedback-id="work.welcome.detail">계절 말에 한 가구가 합류합니다. 계절 말 빈집과 비축 식량 ${food(RULES.foodPerHousehold)} 이상, 다음 계절에 필요한 식량을 확보해야 합니다.</p>
    <p class="option-context" data-feedback-id="welcome.labor">다음 계절부터 최대 경작 +${plots(RULES.plotsPerHousehold)} · 필요 식량 +${food(withWelcome.next.needed - withoutWelcome.next.needed)}</p>
    <p class="section-context comparison-label" data-feedback-id="welcome.comparison">합류 후 다음 계절 · 괄호는 미합류 시와 비교한 변화량</p>
    ${expectedFood('welcome.forecast', withWelcome.next, withoutWelcome.next)}
    <label class="welcome"><input type="checkbox" id="welcome" ${state.welcome ? 'checked' : ''}><span data-feedback-id="welcome.select">새 가구 맞이하기 계획</span></label>
  </section>`;
}

function lastSeason(state, isResult = false) {
  if (!state.last) return '<p class="note" data-feedback-id="record.empty">아직 마친 계절이 없습니다.</p>';
  const { last } = state;
  const notes = [];
  const uncultivated = state.fields - last.worked;
  if (last.shortage) {
    notes.push(`비축 식량과 수확을 합쳐도 식량이 ${food(last.shortage)} 부족했습니다.`);
  }
  if (last.departures) {
    const cause = state.hunger > 1 ? '식량 부족이 이어져' : '심한 식량 부족으로';
    notes.push(`${cause} ${homes(last.departures)}가 정착지를 떠났습니다.`);
  }
  if (last.arrivals) {
    notes.push('거주 공간과 식량을 확보해 새 가구가 들어왔습니다.');
  }
  if (uncultivated) notes.push(`일손이 부족해 농지 ${plots(uncultivated)}를 경작하지 못했습니다.`);
  if (last.becameVillage) notes.push('여섯 가구가 모여 마을에 도달했습니다.');
  const changes = {
    farm: ['농지', plots(state.fields - RULES.fieldWork), plots(state.fields)],
    store: ['저장 한도', food(state.capacity - RULES.storageWork), food(state.capacity)],
    home: ['거주 공간', homes(state.homes - RULES.housingWork), homes(state.homes)],
  };
  const change = changes[last.work];
  const title = `${seasonName(state.turn - 1)} 결산`;
  return `<section class="detail-section last" data-feedback-region="지난 계절 결산">
    <header class="${isResult ? 'detail-header result-heading' : 'section-heading'}">
      ${isResult ? `<h1 id="view-title" tabindex="-1" data-feedback-id="last.heading">${title}</h1>` : `<h2 data-feedback-id="last.heading">${title}</h2>`}
      <span data-feedback-id="last.work">${workInfo[last.work][0]}</span>
    </header>
    <dl class="forecast-rows" data-feedback-id="last.summary">
      ${metric('last.opening', '시작 비축량', food(last.openingFood))}
      ${metric('last.harvest', `수확 · 경작 ${plots(last.worked)}`, `+${food(last.harvest)}`)}
      ${metric('last.consumed', '소비', `−${food(last.consumed)}`)}
      ${last.overflow ? metric('last.overflow', '저장 한도 초과 손실', `−${food(last.overflow)}`) : ''}
      ${metric('last.stock', '남은 식량', food(last.food), { total: true })}
    </dl>
    ${change || last.departures || last.arrivals ? `<dl class="option-facts outcome-changes">
      ${change ? metric('last.work.change', change[0], `${change[1]} → ${change[2]}`) : ''}
      ${last.departures || last.arrivals ? metric('last.households', '가구', `${homes(last.startingHouseholds)} → ${homes(state.households)}`) : ''}
    </dl>` : ''}
    ${notes.length ? `<p class="${last.shortage ? 'warning' : 'note'}" data-feedback-id="last.notes">${notes.join(' ')}</p>` : ''}
  </section>`;
}

function shortageAhead(balance, turn, id) {
  return balance?.shortage
    ? `<p class="warning" data-feedback-id="${id}">${seasonName(turn)}을 작업 없이 보내면 식량 ${food(balance.shortage)}가 부족할 전망입니다.</p>`
    : '';
}

function seasonDetail(state, place, welcomeCancelled) {
  if (place === 'result') {
    const outlook = state.households ? forecast(planWork(state, 'wait')).current : null;
    return `<section class="panel detail season-detail" aria-labelledby="view-title" data-feedback-region="계절 결산">
      ${lastSeason(state, true)}
      ${!state.households ? '<p class="warning" data-feedback-id="season.result.ended">주민이 모두 떠나 정착이 끝났습니다.</p>' : ''}
      ${state.households && state.hunger ? '<p class="option-context next-season" data-feedback-id="season.result.next">식량 부족의 여파로 이번 계절 수확량이 줄어듭니다.</p>' : ''}
      ${shortageAhead(outlook, state.turn, 'season.result.shortage')}
      <div class="season-actions"><button class="button primary" type="button" id="finish-season" data-feedback-id="season.result.village">마을로 돌아가기</button></div>
    </section>`;
  }

  const result = forecast(state);
  return `<section class="panel detail season-detail" aria-labelledby="view-title" data-feedback-region="계절 진행 확인">
    <header class="detail-header"><h1 id="view-title" tabindex="-1" data-feedback-id="season.review.title">계절 진행 확인</h1></header>
    <dl class="option-facts">
      ${metric('season.review.plan', '이번 작업', workInfo[state.work][0])}
      ${state.welcome ? metric('season.review.welcome', '계절 말 합류', homes(result.arrivals)) : ''}
      ${metric('season.review.opening', '현재 비축량', food(state.food))}
    </dl>
    ${expectedFood('season.review', result.current)}
    ${forecastNotes(result, 'season.review.notes')}
    ${shortageAhead(result.next, state.turn + 1, 'season.review.shortage')}
    ${welcomeCancelled ? `<p class="warning" data-feedback-id="plan.welcome.cancelled">${welcomeCancellation}</p>` : ''}
    ${state.work !== 'wait' ? `<details class="wait-option">
      <summary data-feedback-id="season.review.wait">작업 취소 전망</summary>
      ${workChoice(state, 'wait', result)}
    </details>` : ''}
    <div class="season-actions">
      <button class="button quiet" type="button" id="cancel-season" data-feedback-id="season.review.cancel">돌아가기</button>
      <button class="button primary" type="button" id="confirm-season" data-feedback-id="season.review.confirm">계절 진행 확정</button>
    </div>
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
    case 'store': {
      const result = state.households ? forecast(state) : null;
      return `<dl class="place-metrics" data-feedback-region="창고">
        <div><dt data-feedback-id="place.store.stock.label">현재 비축량</dt><dd data-feedback-id="place.store.stock.value">${food(state.food)}</dd></div>
        <div data-feedback-id="stat.food.note"><dt>저장 한도</dt> <dd>${food(state.capacity)}</dd></div>
      </dl>
      ${workChoice(state, 'store', result)}
      ${result ? forecastPanel(state, result) : ''}`;
    }
    case 'home': {
      const result = state.households ? forecast(state) : null;
      return `<dl class="place-metrics" data-feedback-region="주거지">
        <div><dt data-feedback-id="place.home.population.label">현재 가구</dt><dd data-feedback-id="place.home.population.value">${homes(state.households)}</dd></div>
        <div><dt data-feedback-id="stat.homes.label">거주 공간</dt><dd data-feedback-id="stat.homes.value">${homes(state.homes)}</dd></div>
        <div data-feedback-id="stat.homes.note"><dt>빈집</dt> <dd>${homes(state.homes - state.households)}</dd></div>
      </dl>
      ${workChoice(state, 'home', result)}
      ${result ? welcomeChoice(state, result) : ''}`;
    }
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

function planBar(state, welcomeCancelled) {
  if (!state.households) {
    return `<section class="panel game-over" data-feedback-region="정착 종료"><h2 data-feedback-id="end.heading">정착을 다시 시작할 수 있습니다</h2><button class="button primary" id="restart" type="button" data-feedback-id="end.restart">다시 시작</button></section>`;
  }
  return `<section class="plan-bar" aria-labelledby="plan-title" data-feedback-region="계절 작업">
    <div class="plan-info">
      <h2 id="plan-title" data-feedback-id="work.title">작업 계획</h2>
      <div class="plan-current"><strong data-feedback-id="plan.work">${workInfo[state.work][0]}</strong>${state.welcome ? ' <span data-feedback-id="plan.welcome">· 새 가구 맞이하기</span>' : ''}</div>
      ${welcomeCancelled ? `<p class="plan-notice" data-feedback-id="plan.welcome.cancelled">${welcomeCancellation}</p>` : ''}
    </div>
    <div class="plan-actions">
      <button class="button primary advance" type="button" id="advance" data-feedback-id="work.advance">계절 진행 <span aria-hidden="true">→</span></button>
    </div>
  </section>`;
}

export function villageView(state, place, welcomeCancelled) {
  const seasonScreen = place === 'review' || place === 'result';
  const panel = seasonScreen ? seasonDetail(state, place, welcomeCancelled) : place ? detail(state, place) : '';
  return `${statusBar(state)}
    <div class="village-scene${place ? ' with-detail' : ''}">
      ${landscape(state, place)}
      ${panel}
    </div>
    ${place ? '' : villageMenu(state)}
    ${seasonScreen ? '' : planBar(state, welcomeCancelled)}`;
}
