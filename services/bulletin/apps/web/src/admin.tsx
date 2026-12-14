import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CalendarDays, Check, ChevronRight, Eye, ImagePlus, LogOut, Newspaper, Plus, Save, Settings2, ShieldCheck, Snowflake, Trash2, UploadCloud, UsersRound, X } from 'lucide-react';
import { api, authClient, coverUrl, json, shortDate, showToast, type Bulletin, type BulletinInput, type BulletinListItem, type CalendarEvent, type ChurchEvent, type SiteInfo } from './lib';
import { BulletinContent } from './public';
import { normalizeSiteInfo } from './church-info';
import { RecurringInfoEditor } from './church-info-editor';
import { optimizeImage } from './media';
import { PromotionEditor } from './promotion-editor';
import { CommunityNewsEditor } from './community-news-editor';
import { WorshipEditor } from './worship-editor';
import { normalizeWorshipItems, syncSermonFields } from './worship';
import { MinistryAdminPage } from './ministry-admin';
import { NewsAdminPage } from './news-admin';
import { TeamNewsAdminPage } from './team-news-admin';
import { UsersAdminPage } from './users-admin';
import { ADMIN_AUTH_REQUIRED, adminAuthStatus, type AdminAuthStatus } from './admin-auth';
import './itda-admin.css';
import './editor-actions.css';

type AdminStatus = 'checking' | 'ready' | AdminAuthStatus | 'error';
function ErrorNote({ text }: { text: string }) { return text ? <div className="form-error" role="alert">{text}</div> : null; }

export function AdminPage() {
  const [status, setStatus] = useState<AdminStatus>('checking');
  const [role, setRole] = useState<'admin' | 'leader'>('admin');
  const [error, setError] = useState('');
  const [canManageMembers, setCanManageMembers] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authAttempt, setAuthAttempt] = useState(0);
  const location = useLocation();
  const navigate = useNavigate();
  const oauthError = new URLSearchParams(location.search).has('error') ? 'Google 로그인이 취소되었거나 완료되지 않았습니다. 다시 로그인해 주세요.' : '';
  useEffect(() => {
    const previousTitle = document.title;
    document.title = '잇다 어드민 · 소식과 회원 관리';
    return () => { document.title = previousTitle; };
  }, []);
  useEffect(() => {
    const onAuthRequired = (event: Event) => {
      const next = adminAuthStatus((event as CustomEvent).detail);
      if (next) { setStatus(next); setError(''); }
    };
    window.addEventListener(ADMIN_AUTH_REQUIRED, onAuthRequired);
    return () => window.removeEventListener(ADMIN_AUTH_REQUIRED, onAuthRequired);
  }, []);
  useEffect(() => {
    let active = true;
    // Leaders may only open team news; administrators also load their member-management scope.
    api<{ role: 'admin' | 'leader' }>('/v1/admin/access')
      .then(async ({ role }) => {
        const me = role === 'admin' ? await api<{ canManageMembers: boolean }>('/v1/admin/me') : { canManageMembers: false };
        if (active) { setRole(role); setCanManageMembers(me.canManageMembers); setStatus('ready'); }
      }).catch((reason) => {
      if (!active) return;
      const next = adminAuthStatus(reason);
      if (next) setStatus(next);
      else { setStatus('error'); setError(reason instanceof Error ? reason.message : '연결할 수 없습니다.'); }
    });
    return () => { active = false; };
  }, [authAttempt]);
  async function signIn() {
    setError(''); setAuthBusy(true);
    try {
      if (status === 'google-login') {
        const signedOut = await authClient.signOut();
        if (signedOut.error && signedOut.error.status !== 401) throw new Error('기존 로그인을 해제하지 못했습니다. 다시 시도해 주세요.');
      }
      const callbackURL = `${window.location.origin}${location.pathname}`;
      const result = await authClient.signIn.social({ provider: 'google', callbackURL, errorCallbackURL: callbackURL,
        additionalParams: { prompt: 'select_account' } });
      if (result.error) setError(result.error.message || '로그인에 실패했습니다.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : '로그인 서버에 연결할 수 없습니다. 다시 시도해 주세요.'); }
    finally { setAuthBusy(false); }
  }
  async function signOut() {
    setAuthBusy(true); setError('');
    try {
      const result = await authClient.signOut();
      if (result.error && result.error.status !== 401) throw new Error(result.error.message || '로그아웃하지 못했습니다.');
      setStatus('login'); navigate('/admin');
    } catch (reason) { const message = reason instanceof Error ? reason.message : '로그아웃하지 못했습니다.'; setError(message); showToast(message, 'error'); }
    finally { setAuthBusy(false); }
  }
  if (status !== 'ready') return <div className="admin-auth-screen"><Link to="/" className="auth-home"><ArrowLeft size={17} /> 주보로 돌아가기</Link><div className="auth-card"><span className="auth-emblem"><Snowflake size={27} /></span><span className="eyebrow dark">ITDA ADMIN</span><h1>잇다 어드민</h1>
    {status === 'checking' ? <p role="status">관리자 권한을 확인하고 있습니다.</p> : status === 'login' || status === 'google-login' ? <><p>{status === 'google-login' ? '관리자 기능은 Google 로그인이 필요합니다. 기존 로그인을 해제한 뒤 Google 계정으로 로그인해 주세요.' : <>앱 소식, 회원 정보와 주보를 관리합니다.<br />Google 계정으로 로그인해 주세요.</>}</p><button className="primary-button full" disabled={authBusy} onClick={signIn}>{authBusy ? '로그인 연결 중…' : 'Google로 로그인'} <ArrowRight size={17} /></button><p className="auth-footnote">Google 계정으로 관리자 대시보드를 이용합니다.</p></> : status === 'forbidden' ? <><p>로그인한 계정에 관리자 또는 리더 권한이 없습니다.<br />배포 관리자에게 계정 승인을 요청해 주세요.</p><button className="secondary-button full" disabled={authBusy} onClick={signOut}>다른 계정으로 로그인</button></> : <><p>관리자 서버에 연결하지 못했습니다.</p><button className="secondary-button full" onClick={() => { setError(''); setStatus('checking'); setAuthAttempt(value => value + 1); }}>다시 연결</button></>}
    <ErrorNote text={error || oauthError} /></div></div>;
  const path = location.pathname;
  const isLeader = role === 'leader';
  const isTeamNews = path === '/admin/team-news' || path === '/admin/team-news/';
  const home = isLeader ? '/admin/team-news' : '/admin';
  if (isLeader && !isTeamNews) return <Navigate to={home} replace />;
  if (!canManageMembers && path.startsWith('/admin/users')) return <Navigate to="/admin/news" replace />;
  if (path === '/admin/retreats' || path === '/admin/retreats/') return <Navigate to="/admin/news" replace />;
  const isNews = path === '/admin' || path === '/admin/' || path === '/admin/news' || path === '/admin/news/';
  const teamNewsMenu = { to: '/admin/team-news', label: '팀 소식 관리', Icon: Newspaper, active: isTeamNews };
  const menu = isLeader ? [teamNewsMenu] : [
    { to: '/admin/news', label: '소식 관리', Icon: Newspaper, active: isNews },
    teamNewsMenu,
    { to: '/admin/ministries', label: '팀 사역 관리', Icon: UsersRound, active: path === '/admin/ministries' },
    ...(canManageMembers ? [{ to: '/admin/users', label: '회원 관리', Icon: UsersRound, active: path === '/admin/users' }] : []),
    { to: '/admin/bulletins', label: '주보 목록', Icon: CalendarDays, active: path.startsWith('/admin/bulletins') },
    { to: '/admin/site-info', label: '교회 안내', Icon: Settings2, active: path === '/admin/site-info' },
  ];
  return <div className="admin-shell itda-admin-shell"><aside className="admin-sidebar"><Link to={home} className="admin-brand"><span><Snowflake size={20} /></span><div><strong>잇다 어드민</strong><small>선한목자 젊은이교회</small></div></Link><nav aria-label="관리자 메뉴"><span className="admin-nav-section">ITDA MANAGEMENT</span>{menu.map(({ to, label, Icon, active }) => <span key={to}>{to === '/admin/bulletins' && <span className="admin-nav-section" style={{ display: 'block', marginBottom: 10 }}>CHURCH CONTENTS</span>}<Link className={active ? 'active' : ''} aria-current={active ? 'page' : undefined} to={to}><Icon size={18} /> {label}</Link></span>)}</nav><div className="admin-sidebar-bottom"><Link to="/"><Eye size={17} /> 공개 주보 보기</Link><button disabled={authBusy} onClick={signOut}><LogOut size={17} /> {authBusy ? '로그아웃 중…' : '로그아웃'}</button></div></aside>
    <main className="admin-main"><div className="admin-topbar"><Link to={home} className="admin-mobile-brand">✦ <strong>잇다 어드민</strong></Link><span>선한목자 젊은이교회 <span aria-hidden="true"> / </span> {menu.find(item => item.active)?.label || '관리자'}</span><div className="itda-topbar-label"><ShieldCheck size={15} /> {isLeader ? '리더' : '관리자'}</div></div><nav className="admin-mobile-nav" aria-label="모바일 관리자 메뉴">{menu.map(({ to, label, active }) => <Link key={to} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined} to={to}>{label}</Link>)}<button disabled={authBusy} onClick={signOut}>로그아웃</button></nav>
      {isTeamNews ? <TeamNewsAdminPage isLeader={isLeader} /> : isNews ? <NewsAdminPage /> : path === '/admin/ministries' ? <MinistryAdminPage /> : path === '/admin/users' ? <UsersAdminPage /> : path === '/admin/site-info' ? <SiteInfoEditor /> : path.startsWith('/admin/bulletins/') ? <BulletinEditor key={path} id={path.split('/').at(-1)!} /> : path === '/admin/bulletins' ? <BulletinIndex /> : <div className="admin-page"><h1>페이지를 찾을 수 없습니다</h1><Link to="/admin">소식 관리로 돌아가기</Link></div>}
    </main></div>;
}

function BulletinIndex() {
  const [items, setItems] = useState<BulletinListItem[]>([]);
  const [date, setDate] = useState('');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  useEffect(() => { api<{ items: BulletinListItem[] }>('/v1/admin/bulletins').then((r) => setItems(r.items)).catch((e) => setError(e.message)); }, []);
  async function create() {
    if (!date) { setError('예배 날짜를 선택해 주세요.'); return; }
    setBusy(true); setError('');
    try { const result = await api<{ id: string }>('/v1/admin/bulletins', json({ serviceDate: date }, 'POST')); showToast('새 주보를 만들었습니다.'); navigate(`/admin/bulletins/${result.id}`); }
    catch (e) { const message = e instanceof Error ? e.message : '주보를 만들지 못했습니다.'; setError(message); showToast(message, 'error'); }
    finally { setBusy(false); }
  }
  return <div className="admin-page"><div className="admin-page-heading"><div><span className="eyebrow dark">WEEKLY BULLETINS</span><h1>주보 목록</h1><p>새 주보를 작성하고 발행 상태를 확인하세요.</p></div><button className="primary-button" onClick={() => setCreating(true)}><Plus size={18} /> 새 주보 만들기</button></div>
    {creating && <div className="create-panel"><div><strong>새 주보 만들기</strong><p>마지막 주보의 예배 순서 이름과 타입을 가져옵니다.</p></div><div className="create-controls"><input aria-label="예배 날짜" type="date" value={date} onChange={(e) => setDate(e.target.value)} /><button className="primary-button" disabled={busy} onClick={create}>{busy ? '만드는 중…' : '만들기'}</button><button className="icon-button" aria-label="닫기" onClick={() => setCreating(false)}><X size={20} /></button></div></div>}
    <ErrorNote text={error} />
    <div className="admin-list">{items.map((item) => <Link to={`/admin/bulletins/${item.id}`} className="admin-list-row" key={item.id}><span className="admin-date-icon"><CalendarDays size={20} /></span><span className="admin-list-content"><small>{shortDate(item.serviceDate)}</small><strong>{item.theme || '제목을 입력해 주세요'}</strong></span><span className={`status-chip ${item.status}`}>{item.status === 'published' ? '발행됨' : '초안'}</span><ChevronRight size={19} /></Link>)}
      {items.length === 0 && !error && <div className="admin-empty"><CalendarDays size={28} /><h2>아직 주보가 없습니다</h2><p>첫 주보를 만들어 예배 내용을 채워 주세요.</p></div>}</div>
  </div>;
}

function BulletinEditor({ id }: { id: string }) {
  const [bulletin, setBulletin] = useState<Bulletin | null>(null);
  const [siteInfo, setSiteInfo] = useState<SiteInfo | null>(null);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [form, setForm] = useState<BulletinInput | null>(null);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const formRef = useRef<BulletinInput | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3600);
    return () => window.clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    Promise.all([api<{ bulletin: Bulletin; calendarEvents?: CalendarEvent[] }>(`/v1/admin/bulletins/${id}`), api<{ siteInfo: SiteInfo }>('/v1/admin/site-info')]).then(([b, s]) => {
      const input = toInput(b.bulletin);
      setBulletin(b.bulletin); setSiteInfo(s.siteInfo); setCalendarEvents(b.calendarEvents || []); formRef.current = input; setForm(input);
    }).catch((e) => setError(e.message));
  }, [id]);
  function update(change: Partial<BulletinInput>) { setForm((value) => { if (!value) return null; const next = syncSermonFields({ ...value, ...change }); formRef.current = next; return next; }); setDirty(true); setNotice(''); }
  async function save(automatic = false) {
    const snapshot = formRef.current;
    if (!snapshot) return false;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await api<{ bulletin: Bulletin }>(`/v1/admin/bulletins/${id}`, json(snapshot));
      setBulletin(result.bulletin);
      if (JSON.stringify(formRef.current) === JSON.stringify(snapshot)) {
        const saved = toInput(result.bulletin); formRef.current = saved; setForm(saved); setDirty(false);
      }
      const message = automatic ? '변경 내용을 자동 저장했습니다.' : '주보를 저장했습니다.';
      setNotice(message); showToast(message); return true;
    }
    catch (e) { const message = e instanceof Error ? e.message : '저장하지 못했습니다.'; setError(message); showToast(message, 'error'); return false; }
    finally { setBusy(false); }
  }
  useEffect(() => {
    if (!dirty || busy || uploading || !form) return;
    const timer = window.setTimeout(() => { void save(true); }, 1800);
    return () => window.clearTimeout(timer);
  }, [dirty, busy, uploading, form]);
  async function publish() {
    if (dirty) { setError('변경 내용을 먼저 저장해 주세요.'); return; }
    setBusy(true); setError(''); setNotice('');
    try { const result = await api<{ bulletin: Bulletin }>(`/v1/admin/bulletins/${id}/publish`, { method: 'POST' }); setBulletin(result.bulletin); setNotice('주보를 발행했습니다. 공개 주소에서 확인할 수 있습니다.'); showToast('주보를 발행했습니다.'); }
    catch (e) { const message = e instanceof Error ? e.message : '발행하지 못했습니다.'; setError(message); showToast(message, 'error'); }
    finally { setBusy(false); }
  }
  async function upload(file: File) {
    if (!form?.coverAltText.trim()) { setError('이미지 대체 텍스트를 입력해 주세요.'); return; }
    setUploading(true); setError(''); setNotice('');
    try {
      const optimized = await optimizeImage(file);
      const body = new FormData(); body.append('file', optimized); body.append('altText', form.coverAltText.trim());
      const result = await api<{ id: string; url: string }>('/v1/admin/media', { method: 'POST', body });
      update({ coverMediaId: result.id }); setBulletin((b) => b ? { ...b, cover: { objectKey: result.url.split('/').at(-1)!, altText: form.coverAltText.trim() } } : b);
      const message = `이미지를 업로드했습니다. ${Math.ceil(file.size / 1024).toLocaleString()}KB → ${Math.ceil(optimized.size / 1024).toLocaleString()}KB · 변경 내용을 저장해 주세요.`;
      setNotice(message); showToast('대표 이미지를 업로드했습니다. 저장하면 주보에 반영됩니다.');
    } catch (e) { const message = e instanceof Error ? e.message : '이미지를 올리지 못했습니다.'; setError(message); showToast(message, 'error'); }
    finally { setUploading(false); }
  }
  if (!form || !bulletin || !siteInfo) return <div className="admin-page"><Link to="/admin/bulletins" className="back-link"><ArrowLeft size={16} /> 주보 목록</Link><div className="admin-empty">{error || '주보를 불러오는 중입니다.'}</div></div>;
  const previewBulletin: Bulletin = { ...bulletin, ...form, cover: form.coverMediaId && bulletin.cover ? { ...bulletin.cover, altText: form.coverAltText } : null };
  return <div className="admin-page bulletin-editor-page"><div className="editor-heading"><Link to="/admin/bulletins" className="back-link"><ArrowLeft size={16} /> 주보 목록</Link><div className="admin-page-heading"><div><span className="eyebrow dark">BULLETIN EDITOR</span><h1>{bulletin.status === 'published' ? '주보 수정' : '주보 작성'}</h1><p>내용을 저장한 뒤 모바일 미리보기에서 확인하고 발행하세요.</p></div><span className={`status-chip ${bulletin.status}`}>{bulletin.status === 'published' ? '발행됨' : '초안'}</span></div></div>
    <ErrorNote text={error} />{notice && <div className="form-notice" role="status">{notice}</div>}
    <div className="editor-grid"><div className="editor-column"><section className="editor-card"><div className="editor-card-head"><span className="editor-card-number">01</span><div><h2>표지</h2><p>이번 주 예배의 첫 화면입니다.</p></div></div><div className="field-grid"><label className="field">예배 날짜<input type="date" value={form.serviceDate} disabled={bulletin.status === 'published'} onChange={(e) => update({ serviceDate: e.target.value })} /></label><label className="field">이번 주 주제<input value={form.theme} maxLength={160} onChange={(e) => update({ theme: e.target.value })} placeholder="예: 함께 걷는 믿음" /></label></div>
      <div className="upload-box"><ImagePlus size={22} /><div><strong>대표 이미지</strong><p>선택 사항 · JPG, PNG, WebP · 원본 20MB 이하 · 긴 변 최대 1,920px, 512KB 이하로 자동 압축</p></div></div>
      <label className="field">이미지 대체 텍스트<input value={form.coverAltText} onChange={(e) => update({ coverAltText: e.target.value })} maxLength={200} placeholder="이미지에 보이는 내용을 설명해 주세요" /></label>
      <div className="upload-actions"><label className="secondary-button upload-button"><UploadCloud size={17} /> {uploading ? '압축 및 업로드 중…' : '이미지 선택'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy || uploading} onChange={(e) => { const file = e.target.files?.[0]; if (file) void upload(file); e.target.value = ''; }} /></label>{form.coverMediaId && <button className="text-button" disabled={busy || uploading} onClick={() => { update({ coverMediaId: null, coverAltText: '' }); setBulletin((b) => b ? { ...b, cover: null } : b); }}>이미지 제거</button>}</div>
      {form.coverMediaId && bulletin.cover && <img className="editor-cover-thumb" src={coverUrl(bulletin) || ''} alt={bulletin.cover.altText} />}
    </section>
    <WorshipEditor value={form.worshipItems} sermon={{ sermonTitle: form.sermonTitle, scripture: form.scripture }} preacher={form.preacher} onChange={(worshipItems) => update({ worshipItems })} />
    {!form.worshipItems.some((item) => item.type === 'sermon') && <section className="editor-card"><div className="editor-card-head"><span className="editor-card-number">03</span><div><h2>설교</h2><p>오늘의 말씀을 소개합니다.</p></div></div><label className="field">설교 주제<input value={form.sermonTitle} maxLength={200} onChange={(e) => update({ sermonTitle: e.target.value })} placeholder="설교 주제" /></label><div className="field-grid"><label className="field">말씀 구절<input value={form.scripture} maxLength={200} onChange={(e) => update({ scripture: e.target.value })} placeholder="예: 요한복음 15:1–8" /></label><label className="field">설교자<input value={form.preacher} maxLength={100} onChange={(e) => update({ preacher: e.target.value })} placeholder="설교자 이름" /></label></div></section>}
    <CommunityNewsEditor value={form.communityNews} onChange={(communityNews) => update({ communityNews })} />
    <PromotionEditor value={form.promotions} serviceDate={form.serviceDate} onChange={(promotions) => update({ promotions })} />
    </div><aside className="editor-guide"><div className="editor-actions" role="group" aria-label="주보 편집 작업"><button className="secondary-button" onClick={() => setPreview(true)}><Eye size={17} /> 모바일 미리보기</button><button className="secondary-button" disabled={busy || uploading} onClick={() => void save()}><Save size={17} /> {busy ? '처리 중…' : '저장'}</button>{bulletin.status === 'draft' && <button className="primary-button" disabled={busy || dirty || uploading} onClick={publish}><Check size={17} /> 발행</button>}</div><div className="guide-card"><span className="eyebrow dark">PUBLISHING GUIDE</span><h3>발행 전 확인</h3><ul><li>예배 날짜와 주제를 입력했나요?</li><li>모든 예배 순서에 담당자가 있나요?</li><li>설교 정보가 정확한가요?</li><li>광고 링크가 있다면 열리나요?</li></ul><p>저장만 하면 공개 주보는 바뀌지 않습니다. 발행 버튼을 누르면 같은 QR 주소에 새 주보가 표시됩니다.</p></div></aside></div>
    {preview && <div className="preview-overlay" role="dialog" aria-modal="true" aria-label="모바일 미리보기"><div className="preview-dialog"><div className="preview-toolbar"><strong>모바일 미리보기</strong><button className="icon-button" aria-label="닫기" onClick={() => setPreview(false)}><X size={21} /></button></div><div className="preview-device"><BulletinContent data={{ bulletin: previewBulletin, siteInfo, calendarEvents }} preview /></div><div className="preview-footer"><button className="secondary-button" onClick={() => setPreview(false)}>편집으로 돌아가기</button></div></div></div>}
  </div>;
}

function toInput(b: Bulletin): BulletinInput { return syncSermonFields({ serviceDate: b.serviceDate, theme: b.theme, coverMediaId: b.coverMediaId, coverAltText: b.cover?.altText || '', sermonTitle: b.sermonTitle, scripture: b.scripture, preacher: b.preacher, worshipItems: normalizeWorshipItems(b.worshipItems, b), communityNews: b.communityNews || [], promotions: b.promotions.map((promo) => ({ ...promo, details: promo.details || [] })) }); }

function SiteInfoEditor() {
  const [form, setForm] = useState<SiteInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3600);
    return () => window.clearTimeout(timer);
  }, [notice]);
  useEffect(() => { api<{ siteInfo: SiteInfo }>('/v1/admin/site-info').then((r) => setForm(normalizeSiteInfo(r.siteInfo))).catch((e) => setError(e.message)); }, []);
  function update(key: keyof SiteInfo, value: string) { setForm((f) => f ? { ...f, [key]: value } : f); setNotice(''); }
  function updateEvent(index: number, key: keyof ChurchEvent, value: string) {
    setForm((current) => current ? { ...current, churchEvents: current.churchEvents.map((event, i) => i === index ? { ...event, [key]: value } : event) } : current); setNotice('');
  }
  async function save() {
    if (!form) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const normalized = normalizeSiteInfo(form);
      if (normalized.churchEvents.some((event) => event.endDate && event.endDate < event.date)) throw new Error('일정의 종료일은 시작일 이후로 선택해 주세요.');
      const cleanGroups = (groups: typeof normalized.recurringInfo.missionGroups) => groups.map((group) => ({ ...group, entries: group.entries.map((entry) => entry.trim()).filter(Boolean) }));
      const input = { ...normalized, recurringInfo: { ...normalized.recurringInfo, missionGroups: cleanGroups(normalized.recurringInfo.missionGroups), staffGroups: cleanGroups(normalized.recurringInfo.staffGroups) }, churchEvents: (normalized.churchEvents || []).filter((event) => event.title.trim() && event.date).map((event) => ({ ...event, title: event.title.trim(), content: event.content.trim(), contact: event.contact.trim() })).sort((a, b) => a.date.localeCompare(b.date)) };
      const result = await api<{ siteInfo: SiteInfo }>('/v1/admin/site-info', json(input));
      setForm(normalizeSiteInfo(result.siteInfo)); setNotice('교회 안내를 저장했습니다. 모든 주보에 반영됩니다.'); showToast('교회 안내를 저장했습니다.');
    }
    catch (e) { const message = e instanceof Error ? e.message : '저장하지 못했습니다.'; setError(message); showToast(message, 'error'); }
    finally { setBusy(false); }
  }
  if (!form) return <div className="admin-page"><div className="admin-empty">{error || '교회 안내를 불러오는 중입니다.'}</div></div>;
  return <div className="admin-page"><div className="admin-page-heading"><div><span className="eyebrow dark">CHURCH INFORMATION</span><h1>교회 안내</h1><p>여기서 수정한 내용은 모든 주보에 함께 표시됩니다.</p></div><button className="primary-button" disabled={busy} onClick={save}><Save size={17} /> 저장</button></div><ErrorNote text={error} />{notice && <div className="form-notice" role="status">{notice}</div>}
    <div className="site-editor-grid"><div className="editor-column"><section className="editor-card"><div className="editor-card-head"><span className="editor-card-number">✦</span><div><h2>기본 정보</h2><p>방문자에게 보이는 교회 안내입니다.</p></div></div>
      <label className="field">교회명<input value={form.churchName} onChange={(e) => update('churchName', e.target.value)} /></label>
      <label className="field">예배 시간<textarea rows={2} value={form.worshipTime} onChange={(e) => update('worshipTime', e.target.value)} placeholder="실제 예배 시간과 장소를 입력해 주세요" /></label>
      <label className="field">모임 시간<textarea rows={2} value={form.gatheringTime} onChange={(e) => update('gatheringTime', e.target.value)} placeholder="정기 모임 시간과 장소" /></label>
      <label className="field">교회 소개<textarea rows={5} value={form.introduction} onChange={(e) => update('introduction', e.target.value)} placeholder="교회를 소개해 주세요" /></label>
      <label className="field">비전<textarea rows={5} value={form.vision} onChange={(e) => update('vision', e.target.value)} placeholder="교회의 비전을 적어 주세요" /></label>
      <label className="field">주소<input value={form.address} onChange={(e) => update('address', e.target.value)} placeholder="실제 주소를 입력해 주세요" /></label>
      <label className="field">지도 링크<input type="url" value={form.mapUrl} onChange={(e) => update('mapUrl', e.target.value)} placeholder="https://" /></label>
    </section><section className="editor-card"><div className="editor-card-head"><span className="editor-card-number"><CalendarDays size={18} /></span><div><h2>교회 주요 일정</h2><p>제목과 날짜는 필수입니다. 일정은 주보 캘린더에 표시됩니다.</p></div></div>
      <div className="event-editor-list">{(form.churchEvents || []).map((event, index) => <div className="event-editor" key={index}><div className="promo-editor-head"><strong>일정 {String(index + 1).padStart(2, '0')}</strong><button className="text-button" onClick={() => { setForm((current) => current ? { ...current, churchEvents: current.churchEvents.filter((_, i) => i !== index) } : current); setNotice(''); }}>삭제</button></div><label className="field">제목<input value={event.title} maxLength={120} onChange={(e) => updateEvent(index, 'title', e.target.value)} placeholder="예: 청년부 수련회" /></label><div className="field-grid"><label className="field">시작일<input type="date" value={event.date} onChange={(e) => updateEvent(index, 'date', e.target.value)} /></label><label className="field">종료일 (선택)<input type="date" min={event.date || undefined} value={event.endDate || ''} onChange={(e) => updateEvent(index, 'endDate', e.target.value)} /><small>하루 일정은 비워 두세요.</small></label></div><label className="field">내용 (선택)<textarea rows={2} value={event.content} onChange={(e) => updateEvent(index, 'content', e.target.value)} placeholder="장소나 안내 내용을 적어 주세요" /></label><label className="field">연락처 (선택)<input value={event.contact} onChange={(e) => updateEvent(index, 'contact', e.target.value)} placeholder="전화번호 또는 담당자" /></label></div>)}</div>
      <button className="add-button" disabled={(form.churchEvents || []).length >= 100} onClick={() => { setForm((current) => current ? { ...current, churchEvents: [...(current.churchEvents || []), { title: '', date: '', content: '', contact: '' }] } : current); setNotice(''); }}><Plus size={16} /> 일정 추가</button>
    </section><RecurringInfoEditor value={normalizeSiteInfo(form).recurringInfo} onChange={(recurringInfo) => { setForm((current) => current ? { ...current, recurringInfo } : current); setNotice(''); }} /></div><aside className="guide-card"><span className="eyebrow dark">NOTE</span><h3>안내 내용 관리</h3><p>교회 정보와 주요 일정은 저장하면 이번 주와 지난 주보 모두에 반영됩니다. 일정은 날짜별 캘린더와 월별 목록으로 보여집니다.</p><button className="primary-button full site-info-save" disabled={busy} onClick={save}><Save size={17} /> {busy ? '저장 중…' : '전체 안내 저장'}</button><Link className="text-link" to="/">공개 화면 확인 <ArrowRight size={16} /></Link></aside></div>
  </div>;
}
