import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, Newspaper, Pencil, RefreshCw, Save, Search, Trash2 } from 'lucide-react';
import { API_BASE, ApiError, api, json, showToast } from './lib';
import { AdminBadge, AdminDialog, AdminNotice, formatAdminDate } from './itda-admin-shared';
import { EventLinksEditor, type EventLink } from './event-links-editor';
import { optimizeImage } from './media';
import { scheduleFields, schedulePatch } from './news-schedule';
import './news-admin.css';

const HASHTAGS = ['예배', '제자', '국내선교', '해외선교', '새가족', '중보기도', '재정', '셀', '믿음의 모험', '봉사', '미디어'];
const PUBLICATION = { published: '공개', hidden: '숨김', draft: '초안' } as const;
type Publication = keyof typeof PUBLICATION;
type News = {
  id: string; version: number; title: string; description: string; location: string;
  startsAt: string | null; endsAt: string | null; allDay: boolean;
  hashtags?: string[]; externalLinks?: EventLink[]; photoPath?: string; publicationStatus: Publication; visibility: 'public' | 'members';
  isDemo: boolean;
};
type NewsPage = { items: News[]; nextCursor: string | null };
const NEWS_PATH = '/v1/admin/events';
const EMPTY_LINKS: EventLink[] = [];
const newsPath = (id: string) => `${NEWS_PATH}/${encodeURIComponent(id)}`;
const errorMessage = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

export function NewsAdminPage() {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<Publication | ''>('');
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const cursor = cursors.at(-1);
  const [data, setData] = useState<NewsPage>({ items: [], nextCursor: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<News | null>(null);
  const [deleting, setDeleting] = useState<News | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const params = new URLSearchParams({ limit: '25' });
    if (search) params.set('search', search);
    if (status) params.set('publicationStatus', status);
    if (cursor) params.set('cursor', cursor);
    setLoading(true);
    setError('');
    api<NewsPage>(`${NEWS_PATH}?${params}`, { signal }).then(result => {
      if (!signal.aborted) setData(result);
    }).catch(reason => {
      if (!signal.aborted) setError(errorMessage(reason, '소식을 불러오지 못했습니다.'));
    }).finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [search, status, cursor, revision]);

  function refresh() { setRevision(value => value + 1); }
  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setCursors([null]);
    setSearch(query.trim());
    refresh();
  }

  return <div className="admin-page itda-page news-admin-page">
    <div className="admin-page-heading">
      <div><h1>소식 관리</h1><p>잇다 앱에 등록된 소식을 수정하고 공개 상태를 관리하세요.</p></div>
      <button className="secondary-button" type="button" disabled={loading} onClick={refresh}>
        <RefreshCw size={16} /> 새로고침
      </button>
    </div>
    <section className="itda-card" aria-label="소식 목록" aria-busy={loading}>
      <div className="itda-toolbar news-toolbar">
        <form className="itda-search" onSubmit={submitSearch}>
          <Search size={18} aria-hidden="true" />
          <input type="search" aria-label="소식 검색" placeholder="제목, 본문, 장소 검색" maxLength={100}
            value={query} onChange={event => setQuery(event.target.value)} />
          <button className="secondary-button" type="submit">검색</button>
        </form>
        <label className="news-filter">공개 상태
          <select value={status} onChange={event => { setStatus(event.target.value as Publication | ''); setCursors([null]); }}>
            <option value="">전체</option>
            {Object.entries(PUBLICATION).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>
      {loading ? <div className="itda-empty" role="status">소식을 불러오고 있습니다.</div> : error ?
        <div className="itda-empty"><AdminNotice error={error} /><button type="button" className="secondary-button" onClick={refresh}>다시 시도</button></div> :
        data.items.length ? <ul className="news-list">{data.items.map(item => <li key={item.id}>
          <div className="news-summary">
            <strong>{item.title}</strong>
            <span className="news-date">{newsDate(item)}{item.location && ` · ${item.location}`}</span>
          </div>
          <div className="news-badges">
            <AdminBadge tone={item.publicationStatus === 'published' ? 'green' : 'neutral'}>{PUBLICATION[item.publicationStatus]}</AdminBadge>
            {item.visibility === 'members' && <AdminBadge tone="blue">성도 전용</AdminBadge>}
            {item.isDemo && <AdminBadge tone="amber">체험용</AdminBadge>}
          </div>
          <div className="news-row-actions">
            <button type="button" className="itda-row-action" aria-label={`${item.title} 수정`} onClick={() => setEditing(item)}>
              <Pencil size={15} /> 수정
            </button>
            <button type="button" className="itda-row-action news-delete" aria-label={`${item.title} 삭제`} onClick={() => setDeleting(item)}>
              <Trash2 size={15} /> 삭제
            </button>
          </div>
        </li>)}</ul> : <div className="itda-empty"><Newspaper size={24} /><strong>{search || status ? '조건에 맞는 소식이 없습니다.' : '등록된 소식이 없습니다.'}</strong></div>}
      {!loading && !error && (cursors.length > 1 || data.nextCursor) && <div className="itda-pagination">
        <span>{cursors.length}페이지</span>
        <div>
          <button className="secondary-button" type="button" disabled={cursors.length === 1}
            onClick={() => setCursors(value => value.slice(0, -1))}><ChevronLeft size={16} /> 이전</button>
          <button className="secondary-button" type="button" disabled={!data.nextCursor}
            onClick={() => setCursors(value => [...value, data.nextCursor])}>다음 <ChevronRight size={16} /></button>
        </div>
      </div>}
    </section>
    {editing && <NewsEditor key={editing.id} initialNews={editing} onClose={() => setEditing(null)}
      onSaved={() => { setEditing(null); refresh(); }} onReloaded={refresh} />}
    {deleting && <DeleteNewsDialog news={deleting} onClose={stale => {
      setDeleting(null);
      if (stale) refresh();
    }} onDeleted={() => {
      setDeleting(null);
      if (data.items.length === 1 && cursors.length > 1) setCursors(value => value.slice(0, -1));
      refresh();
    }} />}
  </div>;
}

function DeleteNewsDialog({ news, onClose, onDeleted }: {
  news: News; onClose: (stale: boolean) => void; onDeleted: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState('');
  function close() { if (!busy) onClose(stale); }

  async function remove() {
    if (busy || stale) return;
    setBusy(true);
    setError('');
    try {
      await api(`${newsPath(news.id)}/archive`, json({ expectedVersion: news.version }, 'POST'));
      showToast('소식을 삭제했습니다.');
      onDeleted();
    } catch (reason) {
      const changed = reason instanceof ApiError && (reason.code === 'EVENT_CHANGED' || reason.status === 404);
      setStale(changed);
      setError(changed ? '소식이 변경되었습니다. 목록에서 최신 상태를 확인해 주세요.' : errorMessage(reason, '소식을 삭제하지 못했습니다.'));
    } finally { setBusy(false); }
  }

  return <AdminDialog title="소식 삭제" onClose={close}>
    <p className="news-delete-description"><strong>{news.title}</strong> 소식을 삭제할까요? 삭제하면 앱 소식 목록과 관리자 소식 목록에서 사라집니다.</p>
    <AdminNotice error={error} />
    <div className="news-form-actions">
      <button type="button" className="secondary-button" disabled={busy} onClick={close}>취소</button>
      <button type="button" className="primary-button news-delete-confirm" disabled={busy || stale} onClick={remove}>
        <Trash2 size={16} /> {busy ? '삭제 중…' : '삭제'}
      </button>
    </div>
  </AdminDialog>;
}

function newsDate(item: News) {
  if (!item.startsAt) return '일정 미정';
  const start = formatAdminDate(item.startsAt, !item.allDay);
  const end = item.endsAt ? formatAdminDate(item.endsAt, !item.allDay) : '';
  return end && end !== start ? `${start} – ${end}` : start;
}

function editorFields(news: News) {
  return { title: news.title, description: news.description, hashtags: news.hashtags ?? [], links: news.externalLinks ?? EMPTY_LINKS,
    publicationStatus: news.publicationStatus, schedule: scheduleFields(news) };
}

function NewsEditor({ initialNews, onClose, onSaved, onReloaded }: {
  initialNews: News; onClose: () => void; onSaved: () => void; onReloaded: () => void;
}) {
  const [news, setNews] = useState(initialNews);
  const [fields, setFields] = useState(() => editorFields(initialNews));
  const [photo, setPhoto] = useState<File | null>();
  const [photoPreview, setPhotoPreview] = useState<{ file: File; url: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [discard, setDiscard] = useState(false);
  const feedback = useRef<HTMLDivElement>(null);
  const dirty = photo !== undefined || JSON.stringify(fields) !== JSON.stringify(editorFields(news));
  const savedPhoto = news.photoPath && `${API_BASE}/v1/admin${news.photoPath.slice('/v1'.length)}`;
  const preview = photo === undefined ? savedPhoto : photoPreview?.file === photo ? photoPreview?.url : undefined;

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPhotoPreview({ file: photo, url });
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  useEffect(() => {
    if (error || conflict || discard) {
      feedback.current?.scrollIntoView({ block: 'nearest' });
      feedback.current?.focus({ preventScroll: true });
    }
  }, [error, conflict, discard]);

  function update(patch: Partial<typeof fields>) { setFields(value => ({ ...value, ...patch })); }
  function requestClose() {
    if (busy) return;
    if (dirty) setDiscard(true);
    else onClose();
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || conflict || !dirty) return;
    setBusy(true);
    setError('');
    try {
      const title = fields.title.trim();
      if (!title) throw new Error('제목을 입력해 주세요.');
      const original = editorFields(news);
      const links = fields.links !== original.links ? fields.links.map(({ label, url }) => ({ label: label.trim(), url: url.trim() })) : undefined;
      if (links) {
        if (links.some(({ label, url }) => !label || !/^https:\/\//i.test(url))) throw new Error('각 링크의 버튼 이름과 HTTPS 주소를 입력해 주세요.');
        if (new Set(links.map(({ url }) => url)).size !== links.length) throw new Error('중복된 링크 주소가 있습니다.');
      }
      const patch = {
        expectedVersion: news.version,
        ...(fields.title !== original.title && { title }),
        ...(fields.description !== original.description && { description: fields.description }),
        ...(fields.publicationStatus !== original.publicationStatus && { publicationStatus: fields.publicationStatus }),
        ...(links && { externalLinks: links }),
        ...(JSON.stringify(fields.hashtags) !== JSON.stringify(original.hashtags) && { hashtags: fields.hashtags }),
        ...schedulePatch(news, fields.schedule),
      };
      let options = json(patch, 'PATCH');
      if (photo !== undefined) {
        const body = new FormData();
        body.append('event', JSON.stringify(patch));
        body.append('photo', photo ? await optimizeImage(photo) : '');
        options = { method: 'PATCH', body };
      }
      const result = await api<{ event: News }>(newsPath(news.id), options);
      const saved = result?.event;
      const uploaded = saved?.photoPath?.startsWith(`/v1/events/${news.id}/photo/`) && saved.photoPath !== news.photoPath;
      if (!saved || saved.id !== news.id || !(saved.version > news.version) ||
        (photo && !uploaded) || (photo === null && saved.photoPath)) {
        setConflict(true);
        throw new Error('저장된 변경을 확인하지 못했습니다. 최신 소식을 불러온 뒤 다시 확인해 주세요.');
      }
      showToast(photo ? '소식 사진을 저장했습니다.' : photo === null ? '소식 사진을 제거했습니다.' : '소식을 저장했습니다.');
      onSaved();
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === 'EVENT_CHANGED') {
        setConflict(true);
        setError('다른 변경이 먼저 저장되었습니다. 최신 소식을 불러온 뒤 다시 수정해 주세요.');
      } else setError(errorMessage(reason, '소식을 저장하지 못했습니다.'));
    } finally { setBusy(false); }
  }

  async function reload() {
    setBusy(true);
    setError('');
    try {
      const latest = await api<{ event: News }>(newsPath(news.id));
      setNews(latest.event);
      setFields(editorFields(latest.event));
      setPhoto(undefined);
      setConflict(false);
      setDiscard(false);
      onReloaded();
    } catch (reason) { setError(errorMessage(reason, '최신 소식을 불러오지 못했습니다.')); }
    finally { setBusy(false); }
  }

  const { schedule } = fields;
  return <AdminDialog title="소식 수정" onClose={requestClose}>
    <div ref={feedback} className="news-feedback" tabIndex={-1}>
      <AdminNotice error={error} />
      {conflict && <button type="button" className="secondary-button" disabled={busy} onClick={reload}>최신 소식 불러오기 · 입력 초기화</button>}
      {discard && <div className="news-discard">
        <p>저장하지 않은 변경 사항을 버리시겠습니까?</p>
        <button type="button" className="secondary-button" onClick={() => setDiscard(false)}>계속 수정</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>버리고 닫기</button>
      </div>}
    </div>
    <form className="news-form" onSubmit={save}>
      <fieldset className="news-fields" aria-label="소식 편집" disabled={busy || conflict}>
        <label className="itda-label">제목<input required maxLength={160} value={fields.title} onChange={event => update({ title: event.target.value })} /></label>
        <label className="itda-label">본문<textarea rows={6} maxLength={10000} value={fields.description} onChange={event => update({ description: event.target.value })} /></label>
        <fieldset className="news-schedule">
          <legend>해시태그</legend>
          <div className="news-hashtags">
            {HASHTAGS.map(tag => <label className="news-all-day" key={tag}>
              <input type="checkbox" checked={fields.hashtags.includes(tag)} onChange={event => {
                const selected = event.target.checked ? [...fields.hashtags, tag] : fields.hashtags.filter(value => value !== tag);
                update({ hashtags: HASHTAGS.filter(value => selected.includes(value)) });
              }} /> #{tag}
            </label>)}
          </div>
        </fieldset>
        <fieldset className="news-schedule">
          <legend>일정 (한국 시간)</legend>
          <label className="news-all-day"><input type="checkbox" checked={schedule.allDay} onChange={event => {
            const allDay = event.target.checked;
            const convert = (value: string) => allDay ? value.slice(0, 10) : value && `${value}T00:00`;
            update({ schedule: { start: convert(schedule.start), end: convert(schedule.end), allDay } });
          }} /> 종일</label>
          <div className="news-schedule-inputs">
            <label className="itda-label">시작<input type={schedule.allDay ? 'date' : 'datetime-local'} value={schedule.start}
              onChange={event => update({ schedule: { ...schedule, start: event.target.value } })} /></label>
            <label className="itda-label">종료<input type={schedule.allDay ? 'date' : 'datetime-local'} value={schedule.end}
              onChange={event => update({ schedule: { ...schedule, end: event.target.value } })} /></label>
          </div>
        </fieldset>
        <fieldset className="news-photo">
          <legend>소식 사진</legend>
          {preview && <img src={preview} alt={`${fields.title} 안내 이미지 미리보기`} />}
          <label className="itda-label">{preview ? '사진 교체' : '사진 선택'}
            <input type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="news-photo-help" onChange={event => {
              const file = event.currentTarget.files?.[0];
              if (file) setPhoto(file);
              event.currentTarget.value = '';
            }} />
          </label>
          <p className="itda-muted" id="news-photo-help">JPG, PNG, WebP 사진 한 장 · 원본 20MB 이하</p>
          {photo && <button type="button" className="secondary-button" onClick={() => setPhoto(undefined)}>사진 선택 취소</button>}
          {photo === undefined && savedPhoto && <button type="button" className="secondary-button" onClick={() => setPhoto(null)}>사진 제거</button>}
          {photo === null && <button type="button" className="secondary-button" onClick={() => setPhoto(undefined)}>사진 제거 취소</button>}
        </fieldset>
        <EventLinksEditor links={fields.links} onChange={links => update({ links })} />
        <label className="itda-label">공개 상태
          <select value={fields.publicationStatus} onChange={event => update({ publicationStatus: event.target.value as Publication })}>
            {Object.entries(PUBLICATION).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {news.visibility === 'members' && <p className="itda-muted">공개하면 인증된 성도가 앱에서 볼 수 있습니다.</p>}
      </fieldset>
      <div className="news-form-actions">
        <button type="button" className="secondary-button" disabled={busy} onClick={requestClose}>닫기</button>
        <button type="submit" className="primary-button" disabled={busy || conflict || !dirty}><Save size={16} /> {busy ? '처리 중…' : '저장'}</button>
      </div>
    </form>
  </AdminDialog>;
}
