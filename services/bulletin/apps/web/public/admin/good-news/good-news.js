const importPath = '/v1/admin/event-bulletin-imports';
const identity = document.getElementById('identity');
const form = document.getElementById('source');
const payload = document.getElementById('payload');
const review = document.getElementById('review');
const items = document.getElementById('items');
const apply = document.getElementById('apply');
const error = document.getElementById('error');
const results = document.getElementById('results');
const receipts = document.getElementById('receipts');
const check = form.querySelector('button');
let reviewed = [];

function showError(message = '') {
  error.textContent = message;
  error.hidden = !message;
}

async function request(path, options) {
  const response = await fetch(path, { cache: 'no-store', credentials: 'same-origin', ...options });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || `요청 실패 (${response.status})`);
  return data;
}

async function loadSession() {
  const { user, provider } = await request('/v1/account/session');
  if (provider !== 'google' || user?.role !== 'admin') throw new Error('Google 관리자 로그인이 필요합니다.');
  return user;
}

function normalize(value) {
  return value.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\p{C}\s]+/gu, '');
}

function readPayload() {
  const value = JSON.parse(payload.value);
  const list = Array.isArray(value) ? value : [value];
  const sourceKeys = new Set();
  if (!list.length) throw new Error('반영할 소식을 입력해 주세요.');
  for (const item of list) {
    const change = item?.change;
    if (typeof item?.bulletinDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.bulletinDate) ||
        typeof item.sourceItem !== 'string' || !normalize(item.sourceItem) ||
        !change?.event || typeof change.event !== 'object' || Array.isArray(change.event) ||
        !['create', 'update'].includes(change.kind)) {
      throw new Error('주보 발행일, 원문 항목명과 반영 내용을 확인해 주세요.');
    }
    if (change.kind === 'create' && (typeof change.event.title !== 'string' || !change.event.title.trim())) {
      throw new Error('신규 소식의 제목을 입력해 주세요.');
    }
    const key = `${item.bulletinDate}/${normalize(item.sourceItem)}`;
    if (sourceKeys.has(key)) throw new Error(`같은 주보 항목이 두 번 들어 있습니다. ${item.sourceItem}`);
    sourceKeys.add(key);
  }
  return list;
}

async function inspect(list) {
  const existing = new Map();
  for (const item of list) {
    const query = new URLSearchParams({ bulletinDate: item.bulletinDate, sourceItem: item.sourceItem });
    const { import: record } = await request(`${importPath}?${query}`);
    if (record) existing.set(item, record.eventId);
  }
  let cursor;
  do {
    const query = new URLSearchParams({ limit: '100' });
    if (cursor) query.set('cursor', cursor);
    const page = await request(`/v1/admin/events?${query}`);
    for (const item of list) {
      const { change } = item;
      if (change.kind !== 'create' || existing.has(item)) continue;
      const title = normalize(change.event.title);
      if (page.items.some(event => normalize(event.title) === title)) {
        throw new Error(`같은 제목의 기존 소식을 확인해 주세요. ${change.event.title}`);
      }
    }
    cursor = page.nextCursor;
  } while (cursor);
  return existing;
}

function renderReview(list, existing) {
  items.replaceChildren();
  for (const item of list) {
    const { change } = item;
    const { event } = change;
    const row = document.createElement('li');
    const summary = document.createElement('strong');
    const action = { published: '앱에 게시', hidden: '숨김', draft: '작성 중 저장' }[event.publicationStatus]
      ?? (change.kind === 'create' ? '작성 중 저장' : '게시 상태 유지');
    const audience = event.visibility === 'members' ? '성도 전용' : event.visibility === 'public' ? '전체 공개' : '';
    summary.textContent = [event.title || item.sourceItem, item.bulletinDate, action, audience,
      existing.has(item) ? '이전 반영 있음' : ''].filter(Boolean).join(' · ');
    const details = document.createElement('details');
    const label = document.createElement('summary');
    label.textContent = '본문과 반영 필드 보기';
    const data = document.createElement('pre');
    data.textContent = JSON.stringify(item, null, 2);
    details.append(label, data);
    row.append(summary, details);
    items.append(row);
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  review.hidden = true;
  reviewed = [];
  showError();
  check.disabled = payload.disabled = true;
  try {
    const list = readPayload();
    const existing = await inspect(list);
    renderReview(list, existing);
    reviewed = list;
    review.hidden = false;
    apply.focus();
  } catch (reason) {
    showError(reason instanceof SyntaxError ? 'JSON 형식을 확인해 주세요.' : reason.message);
  } finally {
    check.disabled = payload.disabled = false;
  }
});

payload.addEventListener('input', () => {
  review.hidden = true;
  reviewed = [];
  showError();
});

apply.addEventListener('click', async () => {
  const list = reviewed;
  if (!list.length) return;
  check.disabled = payload.disabled = apply.disabled = true;
  showError();
  receipts.replaceChildren();
  results.hidden = false;
  let current;
  try {
    await loadSession();
    for (const item of list) {
      current = item.sourceItem;
      const result = await request(importPath, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item),
      });
      const receipt = document.createElement('li');
      receipt.textContent = `${current} · ${result.replayed ? '이미 반영됨' : '저장 완료'} · 소식 ID ${result.eventId} · 승인 ID ${result.approval.id}`;
      receipts.append(receipt);
      if (item.change.event.publicationStatus === 'published') {
        const url = `/v1/events/${encodeURIComponent(result.eventId)}`;
        if (item.change.event.visibility === 'public') {
          await request(url, { credentials: 'omit' });
          receipt.append(' · 앱 공개 확인');
        }
      }
    }
    review.hidden = true;
    reviewed = [];
  } catch (reason) {
    showError(`${current ? `${current} · ` : ''}${reason.message}`);
  } finally {
    check.disabled = payload.disabled = apply.disabled = false;
  }
});

try {
  const user = await loadSession();
  identity.textContent = user.name ? `승인자 ${user.name} · Google 관리자` : 'Google 관리자로 로그인했습니다.';
  form.hidden = false;
} catch (reason) {
  identity.textContent = '잇다 어드민에서 Google 계정으로 로그인한 뒤 이 페이지를 열어 주세요.';
  showError(reason.message);
}
