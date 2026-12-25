import { ORDER } from './config.js';
import { advanceTurn, createGame } from './kingdom.js';
import { loadLocal, MAX_SAVE_SIZE, readSave, saveLocal } from './storage.js';
import { drawCharts, laws, market, number, overview, people, reports, seasonName, treasury } from './views.js';

const views = { overview, market, people, laws, treasury, reports };
const view = document.querySelector('#view');
const main = document.querySelector('#main');
const topDate = document.querySelector('#top-date');
const storage = document.querySelector('#storage-dialog');
const confirmation = document.querySelector('#confirm-dialog');
const feedback = document.querySelector('#storage-feedback');
const fileInput = document.querySelector('#import-file');
const notice = document.querySelector('#notice');

const initialUI = () => ({ peoplePage: 1, classFilter: 'all', jobFilter: 'all', houseId: null, reportTurn: null });
let state;
let ui = initialUI();
let noticeTimeout;
let activeView = 'overview';

function notify(message) {
  if (storage.open) {
    feedback.textContent = message;
    return;
  }
  clearTimeout(noticeTimeout);
  notice.textContent = message;
  notice.classList.add('shown');
  noticeTimeout = setTimeout(() => notice.classList.remove('shown'), 4200);
}

try {
  state = loadLocal() ?? createGame();
} catch (error) {
  state = createGame();
  notify(`브라우저 저장을 읽지 못했습니다. ${error.message}`);
}

function render() {
  const hash = location.hash.slice(1);
  if (hash !== 'main') activeView = Object.hasOwn(views, hash) ? hash : 'overview';
  topDate.innerHTML = `<span class="date-mark" aria-hidden="true">◷</span><strong>${seasonName(state.turn)}</strong><span class="date-divider"></span><span>턴 ${number(state.turn + 1)}</span>`;
  for (const item of document.querySelectorAll('.navigation [data-view]')) {
    if (item.dataset.view === activeView) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  view.innerHTML = views[activeView](state, ui);
  drawCharts(view);
}

function go(target) {
  if (!Object.hasOwn(views, target)) return;
  if (location.hash !== `#${target}`) history.pushState(null, '', `#${target}`);
  render();
  main.focus({ preventScroll: true });
  window.scrollTo({ top: 0 });
}

function persist(message) {
  try {
    saveLocal(state);
    if (message) notify(message);
  } catch {
    notify('브라우저 저장을 사용할 수 없습니다. 저장 파일을 내보내 보관하세요.');
  }
}

function replaceState(replacement, message) {
  state = replacement;
  ui = initialUI();
  storage.close();
  go('overview');
  persist(message);
}

function confirmAction(message) {
  document.querySelector('#confirm-copy').textContent = message;
  confirmation.returnValue = 'cancel';
  return new Promise((resolve) => {
    confirmation.addEventListener('close', () => resolve(confirmation.returnValue === 'confirm'), { once: true });
    confirmation.showModal();
  });
}

function exportGame() {
  const data = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = `little-kingdom-turn-${state.turn}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notify('저장 파일을 내보냈습니다.');
}

const actions = {
  advance() {
    const report = advanceTurn(state);
    ui.reportTurn = null;
    render();
    persist(`${seasonName(report.turn - 1)} 결산을 마쳤습니다.`);
  },
  storage() {
    feedback.textContent = '';
    storage.showModal();
  },
  'close-storage'() { storage.close(); },
  save() { persist('이 브라우저에 저장했습니다.'); },
  load() {
    try {
      const saved = loadLocal();
      if (saved) replaceState(saved, '브라우저의 저장을 불러왔습니다.');
      else notify('이 브라우저에 보관된 저장이 없습니다.');
    } catch (error) {
      notify(error.message);
    }
  },
  export: exportGame,
  import() { fileInput.click(); },
  async reset() {
    if (await confirmAction('새 왕국을 시작하면 브라우저에 저장된 현재 왕국이 교체됩니다. 내보낸 저장 파일은 다시 불러올 수 있습니다.')) {
      replaceState(createGame(), '새 왕국을 시작했습니다.');
    }
  },
};

document.addEventListener('click', (event) => {
  const control = event.target.closest('button, a.brand');
  if (!control || control.disabled) return;
  if (control.classList.contains('brand')) {
    event.preventDefault();
    go('overview');
    return;
  }
  const { view: target, action, house, page } = control.dataset;
  if (target) go(target);
  if (Object.hasOwn(actions, action)) actions[action]();
  if (house) {
    ui.houseId = Number(house);
    render();
    const detail = document.querySelector('#house-detail');
    detail.focus({ preventScroll: true });
    if (window.matchMedia('(max-width: 720px)').matches) {
      detail.scrollIntoView({ block: 'start' });
    }
  }
  if (page) {
    ui.peoplePage = Number(page);
    render();
    const nextFocus = view.querySelector(`[data-direction="${control.dataset.direction}"]:not(:disabled)`)
      ?? view.querySelector('[data-page]:not(:disabled)');
    nextFocus?.focus({ preventScroll: true });
  }
});

view.addEventListener('change', (event) => {
  const { id, value } = event.target;
  if (id === 'class-filter' || id === 'job-filter') {
    if (id === 'class-filter') ui.classFilter = value;
    else ui.jobFilter = value;
    ui.peoplePage = 1;
    ui.houseId = null;
  } else if (id === 'report-select') {
    ui.reportTurn = Number(value);
  } else {
    return;
  }
  render();
  document.getElementById(id)?.focus({ preventScroll: true });
});

view.addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.target;
  const data = new FormData(form);
  if (form.id === 'laws-form') {
    state.laws.taxes = Object.fromEntries(ORDER.map((type) => [type, Number(data.get(`tax-${type}`))]));
    state.laws.land = data.get('land');
    state.laws.labor = data.get('labor');
    state.laws.relief = data.get('relief');
    render();
    view.querySelector('button[type="submit"]').focus({ preventScroll: true });
    persist('다음 턴에 시행할 법률을 저장했습니다.');
  }
  if (form.id === 'budget-form') {
    state.laws.budget = Number(data.get('budget'));
    persist('다음 계절의 구휼 예산을 저장했습니다.');
  }
});

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  fileInput.value = '';
  if (!file) return;
  try {
    if (file.size > MAX_SAVE_SIZE) throw new Error('저장 파일 크기를 확인해 주세요.');
    const imported = readSave(await file.text());
    if (await confirmAction(`${seasonName(imported.turn)} 저장을 불러오면 현재 왕국이 교체됩니다.`)) {
      replaceState(imported, '저장 파일을 불러왔습니다.');
    }
  } catch (error) {
    notify(error.message);
  }
});

window.addEventListener('hashchange', render);
render();
