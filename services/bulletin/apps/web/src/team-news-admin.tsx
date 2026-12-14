import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Newspaper, Plus, Save, Trash2 } from 'lucide-react';
import { API_BASE, api, json, showToast } from './lib';
import { optimizeImage } from './media';
import { AdminNotice } from './itda-admin-shared';
import './team-news-admin.css';

type NewsItem = {
  id: string; title: string; category: string; description: string; contact: string;
  applicationUrl: string | null; startsOn: string | null; endsOn: string | null; imagePath: string | null; version: number;
};
type NewsPage = { items: NewsItem[]; teams: string[]; nextCursor: string | null };
type NewsFields = Pick<NewsItem, 'title' | 'category' | 'description' | 'contact'> & {
  applicationUrl: string; startsOn: string; endsOn: string;
};

function message(error: unknown) {
  return error instanceof Error ? error.message : '소식을 처리하지 못했습니다. 다시 시도해 주세요.';
}

export function TeamNewsAdminPage({ isLeader }: { isLeader: boolean }) {
  const [page, setPage] = useState<NewsPage | null>(null);
  const [editing, setEditing] = useState<NewsItem | 'new' | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api<NewsPage>('/v1/admin/news', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setPage(result); })
      .catch(reason => { if (!controller.signal.aborted) setError(message(reason)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revision]);

  function reload() {
    setPage(null);
    setError('');
    setLoading(true);
    setRevision(value => value + 1);
  }

  async function loadMore() {
    if (!page?.nextCursor || loading) return;
    setLoading(true);
    setError('');
    try {
      const result = await api<NewsPage>(`/v1/admin/news?cursor=${encodeURIComponent(page.nextCursor)}`);
      setPage({ ...result, items: [...page.items, ...result.items] });
    } catch (reason) { setError(message(reason)); }
    finally { setLoading(false); }
  }

  function closeEditor(changed: boolean) {
    setEditing(null);
    if (changed) reload();
  }

  return <div className="admin-page">
    <div className="admin-page-heading">
      <div><h1>앱 소식 관리</h1><p>{isLeader ? '내가 작성한 팀 소식을 관리합니다.' : '앱 홈에 공개되는 팀 소식을 관리합니다.'}</p></div>
      {!editing && <button className="primary-button" disabled={!page || loading} onClick={() => setEditing('new')}><Plus size={18} /> 새 소식 작성</button>}
    </div>
    {editing && page ? <NewsEditor item={editing === 'new' ? null : editing} teams={page.teams} onClose={closeEditor} /> : <>
      <AdminNotice error={error} />
      {!page && (loading ? <p role="status">소식을 불러오고 있습니다.</p> : <button className="secondary-button" onClick={reload}>다시 시도</button>)}
      {page && <div className="admin-list">
        {page.items.map(item => <div key={item.id} className="admin-list-row">
          <span className="admin-date-icon"><Newspaper size={20} /></span>
          <div className="admin-list-content"><small>{item.category}{item.startsOn ? ` · ${item.startsOn} ~ ${item.endsOn}` : ''}</small><strong>{item.title}</strong></div>
          <button className="secondary-button" disabled={loading} aria-label={`${item.title} 수정`} onClick={() => setEditing(item)}>수정</button>
        </div>)}
        {!page.items.length && <div className="admin-empty"><Newspaper size={28} /><h2>작성한 소식이 없습니다</h2></div>}
      </div>}
      {page?.nextCursor && <div className="team-news-more"><button className="secondary-button" disabled={loading} onClick={() => void loadMore()}>{loading ? '불러오는 중…' : '더 보기'}</button></div>}
    </>}
  </div>;
}

function NewsEditor({ item, teams, onClose }: { item: NewsItem | null; teams: string[]; onClose: (changed: boolean) => void }) {
  const [fields, setFields] = useState<NewsFields>({
    title: item?.title ?? '', category: item?.category ?? '', description: item?.description ?? '', contact: item?.contact ?? '',
    applicationUrl: item?.applicationUrl ?? '', startsOn: item?.startsOn ?? '', endsOn: item?.endsOn ?? '',
  });
  const [image, setImage] = useState<File | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState('');
  const [removeImage, setRemoveImage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const path = item ? `/v1/admin/news/${item.id}` : '/v1/admin/news';
  useEffect(() => {
    if (!image) return;
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  function change(field: keyof NewsFields, value: string) {
    setFields(previous => ({ ...previous, [field]: value }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.set('news', JSON.stringify({
        ...fields, applicationUrl: fields.applicationUrl.trim() || null, startsOn: fields.startsOn || null,
        endsOn: fields.endsOn || fields.startsOn || null, expectedVersion: item?.version, removeImage,
      }));
      if (image) form.set('image', await optimizeImage(image));
      await api(path, { method: item ? 'PATCH' : 'POST', body: form });
      showToast(item ? '소식을 수정했습니다.' : '소식을 공개했습니다.');
      onClose(true);
    } catch (reason) { setError(message(reason)); }
    finally { setBusy(false); }
  }

  async function deleteNews() {
    if (!item || busy) return;
    setBusy(true);
    setError('');
    try {
      await api(path, json({ expectedVersion: item.version }, 'DELETE'));
      showToast('소식을 삭제했습니다.');
      onClose(true);
    } catch (reason) { setError(message(reason)); }
    finally { setBusy(false); }
  }

  const imageUrl = image ? preview : !removeImage && item?.imagePath ? API_BASE + item.imagePath : '';
  return <form className="team-news-editor" onSubmit={save}>
    <h2>{item ? '소식 수정' : '새 소식'}</h2>
    <AdminNotice error={error} />
    <fieldset className="team-news-fields" disabled={busy}>
      <label>이름<input required maxLength={120} value={fields.title} onChange={event => change('title', event.target.value)} /></label>
      <div className="team-news-team">
        <label htmlFor="news-team">팀</label>
        <select id="news-team" required value={fields.category} onChange={event => change('category', event.target.value)}>
          <option value="" disabled>팀 선택</option>{teams.map(team => <option key={team}>{team}</option>)}
        </select>
      </div>
      <label className="team-news-wide">설명<textarea required rows={6} maxLength={5000} value={fields.description} onChange={event => change('description', event.target.value)} /></label>
      <label className="team-news-wide">문의<input required maxLength={200} placeholder="담당자 또는 문의처" value={fields.contact} onChange={event => change('contact', event.target.value)} /></label>
      <label className="team-news-wide">신청 링크 (선택)<input type="url" maxLength={2048} placeholder="https://" value={fields.applicationUrl} onChange={event => change('applicationUrl', event.target.value)} /></label>
      <label>시작일 (선택)<input type="date" required={!!fields.endsOn} value={fields.startsOn} onChange={event => change('startsOn', event.target.value)} /></label>
      <label>종료일 (선택)<input type="date" min={fields.startsOn || undefined} value={fields.endsOn} onChange={event => change('endsOn', event.target.value)} /></label>
      <div className="team-news-wide team-news-image">
        <label>이미지 1장 (선택)<input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
          const file = event.target.files?.[0];
          if (file) { setImage(file); setRemoveImage(false); }
        }} /></label>
        {imageUrl && <div className="team-news-image-preview"><img src={imageUrl} alt="소식 이미지 미리보기" /><button className="secondary-button" type="button" onClick={() => {
          if (imageInput.current) imageInput.current.value = '';
          setImage(null);
          setRemoveImage(!!item?.imagePath);
        }}>이미지 제거</button></div>}
      </div>
    </fieldset>
    <div className="team-news-actions">
      <button className="primary-button" type="submit" disabled={busy || confirmDelete}><Save size={17} /> {item ? '변경 저장' : '앱에 공개'}</button>
      <button className="secondary-button" type="button" disabled={busy} onClick={() => onClose(false)}>목록으로</button>
      {item && !confirmDelete && <button className="secondary-button team-news-delete" type="button" disabled={busy} onClick={() => setConfirmDelete(true)}><Trash2 size={17} /> 소식 삭제</button>}
    </div>
    {confirmDelete && <div className="team-news-confirm">
      <p>이 소식을 삭제하면 앱 홈에서 사라집니다.</p>
      <button className="secondary-button team-news-delete" type="button" disabled={busy} onClick={() => void deleteNews()}>삭제 확인</button>
      <button className="secondary-button" type="button" disabled={busy} onClick={() => setConfirmDelete(false)}>취소</button>
    </div>}
  </form>;
}
