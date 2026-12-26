import { advance, newGame, planWelcome, planWork, seasonName } from './game.js';
import { decodeSave, MAX_SAVE_SIZE, SAVE_KEY } from './storage.js';
import { setupFeedback } from './feedback.js';
import { places, villageView, welcomeCancellation } from './views.js';

const main = document.querySelector('#main');
const saveDialog = document.querySelector('#save-dialog');
const confirmDialog = document.querySelector('#confirm-dialog');
const live = document.querySelector('#live');
const input = document.querySelector('#import-file');
const viewPositions = new Map();
const villageUrl = location.pathname + location.search;
let state = newGame();
let storagePaused = false;
let welcomeCancelled = false;

history.scrollRestoration = 'manual';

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

let place = currentPlace();
if (!place && ['#review', '#result'].includes(location.hash)) {
  history.replaceState(null, '', villageUrl);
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

function currentPlace() {
  const key = location.hash.slice(1);
  if (key === 'review' && state.households) return key;
  if (key === 'result' && state.last) return key;
  return Object.hasOwn(places, key) ? key : null;
}

function render() {
  main.innerHTML = villageView(state, place, welcomeCancelled);
}

function renderFocus(id, scroll) {
  render();
  const target = document.getElementById(id) ?? document.getElementById('view-title');
  target.focus({ preventScroll: true });
  window.scrollTo(0, scroll);
}

function syncPlace(focusId = document.activeElement.id) {
  const next = currentPlace();
  if (next === place) return;

  if (place !== 'review' && place !== 'result') {
    viewPositions.set(place, { focusId, scroll: window.scrollY });
  }
  if (!document.getElementById('feedback-pick-bar').hidden) {
    document.getElementById('feedback-cancel-pick').click();
  }
  const previous = place;
  place = next;
  const position = viewPositions.get(place);
  const destination = !place && Object.hasOwn(places, previous)
    ? `place-${previous}` : position?.focusId;
  renderFocus(destination, position?.scroll ?? 0);
}

function returnToPreviousScreen() {
  if (history.state?.returnOnBack) {
    history.back();
  } else {
    history.replaceState(null, '', villageUrl);
    syncPlace();
  }
}

function changeState(replacement) {
  state = replacement;
  welcomeCancelled = false;
  if (saveDialog.open) saveDialog.close();
  if (currentPlace() !== place) {
    history.replaceState(null, '', villageUrl);
    syncPlace();
  } else {
    renderFocus('view-title', 0);
  }
}

window.addEventListener('hashchange', () => syncPlace());
document.querySelector('.skip').addEventListener('click', (event) => {
  event.preventDefault();
  main.focus();
  main.scrollIntoView();
});

main.addEventListener('change', (event) => {
  if (event.target.id !== 'welcome') return;
  state = planWelcome(state, event.target.checked);
  welcomeCancelled = false;
  renderFocus('welcome', window.scrollY);
  save();
});

main.addEventListener('click', (event) => {
  const link = event.target.closest('[data-place]');
  if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    history.pushState({ returnOnBack: true }, '', link.hash);
    syncPlace(link.id);
    return;
  }

  const button = event.target.closest('button');
  if (button?.id === 'return-village' || button?.id === 'cancel-season') {
    if (button.id === 'cancel-season') button.disabled = true;
    returnToPreviousScreen();
  } else if (button?.dataset.work && button.dataset.work !== state.work) {
    const planned = planWork(state, button.dataset.work);
    welcomeCancelled = state.welcome && !planned.welcome;
    state = planned;
    if (place === 'review') renderFocus('view-title', 0);
    else renderFocus(button.id, window.scrollY);
    if (save() && welcomeCancelled) {
      announce(welcomeCancellation);
    }
  } else if (button?.id === 'advance') {
    history.pushState({ returnOnBack: true }, '', '#review');
    syncPlace(button.id);
  } else if (button?.id === 'confirm-season' && place === 'review' && state.households) {
    state = advance(state);
    welcomeCancelled = false;
    history.replaceState(null, '', '#result');
    syncPlace();
    save();
  } else if (button?.id === 'finish-season') {
    viewPositions.delete(null);
    history.pushState(null, '', villageUrl);
    syncPlace();
  } else if (button?.id === 'restart') {
    restart();
  }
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
  changeState(replacement);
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
      storagePaused = false;
      changeState(replacement);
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
    version: 'v0.3-B2', turn: region === '지난 계절 결산' ? Math.max(0, state.turn - 1) : state.turn,
    season: seasonName(region === '지난 계절 결산' ? Math.max(0, state.turn - 1) : state.turn),
    work: region === '지난 계절 결산' ? state.last?.work : state.work, households: state.households, food: state.food, fields: state.fields,
    homes: state.homes, welcome: state.welcome, hunger: state.hunger, villageReached: state.villageReached,
  }),
});
