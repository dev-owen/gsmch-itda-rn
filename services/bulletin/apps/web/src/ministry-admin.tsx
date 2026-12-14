import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Save, UploadCloud } from 'lucide-react';
import { AdminDialog, AdminNotice } from './itda-admin-shared';
import { api, json, showToast } from './lib';
import { optimizeImage } from './media';
import './ministry-admin.css';

type Photo = { id: string; url: string; altText: string };
type Team = {
  id: string; name: string; description: string; subteams: [string, string][];
  applicationUrl: string | null; version: number; photos: Photo[];
};
const photoLimit = 5;

export function MinistryAdminPage() {
  const [teams, setTeams] = useState<Team[]>();
  const [editing, setEditing] = useState<Team>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api<{ teams: Team[] }>('/v1/ministries', { signal }).then(data => setTeams(data.teams)).catch(reason => {
      if (!signal.aborted) setError(reason.message);
    });
    return () => controller.abort();
  }, [revision]);

  return <div className="admin-page">
    <div className="admin-page-heading"><div><h1>팀 사역 관리</h1><p>앱에 표시되는 팀 소개, 사진, 신청 링크를 편집합니다.</p></div></div>
    <AdminNotice error={error} />
    {error && <button type="button" className="secondary-button" onClick={() => { setError(''); setRevision(value => value + 1); }}>다시 불러오기</button>}
    {!teams && !error && <p role="status">팀 사역을 불러오는 중입니다.</p>}
    <div className="admin-list">
      {teams?.map(team => <div className="admin-list-row" key={team.id}>
        <div className="admin-list-content"><strong>{team.name}</strong><small>추가 사진 {team.photos.length}장</small></div>
        <button type="button" className="secondary-button" aria-label={`${team.name} 수정`} onClick={() => setEditing(team)}><Pencil size={16} /> 수정</button>
      </div>)}
    </div>
    {editing && <TeamEditor key={editing.id} initial={editing} onClose={() => setEditing(undefined)}
      onReload={() => { setEditing(undefined); setError(''); setRevision(value => value + 1); }}
      onSaved={team => {
        setTeams(current => current?.map(item => item.id === team.id ? team : item));
        setEditing(undefined);
      }} />}
  </div>;
}

function TeamEditor({ initial, onClose, onReload, onSaved }: {
  initial: Team; onClose: () => void; onReload: () => void; onSaved: (team: Team) => void;
}) {
  const [team, setTeam] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [altText, setAltText] = useState('');
  const blocked = busy || uploading;

  function close() {
    if (blocked) return;
    if (team === initial || window.confirm('저장하지 않은 변경 사항을 버릴까요?')) onClose();
  }

  async function upload(file: File) {
    if (blocked || team.photos.length >= photoLimit) return;
    setUploading(true);
    setError('');
    try {
      const body = new FormData();
      body.append('file', await optimizeImage(file));
      const description = altText.trim() || `${team.name} 활동 사진`;
      body.append('altText', description);
      const photo = await api<{ id: string; url: string }>('/v1/admin/media', { method: 'POST', body });
      setTeam(value => ({ ...value, photos: [...value.photos, { ...photo, altText: description }] }));
      setAltText('');
    } catch (reason) { setError(reason instanceof Error ? reason.message : '이미지를 올리지 못했습니다.'); }
    finally { setUploading(false); }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (blocked || team === initial) return;
    setBusy(true);
    setError('');
    try {
      const result = await api<{ team: Team }>(`/v1/admin/ministries/${encodeURIComponent(team.id)}`, json({
        description: team.description,
        subteams: team.subteams,
        applicationUrl: team.applicationUrl?.trim() || null,
        photoIds: team.photos.map(photo => photo.id),
        expectedVersion: initial.version,
      }, 'PUT'));
      showToast('팀 사역을 저장했습니다.');
      onSaved(result.team);
    } catch (reason) { setError(reason instanceof Error ? reason.message : '팀 사역을 저장하지 못했습니다.'); }
    finally { setBusy(false); }
  }

  function updateSubteam(index: number, field: 0 | 1, value: string) {
    setTeam(current => ({ ...current, subteams: current.subteams.map(([name, description], i) =>
      i !== index ? [name, description] : field === 0 ? [value, description] : [name, value]) }));
  }

  return <AdminDialog title={`${team.name} 수정`} onClose={close}>
    <AdminNotice error={error} />
    <form className="news-form" onSubmit={save}>
      <fieldset className="news-fields" disabled={blocked} aria-label="팀 사역 수정">
        <label className="itda-label">팀 소개<textarea rows={4} maxLength={4000} value={team.description}
          onChange={event => setTeam({ ...team, description: event.target.value })} /></label>
        <fieldset className="news-schedule ministry-section">
          <legend>세부 사역</legend>
          {team.subteams.map(([name, description], index) => <div className="ministry-detail" key={index}>
            <label className="itda-label">이름<input required maxLength={120} value={name}
              onChange={event => updateSubteam(index, 0, event.target.value)} /></label>
            <label className="itda-label">내용<textarea rows={2} maxLength={1500} value={description}
              onChange={event => updateSubteam(index, 1, event.target.value)} /></label>
            <button type="button" className="text-button" onClick={() => setTeam({ ...team, subteams: team.subteams.filter((_, i) => i !== index) })}>세부 사역 삭제</button>
          </div>)}
          <button type="button" className="secondary-button" disabled={team.subteams.length >= 20}
            onClick={() => setTeam({ ...team, subteams: [...team.subteams, ['', '']] })}>세부 사역 추가</button>
        </fieldset>
        <label className="itda-label">신청 링크 (선택)<input type="url" maxLength={2000} placeholder="https://" value={team.applicationUrl ?? ''}
          onChange={event => setTeam({ ...team, applicationUrl: event.target.value })} />
          <small>비워 두면 앱의 신청 버튼이 비활성화됩니다.</small>
        </label>
        <fieldset className="news-schedule ministry-section">
          <legend>팀 사진 ({team.photos.length}/{photoLimit})</legend>
          {team.photos.length > 0 && <div className="ministry-photos">
            {team.photos.map((photo, index) => <div key={photo.id}>
              <img src={photo.url} alt={photo.altText} />
              <button type="button" className="text-button" aria-label={`사진 ${index + 1} 제거`}
                onClick={() => setTeam({ ...team, photos: team.photos.filter(item => item.id !== photo.id) })}>제거</button>
            </div>)}
          </div>}
          {team.photos.length < photoLimit && <>
            <label className="itda-label">사진 설명 (선택)<input maxLength={200} value={altText}
              onChange={event => setAltText(event.target.value)} /></label>
            <label className="secondary-button upload-button"><UploadCloud size={16} /> {uploading ? '업로드 중…' : '사진 추가'}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void upload(file);
              }} />
            </label>
          </>}
        </fieldset>
      </fieldset>
      <div className="news-form-actions">
        {error && <button type="button" className="text-button" disabled={blocked} onClick={() => {
          if (team === initial || window.confirm('편집 내용을 버리고 다시 불러올까요?')) onReload();
        }}>다시 불러오기</button>}
        <button type="button" className="secondary-button" onClick={close} disabled={blocked}>닫기</button>
        <button type="submit" className="primary-button" disabled={blocked || team === initial}>
          <Save size={16} /> {busy ? '저장 중…' : '저장'}
        </button>
      </div>
    </form>
  </AdminDialog>;
}
