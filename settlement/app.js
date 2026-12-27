import * as legacyGame from './game.js';
import * as legacyStorage from './storage.js';
import { setupFeedback } from './feedback.js';
import * as legacyViews from './views.js';

const economy = document.documentElement.dataset.edition === 'economy' ? await import('./economy/edition.js') : null;
const { advance, newGame, planWelcome, planWork } = economy?.game ?? legacyGame;
const { decodeSave, MAX_SAVE_SIZE, SAVE_KEY } = economy?.storage ?? legacyStorage;
const { entryView, places, villageView, welcomeCancellation } = economy?.views ?? legacyViews;
const { seasonName } = legacyGame;

const main = document.querySelector('#main');
const openSave = document.querySelector('#open-save');
const saveDialog = document.querySelector('#save-dialog');
const confirmDialog = document.querySelector('#confirm-dialog');
const feedbackDialog = document.querySelector('#feedback-dialog');
const feedbackBar = document.querySelector('#feedback-pick-bar');
const live = document.querySelector('#live');
const storageNotice = document.querySelector('#storage-notice');
const input = document.querySelector('#import-file');
const viewPositions = new Map();
const entryUrl = location.pathname + location.search;
const villageUrl = entryUrl + '#village';
const version = economy ? 'v0.3-C-II' : 'v0.3-B3-R1';
const saveChangedMessage = '다른 탭에서 브라우저 저장이 바뀌었습니다. 저장을 다시 확인해 주세요.';

let entrySave = readBrowserSave();
let runId = history.state?.settlementRun ?? null;
let state = runId ? entrySave.game ?? null : null;
let baseline = state ? entrySave.raw : null;
let storagePaused = false;
let welcomeCancelled = false;
let place = currentPlace();

history.scrollRestoration = 'manual';
if (place === 'entry' && location.hash) history.replaceState(null, '', entryUrl);

function readBrowserSave() {
  let raw;
  try {
    raw = localStorage.getItem(SAVE_KEY);
  } catch {
    return { kind: 'unavailable' };
  }
  if (raw === null) return { kind: 'empty', raw };
  try {
    return { kind: 'valid', raw, game: decodeSave(raw) };
  } catch (error) {
    return { kind: 'damaged', raw, message: error.message };
  }
}

function announce(message, visible = false) {
  const entryMessage = document.querySelector('#entry-message');
  document.querySelector('#save-message').textContent = saveDialog.open ? message : '';
  if (entryMessage) entryMessage.textContent = message;
  live.textContent = saveDialog.open || entryMessage ? '' : message;
  live.classList.toggle('visible', visible && !saveDialog.open && !entryMessage);
}

function writeSave(game, expected) {
  try {
    if (localStorage.getItem(SAVE_KEY) !== expected) return 'conflict';
    const raw = JSON.stringify(game);
    localStorage.setItem(SAVE_KEY, raw);
    baseline = raw;
    return 'saved';
  } catch {
    return 'unavailable';
  }
}

function reportSave(outcome, success) {
  storagePaused = outcome !== 'saved';
  syncSaveNotice();
  if (outcome === 'conflict') {
    if (place === 'entry') refreshEntry();
    announce(saveChangedMessage, true);
  } else if (outcome === 'unavailable') {
    announce('브라우저에 저장할 수 없습니다. 저장 메뉴에서 파일로 내보낼 수 있습니다.', true);
  } else if (success) {
    announce(success);
  }
}

function autoSave() {
  if (storagePaused) {
    announce('자동 저장이 중지되었습니다. 저장 메뉴에서 파일로 내보내거나 지금 저장을 선택할 수 있습니다.', true);
    return false;
  }
  const outcome = writeSave(state, baseline);
  reportSave(outcome);
  return outcome === 'saved';
}

function currentPlace() {
  const key = location.hash.slice(1);
  if (!state || !key || history.state?.settlementRun !== runId) return 'entry';
  if (key === 'review' && state.households) return key;
  if (key === 'result' && state.last) return key;
  return Object.hasOwn(places, key) ? key : null;
}

function syncSaveNotice() {
  storageNotice.hidden = place === 'entry' || !storagePaused;
  if (economy) {
    if (state && storagePaused) window.addEventListener('beforeunload', protectUnsavedPlay);
    else window.removeEventListener('beforeunload', protectUnsavedPlay);
  }
}

function protectUnsavedPlay(event) {
  event.preventDefault();
  event.returnValue = true;
}

function render() {
  const atEntry = place === 'entry';
  openSave.hidden = atEntry;
  syncSaveNotice();
  main.innerHTML = atEntry
    ? entryView(entrySave, Boolean(state && (storagePaused || entrySave.raw !== baseline)))
    : villageView(state, place, welcomeCancelled);
  if (!atEntry) economy?.views.mountEditor(main, state, applyEconomyPlan);
}

function renderFocus(id, scroll = 0) {
  render();
  const target = document.getElementById(id) ?? document.getElementById('view-title');
  target.focus({ preventScroll: true });
  window.scrollTo(0, scroll);
  if (target.id !== 'view-title') {
    const bounds = target.getBoundingClientRect();
    if (bounds.top < 0 || bounds.bottom > window.innerHeight) target.scrollIntoView({ block: 'nearest' });
  }
}

function refreshEntry(snapshot = readBrowserSave()) {
  entrySave = snapshot;
  renderFocus(document.activeElement.id, window.scrollY);
}

function syncPlace(focusId = document.activeElement.id) {
  const next = currentPlace();
  if (next === place) return;
  const previous = place;
  if (previous !== 'review' && previous !== 'result') {
    viewPositions.set(previous, { focusId, scroll: window.scrollY });
  }
  if (!feedbackBar.hidden) document.getElementById('feedback-cancel-pick').click();
  if (confirmDialog.open) confirmDialog.close('cancel');
  if (saveDialog.open) saveDialog.close();
  if (feedbackDialog.open) feedbackDialog.close();
  place = next;
  if (place === 'entry') {
    if (location.hash) history.replaceState(null, '', entryUrl);
    entrySave = readBrowserSave();
    live.textContent = '';
    live.classList.remove('visible');
  }
  const position = viewPositions.get(place);
  const destination = !place && Object.hasOwn(places, previous)
    ? `place-${previous}` : position?.focusId;
  renderFocus(destination, position?.scroll);
}

function showPlace(key, { replace = false, back = false, focusId } = {}) {
  const route = key ? entryUrl + '#' + key : villageUrl;
  const stamp = { settlementRun: runId, returnOnBack: back };
  if (replace) history.replaceState(stamp, '', route);
  else history.pushState(stamp, '', route);
  syncPlace(focusId);
}

function returnToPreviousScreen() {
  if (history.state?.returnOnBack) history.back();
  else showPlace(null, { replace: true });
}

function changeState(game, start = false) {
  state = game;
  welcomeCancelled = false;
  if (saveDialog.open) saveDialog.close();
  if (place === 'entry' || start) {
    runId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
    viewPositions.clear();
    if (place === 'entry') {
      showPlace(null);
    } else {
      history.replaceState({ settlementRun: runId }, '', villageUrl);
      place = null;
      renderFocus('view-title');
    }
  } else if (currentPlace() !== place) {
    showPlace(null, { replace: true });
  } else {
    renderFocus('view-title');
  }
}

async function confirmEntryReplacement(snapshot, title, action) {
  const current = state;
  if (!current || (snapshot.kind === 'valid' && JSON.stringify(current) === JSON.stringify(snapshot.game))) return true;

  const confirmed = await confirmChange(title, '저장되지 않은 진행 내용과 작업 계획이 사라집니다.', action);
  if (place !== 'entry' || state !== current) return false;

  const latest = readBrowserSave();
  if (latest.raw !== snapshot.raw) {
    refreshEntry(latest);
    announce(saveChangedMessage, true);
    return false;
  }
  return confirmed;
}

async function continueGame() {
  const snapshot = readBrowserSave();
  if (snapshot.kind !== 'valid') {
    refreshEntry();
    announce('이어갈 수 있는 브라우저 저장이 없습니다.', true);
    return;
  }
  if (!await confirmEntryReplacement(snapshot, '브라우저 저장을 불러올까요?', '이어하기')) return;
  baseline = snapshot.raw;
  storagePaused = false;
  changeState(snapshot.game);
}

async function startProtected() {
  const snapshot = readBrowserSave();
  if (snapshot.kind !== 'damaged') {
    refreshEntry();
    return;
  }
  if (!await confirmEntryReplacement(snapshot, '저장 없이 다시 시작할까요?', '저장 없이 시작')) return;
  baseline = snapshot.raw;
  storagePaused = true;
  changeState(newGame());
  announce('기존 저장을 보관하고 있습니다. 진행 내용은 파일로 내보낼 수 있습니다.', true);
}

window.addEventListener('popstate', () => syncPlace());
window.addEventListener('hashchange', () => syncPlace());
window.addEventListener('storage', (event) => {
  if ((event.key === SAVE_KEY || event.key === null) && place === 'entry'
      && !confirmDialog.open && !feedbackDialog.open && feedbackBar.hidden) refreshEntry();
});

document.querySelector('.skip').addEventListener('click', (event) => {
  event.preventDefault();
  main.focus({ preventScroll: true });
  main.scrollIntoView();
});

main.addEventListener('change', (event) => {
  if (place === 'entry' || event.target.id !== 'welcome') return;
  state = planWelcome(state, event.target.checked);
  welcomeCancelled = false;
  renderFocus('welcome', window.scrollY);
  autoSave();
});

function applyEconomyPlan(planned) {
  if (planned === state) return;
  const previewOpen = main.querySelector('.economy-preview').open;
  welcomeCancelled = state.welcome && !planned.welcome;
  state = planned;
  renderFocus('draft-budget', window.scrollY);
  main.querySelector('.economy-preview').open = previewOpen;
  if (autoSave() && welcomeCancelled) announce(welcomeCancellation);
}

main.addEventListener('click', (event) => {
  const link = event.target.closest('[data-place]');
  if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    showPlace(link.dataset.place, { back: true, focusId: link.id });
    return;
  }

  const button = event.target.closest('button');
  if (!button) return;
  if (place === 'entry') {
    if (button.id === 'entry-new') startNewGame();
    else if (button.id === 'entry-continue') continueGame();
    else if (button.id === 'entry-import') input.click();
    else if (button.id === 'entry-protected') startProtected();
    else if (button.id === 'entry-return') showPlace(null, { focusId: button.id });
    return;
  }

  if (button.id === 'return-village' || button.id === 'cancel-season') {
    if (button.id === 'cancel-season' && history.state?.returnOnBack) button.disabled = true;
    returnToPreviousScreen();
  } else if (button.dataset.work && button.dataset.work !== state.work) {
    const planned = planWork(state, button.dataset.work);
    welcomeCancelled = state.welcome && !planned.welcome;
    state = planned;
    if (place === 'review') renderFocus('view-title');
    else renderFocus(button.id, window.scrollY);
    if (autoSave() && welcomeCancelled) announce(welcomeCancellation);
  } else if (button.id === 'advance') {
    showPlace('review', { back: true, focusId: button.id });
  } else if (button.id === 'confirm-season' && place === 'review' && state.households) {
    const next = advance(state);
    if (next === state) return;
    state = next;
    welcomeCancelled = false;
    showPlace('result', { replace: true });
    autoSave();
  } else if (button.id === 'finish-season') {
    viewPositions.delete(null);
    showPlace(null);
  } else if (button.id === 'restart') {
    startNewGame();
  }
});

function confirmChange(title, text, action) {
  if (confirmDialog.open) return Promise.resolve(false);
  document.querySelector('#confirm-title').textContent = title;
  document.querySelector('#confirm-text').textContent = text;
  document.querySelector('#confirm-yes').textContent = action;
  confirmDialog.returnValue = 'cancel';
  return new Promise((resolve) => {
    confirmDialog.addEventListener('close', () => resolve(confirmDialog.returnValue === 'yes'), { once: true });
    confirmDialog.showModal();
  });
}

function replace(game, snapshot, success, start = false) {
  const outcome = writeSave(game, snapshot.raw);
  if (outcome !== 'conflict') changeState(game, start);
  reportSave(outcome, success);
}

async function startNewGame() {
  const snapshot = readBrowserSave();
  if (state || ['valid', 'damaged'].includes(snapshot.kind)) {
    const detail = snapshot.kind === 'damaged'
      ? '손상된 브라우저 저장을 새 정착지로 교체합니다.'
      : '현재 정착지와 브라우저 저장을 새 정착지로 교체합니다.';
    if (!await confirmChange('새 게임을 시작할까요?', detail, '새 게임 시작')) return;
  }
  replace(newGame(), snapshot, '새 정착지를 시작했습니다.', true);
}

function exportSave() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `little-kingdom-settlement${economy ? '-v2' : ''}-${state.turn}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  announce('정착지 저장 파일을 내보냈습니다.');
}

async function loadBrowser() {
  const snapshot = readBrowserSave();
  if (snapshot.kind === 'empty') return announce('브라우저에 저장된 정착지가 없습니다.');
  if (snapshot.kind !== 'valid') {
    storagePaused = true;
    syncSaveNotice();
    announce(snapshot.message ?? '브라우저 저장을 읽을 수 없습니다.');
    return;
  }
  if (!await confirmChange('브라우저 저장을 불러올까요?', '현재 정착지를 브라우저에 저장된 정착지로 교체합니다.', '불러오기')) return;
  if (readBrowserSave().raw !== snapshot.raw) {
    reportSave('conflict');
    return;
  }
  baseline = snapshot.raw;
  storagePaused = false;
  changeState(snapshot.game);
  announce('브라우저 저장을 불러왔습니다.');
}

async function saveNow() {
  const snapshot = readBrowserSave();
  if (snapshot.kind === 'unavailable') return reportSave('unavailable');
  if ((storagePaused || snapshot.raw !== baseline)
      && !await confirmChange('브라우저 저장을 교체할까요?', '현재 정착지로 브라우저 저장을 교체합니다.', '저장 교체')) return;
  reportSave(writeSave(state, snapshot.raw), '브라우저에 저장했습니다.');
}

openSave.addEventListener('click', () => {
  document.querySelector('#save-message').textContent = storagePaused ? '자동 저장이 중지되어 있습니다.' : '';
  saveDialog.showModal();
});

saveDialog.addEventListener('click', (event) => {
  const action = event.target.closest('[data-save]')?.dataset.save;
  if (action === 'save') saveNow();
  else if (action === 'load') loadBrowser();
  else if (action === 'export') exportSave();
  else if (action === 'import') input.click();
  else if (action === 'restart') startNewGame();
});

input.addEventListener('change', async () => {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  const from = place;
  const activeRun = runId;
  try {
    if (file.size > MAX_SAVE_SIZE) throw new Error('저장 파일 크기를 확인해 주세요.');
    const game = decodeSave(await file.text());
    if (place !== from || runId !== activeRun) return;
    const snapshot = readBrowserSave();
    if (state || snapshot.kind !== 'empty') {
      if (!await confirmChange('저장 파일을 불러올까요?', '선택한 파일로 현재 정착지와 브라우저 저장을 교체합니다.', '불러오기')) return;
    }
    replace(game, snapshot, '정착지 파일을 불러왔습니다.');
  } catch (error) {
    announce(error.message);
  }
});

render();
setupFeedback({
  context: (region) => {
    const game = place === 'entry' ? entrySave.game : state;
    if (!game) return { version, season: '진입 화면' };
    const last = region === '지난 계절 결산';
    const turn = last ? Math.max(0, game.turn - 1) : game.turn;
    return {
      version, turn, season: seasonName(turn),
      work: economy ? economy.views.workSummary(last ? game.last?.plan ?? {} : game.plan) : last ? game.last?.work : game.work,
      households: game.households, food: game.food, fields: game.fields, homes: game.homes,
      welcome: game.welcome, hunger: game.hunger, villageReached: game.villageReached,
      ...(economy ? { wood: game.wood, availableLabor: game.availableLabor } : {}),
    };
  },
});
