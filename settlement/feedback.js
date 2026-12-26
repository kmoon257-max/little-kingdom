export const FEEDBACK_KEY = 'little-kingdom:settlement:writing-feedback:v1';
const MAX_NOTE = 4000;
const MAX_TEXT = 8000;
const MAX_ENTRIES = 500;

export function createRecord({ textId, region, original, context, note, id, createdAt }) {
  if (![textId, region, original, note, id, createdAt].every(value => typeof value === 'string')
      || !textId.trim() || !original.trim() || !note.trim() || !id || !createdAt
      || note.length > MAX_NOTE || original.length > MAX_TEXT
      || !context || typeof context !== 'object' || Array.isArray(context)) throw new Error('피드백 내용을 확인해 주세요.');
  return { id, textId, region, original, context: { ...context }, note: note.trim(), createdAt };
}

export function readFeedback(raw) {
  if (raw === null) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.length > MAX_ENTRIES) throw new Error('피드백 저장 형식이 올바르지 않습니다.');
  const records = parsed.map(createRecord);
  if (new Set(records.map(record => record.id)).size !== records.length) throw new Error('피드백 식별자가 중복되었습니다.');
  return records;
}

export function formatFeedback(records) {
  return ['헌법마을 문체 피드백', ...records.map((record, index) => {
    const c = record.context;
    return [
      `${index + 1}. ${record.region} · ${record.textId}`,
      `게임 버전: ${c.version ?? '-'}`,
      `게임 시점: ${c.season ?? '-'} (턴 ${c.turn ?? '-'})`,
      `상황: 가구 ${c.households ?? '-'} / 비축 식량 ${c.food ?? '-'} / 농지 ${c.fields ?? '-'} / 거주 공간 ${c.homes ?? '-'} / 계획 작업 ${c.work ?? '-'} / 새 가구 맞이 ${c.welcome ? '예' : '아니요'} / 식량난 ${c.hunger ?? '-'} / 마을 도달 ${c.villageReached ? '예' : '아니요'}`,
      `기록 시간: ${record.createdAt}`,
      `원문: ${record.original}`,
      `피드백: ${record.note}`,
    ].join('\n');
  })].join('\n\n');
}

export function setupFeedback({ context }) {
  const get = (id) => document.getElementById(id);
  const dialog = get('feedback-dialog');
  const listView = get('feedback-list-view');
  const editor = get('feedback-editor');
  const noteInput = get('feedback-note');
  const list = get('feedback-list');
  const message = get('feedback-message');
  const bar = get('feedback-pick-bar');
  const open = get('open-feedback');
  const copy = get('feedback-copy');
  const exportButton = get('feedback-export');
  let entries = [];
  let readFailed = false;
  let baseline = null;
  let conflict = false;
  let writeFailed = false;
  let picking = false;
  let draft = null;
  let editingId = null;
  const oldTabs = new Map();
  try {
    baseline = localStorage.getItem(FEEDBACK_KEY);
    entries = readFeedback(baseline);
  } catch {
    readFailed = true;
  }

  const storageWarning = () => readFailed
    ? '기존 피드백 저장을 읽지 못했습니다. 덮어쓰지 않고 이번 메모를 화면에만 보관합니다. 복사하거나 파일로 내보내세요.'
    : conflict ? '다른 탭에서 피드백 저장이 변경되었습니다. 덮어쓰지 않았습니다. 여기의 메모를 복사하거나 내보내세요.'
    : writeFailed ? '브라우저에 저장하지 못했습니다. 화면에 남은 메모를 복사하거나 내보내세요.' : '';
  const status = (text = '') => { message.textContent = [text, storageWarning()].filter(Boolean).join(' '); };
  function persist() {
    if (readFailed || conflict) return false;
    try {
      if (localStorage.getItem(FEEDBACK_KEY) !== baseline) { conflict = true; return false; }
      const raw = JSON.stringify(entries);
      localStorage.setItem(FEEDBACK_KEY, raw);
      baseline = raw;
      writeFailed = false;
      return true;
    } catch {
      writeFailed = true;
      return false;
    }
  }

  function showList() {
    draft = null;
    editingId = null;
    editor.hidden = true;
    listView.hidden = false;
    list.replaceChildren();
    const count = get('feedback-count');
    count.hidden = entries.length === 0;
    count.textContent = `(${entries.length})`;
    get('feedback-empty').hidden = entries.length > 0;
    copy.disabled = exportButton.disabled = entries.length === 0;
    get('feedback-pick').disabled = entries.length >= MAX_ENTRIES;
    for (const record of entries) {
      const item = document.createElement('li');
      const title = document.createElement('small');
      title.textContent = `${record.region} · ${record.context.season ?? '-'} · ${record.textId}`;
      const original = document.createElement('p');
      original.textContent = `원문: ${record.original}`;
      const feedback = document.createElement('p');
      feedback.textContent = `피드백: ${record.note}`;
      const actions = document.createElement('div');
      actions.className = 'feedback-actions';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'button quiet';
      edit.textContent = '수정';
      edit.addEventListener('click', () => showEditor(record, record.id));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'button quiet';
      remove.textContent = '삭제';
      remove.addEventListener('click', () => {
        if (!window.confirm('이 피드백을 삭제할까요?')) return;
        entries = entries.filter(item => item.id !== record.id);
        persist();
        showList();
        status('피드백을 삭제했습니다.');
      });
      actions.append(edit, remove);
      item.append(title, original, feedback, actions);
      list.append(item);
    }
  }

  function showEditor(record, id = null) {
    draft = record;
    editingId = id;
    listView.hidden = true;
    editor.hidden = false;
    get('feedback-context').textContent = `${record.region} · ${record.context.season} · ${record.textId}`;
    get('feedback-original').textContent = record.original;
    noteInput.value = record.note ?? '';
    status();
    if (!dialog.open) dialog.showModal();
    noteInput.focus();
  }

  function stopPicking() {
    picking = false;
    document.body.classList.remove('feedback-picking');
    bar.hidden = true;
    for (const [element, previous] of oldTabs) {
      if (previous === null) element.removeAttribute('tabindex');
      else element.setAttribute('tabindex', previous);
    }
    oldTabs.clear();
  }

  function visibleTarget(element) {
    return element && element.getClientRects().length > 0 && element.textContent.trim()
      && !(element.id === 'live' && !element.classList.contains('visible'));
  }

  function startPicking() {
    if (dialog.open) dialog.close();
    picking = true;
    bar.hidden = false;
    document.body.classList.add('feedback-picking');
    for (const element of document.querySelectorAll('[data-feedback-id]')) {
      if (!visibleTarget(element)) continue;
      oldTabs.set(element, element.getAttribute('tabindex'));
      if (!element.matches('button, a[href], input')) element.setAttribute('tabindex', '0');
    }
    get('feedback-cancel-pick').focus();
  }

  function choose(element) {
    const region = element.closest('[data-feedback-region]')?.dataset.feedbackRegion ?? '정착지';
    const clone = element.cloneNode(true);
    clone.querySelectorAll('[aria-hidden="true"]').forEach(child => child.remove());
    const original = clone.textContent.replace(/\s+/g, ' ').trim();
    const record = { textId: element.dataset.feedbackId, region, original, context: context(region) };
    stopPicking();
    showEditor(record);
  }

  document.addEventListener('click', event => {
    if (!picking || !(event.target instanceof Element)) return;
    if (event.target.closest('#feedback-pick-bar, #open-feedback')) return;
    const element = event.target.closest('[data-feedback-id]');
    // Capture before the game's delegated handlers, including label/radio activation.
    event.preventDefault();
    event.stopImmediatePropagation();
    if (visibleTarget(element)) choose(element);
  }, true);

  document.addEventListener('keydown', event => {
    if (!picking) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      stopPicking();
      open.focus();
    } else if (event.key === 'Enter' || event.key === ' ') {
      if (event.target.closest('#feedback-pick-bar, #open-feedback')) return;
      const element = event.target.closest('[data-feedback-id]');
      event.preventDefault();
      event.stopImmediatePropagation();
      if (visibleTarget(element)) choose(element);
    }
  }, true);

  open.addEventListener('click', () => {
    stopPicking();
    showList();
    status();
    if (!dialog.open) dialog.showModal();
  });
  get('feedback-pick').addEventListener('click', startPicking);
  get('feedback-cancel-pick').addEventListener('click', () => { stopPicking(); open.focus(); });
  get('feedback-back').addEventListener('click', () => { showList(); status(); });
  editor.addEventListener('submit', event => {
    event.preventDefault();
    if (!draft || !noteInput.value.trim()) { status('수정 문장 또는 의견을 적어 주세요.'); return; }
    if (!editingId && entries.length >= MAX_ENTRIES) { status('피드백 500건까지 보관할 수 있습니다. 내보낸 뒤 일부를 삭제해 주세요.'); return; }
    try {
      const record = createRecord({
        ...draft, note: noteInput.value, id: editingId ?? (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`),
        createdAt: draft.createdAt ?? new Date().toISOString(),
      });
      entries = editingId ? entries.map(item => item.id === editingId ? record : item) : [...entries, record];
      const saved = persist();
      showList();
      status(saved ? '피드백을 저장했습니다.' : '피드백을 기록했습니다.');
    } catch (error) { status(error.message); }
  });

  copy.addEventListener('click', async () => {
    const text = formatFeedback(entries);
    try {
      if (!navigator.clipboard?.writeText) throw new Error();
      await navigator.clipboard.writeText(text);
      status('전체 피드백을 복사했습니다.');
    } catch {
      // A manual-select fallback remains usable in embedded browsers.
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.readOnly = true;
      textarea.setAttribute('aria-label', '복사할 전체 피드백');
      textarea.rows = 5;
      message.replaceChildren(document.createTextNode('자동 복사가 제한되었습니다. 아래 내용을 선택해 복사하세요. ' + storageWarning()), textarea);
      textarea.focus();
      textarea.select();
    }
  });
  exportButton.addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([formatFeedback(entries)], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'little-kingdom-writing-feedback.txt';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status('피드백 파일을 내보냈습니다.');
  });
  showList();
}
