import { advance, availableWork, forecast, newGame, planWelcome, planWork, RULES, seasonName } from './game.js';
import { decodeSave, MAX_SAVE_SIZE, SAVE_KEY } from './storage.js';
import { setupFeedback } from './feedback.js';

const main = document.querySelector('#main');
const saveDialog = document.querySelector('#save-dialog');
const confirmDialog = document.querySelector('#confirm-dialog');
const live = document.querySelector('#live');
const input = document.querySelector('#import-file');
const num = new Intl.NumberFormat('ko-KR');
const number = (value) => num.format(value);
const food = (value) => `${number(value)}개`;
const homes = (value) => `${number(value)}가구`;
const workInfo = {
  farm: ['농지 확대', `농지 +${RULES.fieldWork}필지 · 이번 계절부터 경작`, '❧'],
  store: ['저장 시설 확충', `식량 저장 한도 +${RULES.storageWork}개`, '▤'],
  home: ['거주 공간 확대', `거주 공간 +${RULES.housingWork}가구`, '⌂'],
  wait: ['정착지 유지', '지금 상태로 계절을 보냅니다.', '◷'],
};

let state = newGame();
let storagePaused = false;

function announce(message, visible = false) {
  document.querySelector('#save-message').textContent = saveDialog.open ? message : '';
  live.textContent = saveDialog.open ? '' : message;
  live.classList.toggle('visible', visible && !saveDialog.open);
}

try {
  const saved = localStorage.getItem(SAVE_KEY);
  if (saved !== null) state = decodeSave(saved);
} catch (error) {
  storagePaused = true;
  announce(`브라우저 저장을 읽지 못했습니다. ${error.message} 자동 저장을 일시 중지했습니다.`, true);
}

function save(force = false) {
  if (storagePaused && !force) {
    announce('자동 저장이 중지되었습니다. 저장 메뉴에서 파일을 내보내거나 지금 저장을 선택할 수 있습니다.', true);
    return false;
  }
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    storagePaused = false;
    return true;
  } catch {
    announce('브라우저에 저장할 수 없습니다. 저장 메뉴에서 파일을 내보낼 수 있습니다.', true);
    return false;
  }
}

function stat(id, label, value, note, icon) {
  return `<article class="stat" data-feedback-region="${label}"><span class="stat-icon" aria-hidden="true">${icon}</span><h2 data-feedback-id="stat.${id}.label">${label}</h2><strong data-feedback-id="stat.${id}.value">${value}</strong><small data-feedback-id="stat.${id}.note">${note}</small></article>`;
}

function guidance() {
  if (!state.households) return '식량난 끝에 주민이 모두 떠났습니다.';
  if (state.villageReached) return '마을에 도달했습니다. 이어서 계절을 보내며 마을을 유지할 수 있습니다.';
  if (state.hunger) return '지난 계절 식량이 부족해 이번에는 수확량이 줄어듭니다.';
  if (state.turn === 0) return '세 가구의 첫 겨울을 준비하세요. 농지를 일구고 수확을 비축합니다.';
  if (state.turn === 1) return '가을 수확을 앞두고 저장 시설을 확충할 수 있습니다.';
  if (state.turn === 4) return '첫해를 넘겼습니다. 집과 식량을 마련해 새 가구를 맞이하세요.';
  return '계절마다 한 가지 작업을 선택하고, 다음 계절까지 먹을 식량을 살펴보세요.';
}

function overview() {
  const heading = state.households ? (state.villageReached ? '작은 마을' : '작은 정착지') : '정착지가 비었습니다';
  return `<section class="hero" data-feedback-region="정착지 전경">
    <div class="hero-content"><div class="season" data-feedback-id="hero.season">${state.households ? seasonName(state.turn) : seasonName(state.turn - 1)}</div>
    <h1 data-feedback-id="hero.heading">${heading}</h1><p data-feedback-id="hero.guidance">${guidance()}</p></div>
  </section>
  <section class="stats" aria-label="정착지 현황">
    ${stat('population', '인구', `${number(state.households * RULES.peoplePerHousehold)}<span>명</span>`, homes(state.households), '♙')}
    ${stat('food', '비축 식량', `${number(state.food)}<span>개</span>`, `저장 한도 ${food(state.capacity)}`, '▤')}
    ${stat('fields', '농지', `${number(state.fields)}<span>필지</span>`, `최대 경작 ${number(state.households * RULES.plotsPerHousehold)}필지`, '❧')}
    ${stat('homes', '거주 공간', `${number(state.homes)}<span>가구</span>`, `빈자리 ${homes(state.homes - state.households)}`, '⌂')}
  </section>`;
}

function forecastPanel(result) {
  const { current, next } = result;
  const notes = [];
  if (current.shortage) notes.push(`식량이 ${food(current.shortage)} 부족할 전망입니다.`);
  if (result.departures) notes.push(`${homes(result.departures)}가 떠날 전망입니다.`);
  if (current.overflow) notes.push(`저장 한도를 넘는 식량 ${food(current.overflow)}는 남길 수 없습니다.`);
  return `<section class="panel forecast" aria-labelledby="forecast-title" data-feedback-region="식량 전망">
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

function workPanel(result) {
  return `<section class="panel work" aria-labelledby="work-title" data-feedback-region="계절 작업">
    <header class="section-heading"><h2 id="work-title" data-feedback-id="work.title">이번 계절의 작업</h2><span data-feedback-id="work.instruction">한 가지 선택</span></header>
    <fieldset class="choices">
      <legend class="sr-only">이번 계절의 작업 한 가지 선택</legend>
      ${availableWork(state).map((id) => {
        const [title, detail, icon] = workInfo[id];
        return `<label class="choice"><span class="work-icon" aria-hidden="true">${icon}</span>
          <span class="choice-text"><strong data-feedback-id="work.${id}.title">${title}</strong><small data-feedback-id="work.${id}.detail">${detail}</small></span>
          <input type="radio" id="work-${id}" name="work" value="${id}" ${state.work === id ? 'checked' : ''}></label>`;
      }).join('')}
    </fieldset>
    ${result.canWelcome ? `<label class="welcome"><input type="checkbox" id="welcome" ${state.welcome ? 'checked' : ''}><span><strong data-feedback-id="work.welcome.title">새 가구 맞이하기</strong><small data-feedback-id="work.welcome.detail">계절 말에 한 가구가 들어옵니다. 다음 계절까지 먹을 식량과 거주 공간이 있습니다.</small></span></label>`
      : state.turn >= 4 && result.homes > result.households ? '<p class="note" data-feedback-id="work.welcome.unavailable">빈집은 있지만 새 가구를 맞이하려면 다음 계절까지 먹을 식량이 필요합니다.</p>' : ''}
    <button class="button primary advance" type="button" id="advance" data-feedback-id="work.advance">계절 진행 <span aria-hidden="true">→</span></button>
  </section>`;
}

function lastSeason() {
  if (!state.last) return '';
  const last = state.last;
  const lines = [];
  if (last.shortage) lines.push(`식량 ${food(last.shortage)}가 부족했습니다.`);
  if (last.departures) lines.push(`${homes(last.departures)}가 정착지를 떠났습니다.`);
  if (last.arrivals) lines.push(`새 가구가 ${homes(last.arrivals)} 들어왔습니다.`);
  if (last.overflow) lines.push(`저장 한도를 넘긴 식량 ${food(last.overflow)}를 남기지 못했습니다.`);
  if (last.becameVillage) lines.push('여섯 가구가 모여 마을에 도달했습니다.');
  return `<section class="panel last" data-feedback-region="지난 계절 결산">
    <header class="section-heading"><h2 data-feedback-id="last.heading">${seasonName(state.turn - 1)} 결산</h2><span data-feedback-id="last.work">${workInfo[last.work][0]}</span></header>
    <p data-feedback-id="last.summary">수확 ${food(last.harvest)} · 소비 ${food(last.consumed)} · 남은 식량 ${food(last.food)}</p>
    ${lines.length ? `<p class="${last.shortage ? 'short' : ''}" data-feedback-id="last.notes">${lines.join(' ')}</p>` : ''}
  </section>`;
}

function render() {
  let play;
  if (state.households) {
    const result = forecast(state);
    play = `<div class="play-grid">${forecastPanel(result)}${workPanel(result)}</div>
      <p class="goal" data-feedback-id="goal.progress" data-feedback-region="성장 목표">${state.villageReached ? '도달한 단계 · 마을' : `성장 목표 · ${RULES.villageHouseholds}가구의 마을`}</p>`;
  } else {
    play = '<section class="panel game-over" data-feedback-region="정착 종료"><h2 data-feedback-id="end.heading">정착을 다시 시작할 수 있습니다</h2><button class="button primary" id="restart" type="button" data-feedback-id="end.restart">다시 시작</button></section>';
  }
  main.innerHTML = overview() + play + lastSeason();
}

function renderFocus(id) {
  render();
  document.getElementById(id)?.focus({ preventScroll: true });
}

main.addEventListener('change', (event) => {
  const { id, name, value, checked } = event.target;
  if (name === 'work') state = planWork(state, value);
  else if (id === 'welcome') state = planWelcome(state, checked);
  else return;
  renderFocus(id);
  save();
});

main.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (button?.id === 'advance') {
    state = advance(state);
    renderFocus(state.households ? 'advance' : 'restart');
    if (!state.households) document.getElementById('restart').scrollIntoView({ block: 'nearest' });
    if (save()) announce(`${seasonName(state.turn - 1)} 결산. 남은 식량 ${food(state.food)}.${state.last.becameVillage ? ' 마을에 도달했습니다.' : ''}`);
  }
  if (button?.id === 'restart') restart();
});

function confirmChange(text) {
  document.querySelector('#confirm-text').textContent = text;
  confirmDialog.returnValue = 'cancel';
  return new Promise((resolve) => {
    confirmDialog.addEventListener('close', () => resolve(confirmDialog.returnValue === 'yes'), { once: true });
    confirmDialog.showModal();
  });
}

function replace(replacement, message) {
  state = replacement;
  if (saveDialog.open) saveDialog.close();
  render();
  window.scrollTo(0, 0);
  document.querySelector('h1').setAttribute('tabindex', '-1');
  document.querySelector('h1').focus({ preventScroll: true });
  if (save(true)) announce(message);
}

async function restart() {
  if (await confirmChange('처음부터 시작하면 이 브라우저의 정착지 저장을 새 정착지로 교체합니다.')) {
    replace(newGame(), '새 정착지를 시작했습니다.');
  }
}

function exportSave() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `little-kingdom-settlement-${state.turn}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  announce('정착지 저장 파일을 내보냈습니다.');
}

async function loadBrowser() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw === null) return announce('이 브라우저에 저장된 정착지가 없습니다.');
    const replacement = decodeSave(raw);
    if (await confirmChange('이 브라우저에 저장한 정착지에서 이어서 플레이합니다.')) {
      state = replacement;
      storagePaused = false;
      saveDialog.close();
      render();
      window.scrollTo(0, 0);
      announce('브라우저 저장을 불러왔습니다.');
    }
  } catch (error) {
    storagePaused = true;
    announce(error.message);
  }
}

document.querySelector('#open-save').addEventListener('click', () => {
  document.querySelector('#save-message').textContent = storagePaused ? '자동 저장이 일시 중지되어 있습니다.' : '';
  saveDialog.showModal();
});

saveDialog.addEventListener('click', async (event) => {
  const action = event.target.closest('[data-save]')?.dataset.save;
  if (action === 'save') {
    if (storagePaused && !await confirmChange('현재 정착지로 브라우저의 저장을 교체합니다.')) return;
    if (save(true)) announce('이 브라우저에 저장했습니다.');
  } else if (action === 'load') loadBrowser();
  else if (action === 'export') exportSave();
  else if (action === 'import') input.click();
  else if (action === 'restart') restart();
});

input.addEventListener('change', async () => {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  try {
    if (file.size > MAX_SAVE_SIZE) throw new Error('저장 파일 크기를 확인해 주세요.');
    const replacement = decodeSave(await file.text());
    if (await confirmChange('선택한 파일로 현재 정착지와 브라우저 저장을 교체합니다.')) {
      replace(replacement, '정착지 파일을 불러왔습니다.');
    }
  } catch (error) {
    announce(error.message);
  }
});

render();
setupFeedback({
  context: (region) => ({
    version: 'v0.2.1', turn: region === '지난 계절 결산' ? Math.max(0, state.turn - 1) : state.turn,
    season: seasonName(region === '지난 계절 결산' ? Math.max(0, state.turn - 1) : state.turn),
    work: region === '지난 계절 결산' ? state.last?.work : state.work, households: state.households, food: state.food, fields: state.fields,
    homes: state.homes, welcome: state.welcome, hunger: state.hunger, villageReached: state.villageReached,
  }),
});
