import { useEffect, useMemo, useState } from 'react';
import {
  Activity, ArrowLeft, ArrowRight, BarChart3, Check, CheckCircle2, ChevronRight,
  CircleHelp, Clock3, Download, FileVideo2, Film, Gauge, KeyRound, LockKeyhole,
  LogOut, MonitorPlay, Play, Plus, RefreshCw, ShieldCheck, Trash2, UploadCloud,
  UserPlus, Users, Video, X,
} from 'lucide-react';
import { api, uploadDirect } from './api.js';
import CloudflarePlayer from './CloudflarePlayer.jsx';

const duration = (seconds) => {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(value / 3600);
  const m = Math.floor((value % 3600) / 60);
  const s = value % 60;
  return h ? h + 'h ' + String(m).padStart(2, '0') + 'm' : m + 'm ' + String(s).padStart(2, '0') + 's';
};
const dateTime = (value) => value ? new Date(value).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Not viewed yet';
const dateOnly = (value) => value ? new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const statusLabel = (status) => ({ ready: 'Ready', processing: 'Processing', uploading: 'Uploading', error: 'Upload error' }[status] || status);
const errorText = (error) => error?.message || 'Something went wrong. Please try again.';

function Button({ children, variant = 'primary', ...props }) {
  return <button className={'button button-' + variant} {...props}>{children}</button>;
}

function LoginScreen({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onLogin(email, password);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="login-layout">
      <section className="login-card">
        <div className="brand-lockup"><span className="brand-symbol"><Play size={19} fill="currentColor" /></span><span>PRIVATE<span className="brand-light">VIEW</span></span></div>
        <div className="eyebrow">RESTRICTED VIDEO ACCESS</div>
        <h1>Your private viewing space.</h1>
        <p className="muted">Sign in with the individual credentials shared with you. Access is limited to assigned videos.</p>
        <form onSubmit={submit} className="login-form">
          <label>Email address<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required /></label>
          <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password" required /></label>
          {error && <div className="inline-error">{error}</div>}
          <Button type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}<ArrowRight size={16} /></Button>
        </form>
        <div className="login-foot"><LockKeyhole size={14} /> Private access · Individual viewing records</div>
      </section>
      <aside className="login-aside">
        <div className="aside-orbit orbit-one" /><div className="aside-orbit orbit-two" />
        <div className="aside-content">
          <div className="aside-icon"><ShieldCheck size={25} /></div>
          <div className="eyebrow">CONTROLLED DISTRIBUTION</div>
          <h2>Only the right people. Only the right videos.</h2>
          <p>Every account is individually authorised. Video access and viewing progress are recorded for the administrator.</p>
          <div className="aside-points"><span><Check size={14} /> Individual access</span><span><Check size={14} /> Viewing history</span><span><Check size={14} /> Time-limited portal</span></div>
        </div>
        <div className="aside-footer">PRIVATEVIEW <span>SECURE MEDIA PORTAL</span></div>
      </aside>
    </main>
  );
}

function AppShell({ user, children, onLogout, nav, active, onNavigate }) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup sidebar-brand"><span className="brand-symbol"><Play size={17} fill="currentColor" /></span><span>PRIVATE<span className="brand-light">VIEW</span></span></div>
        <div className="sidebar-label">WORKSPACE</div>
        <nav>{nav.map((item) => {
          const Icon = item.icon;
          return <button key={item.id} className={'nav-item ' + (active === item.id ? 'active' : '')} onClick={() => onNavigate(item.id)}><Icon size={17} /><span>{item.label}</span>{active === item.id && <ChevronRight size={15} className="nav-chevron" />}</button>;
        })}</nav>
        <div className="sidebar-bottom">
          <div className="secure-note"><ShieldCheck size={17} /><div><b>Private workspace</b><span>Access is monitored</span></div></div>
          <button className="logout-button" onClick={onLogout}><LogOut size={16} /> Sign out</button>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div><div className="eyebrow">PRIVATE MEDIA PORTAL</div><div className="topbar-title">{user.role === 'admin' ? 'Administrator' : 'Viewer workspace'}</div></div>
          <div className="user-chip"><span className="avatar">{user.name?.slice(0, 1)?.toUpperCase() || 'U'}</span><span><b>{user.name}</b><small>{user.role === 'admin' ? 'Administrator' : 'Authorised viewer'}</small></span></div>
        </header>
        <div className="page-content">{children}</div>
      </main>
    </div>
  );
}

function PageHeading({ eyebrow, title, description, action }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

function StatCard({ icon: Icon, label, value, detail }) {
  return <div className="stat-card"><div className="stat-icon"><Icon size={18} /></div><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-detail">{detail}</div></div>;
}

function OverviewPage({ overview, viewers, videos, onNavigate, onRefresh, busy }) {
  return (
    <>
      <PageHeading eyebrow="AT A GLANCE" title="Portal overview" description="A live view of authorised access, uploaded videos and recorded viewing activity." action={<Button variant="outline" onClick={onRefresh} disabled={busy}><RefreshCw size={15} /> Refresh</Button>} />
      <div className="stats-grid">
        <StatCard icon={Users} label="Active viewers" value={overview?.viewers ?? viewers.filter((v) => v.active).length} detail="Maximum 3 authorised accounts" />
        <StatCard icon={Film} label="Videos uploaded" value={overview?.videos ?? videos.length} detail={(overview?.readyVideos ?? videos.filter((v) => v.status === 'ready').length) + ' ready to watch'} />
        <StatCard icon={Clock3} label="Tracked watch time" value={duration(overview?.trackedWatchSeconds)} detail="Playback intervals recorded" />
        <StatCard icon={Activity} label="Viewing sessions" value={viewers.reduce((sum, viewer) => sum + Number(viewer.sessions || 0), 0)} detail="Across all viewer accounts" />
      </div>
      <div className="overview-grid">
        <section className="panel">
          <div className="panel-heading"><div><h2>Quick actions</h2><p>Manage the private viewing space.</p></div><Gauge size={19} /></div>
          <div className="quick-actions">
            <button onClick={() => onNavigate('videos')}><span className="quick-icon"><UploadCloud size={18} /></span><span><b>Upload a video</b><small>Add a private video to the library</small></span><ArrowRight size={16} /></button>
            <button onClick={() => onNavigate('viewers')}><span className="quick-icon"><UserPlus size={18} /></span><span><b>Add a viewer</b><small>Create an individual sign-in</small></span><ArrowRight size={16} /></button>
            <button onClick={() => onNavigate('reports')}><span className="quick-icon"><BarChart3 size={18} /></span><span><b>View watch reports</b><small>See watched sections per person</small></span><ArrowRight size={16} /></button>
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading"><div><h2>Portal lifecycle</h2><p>Temporary access configuration.</p></div><LockKeyhole size={19} /></div>
          <div className="lifecycle-row"><span className="lifecycle-dot" /><div><b>Viewer access is time-limited</b><small>Set APP_EXPIRES_AT in the server environment.</small></div></div>
          <div className="lifecycle-row"><span className="lifecycle-dot muted-dot" /><div><b>Report export grace period</b><small>Administrator can export reports before cleanup.</small></div></div>
          <div className="notice-box"><CircleHelp size={16} /> The server blocks viewer sign-in after expiry. Data and hosted videos are purged after the configured report-retention window.</div>
        </section>
      </div>
      <section className="panel table-panel">
        <div className="panel-heading"><div><h2>Recent video library</h2><p>Latest uploads and their processing status.</p></div><button className="text-button" onClick={() => onNavigate('videos')}>View library <ArrowRight size={14} /></button></div>
        {videos.length ? <div className="table-scroll"><table><thead><tr><th>Video</th><th>Status</th><th>Length</th><th>Uploaded</th></tr></thead><tbody>{videos.slice(0, 5).map((video) => <tr key={video.id}><td><div className="video-cell"><span className="video-thumb"><Video size={16} /></span><b>{video.title}</b></div></td><td><StatusPill status={video.status} /></td><td>{duration(video.duration_seconds)}</td><td>{dateOnly(video.created_at)}</td></tr>)}</tbody></table></div> : <EmptyState icon={FileVideo2} title="No videos uploaded" text="Upload a video to get started." action={<Button onClick={() => onNavigate('videos')}>Upload video <Plus size={15} /></Button>} />}
      </section>
    </>
  );
}

function StatusPill({ status }) {
  return <span className={'status-pill status-' + status}><i />{statusLabel(status)}</span>;
}

function EmptyState({ icon: Icon, title, text, action }) {
  return <div className="empty-state"><span><Icon size={22} /></span><b>{title}</b><p>{text}</p>{action}</div>;
}

function VideosPage({ videos, viewers, onRefresh, onUploaded, onAccessSaved, onDelete, busy }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!file) return setError('Choose a video file first.');
    setUploading(true);
    setProgress(0);
    try {
      const created = await api('/api/admin/videos/upload', { method: 'POST', body: JSON.stringify({ title, description }) });
      await uploadDirect(created.uploadUrl, file, setProgress, created.maxUploadBytes);
      await api('/api/admin/videos/' + created.video.id + '/complete', { method: 'POST' });
      setTitle(''); setDescription(''); setFile(null);
      event.target.reset();
      await onUploaded();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setUploading(false);
    }
  };
  return (
    <>
      <PageHeading eyebrow="CONTENT LIBRARY" title="Videos" description="Upload private videos, then grant access to specific viewer accounts." action={<Button variant="outline" onClick={onRefresh} disabled={busy}><RefreshCw size={15} /> Refresh</Button>} />
      <div className="upload-layout">
        <section className="panel upload-panel">
          <div className="panel-heading"><div><h2>Upload a new video</h2><p>Video files are sent directly to private Stream storage.</p></div><UploadCloud size={20} /></div>
          <form onSubmit={submit} className="stack-form">
            <label>Video title<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Product briefing – Part 1" maxLength={160} required /></label>
            <label>Description <span className="optional">Optional</span><textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="A short description for viewers" rows="2" maxLength={1000} /></label>
            <label className="file-drop"><input type="file" accept="video/*" onChange={(e) => setFile(e.target.files?.[0] || null)} required /><span className="file-icon"><FileVideo2 size={22} /></span><b>{file ? file.name : 'Choose a video file'}</b><small>{file ? (file.size / 1024 / 1024).toFixed(1) + ' MB' : 'MP4, MOV or other browser-supported video · Up to 200 MB'}</small></label>
            {uploading && <div className="progress-wrap"><div className="progress-label"><span>Uploading securely</span><b>{progress}%</b></div><div className="progress-track"><span style={{ width: progress + '%' }} /></div></div>}
            {error && <div className="inline-error">{error}</div>}
            <Button type="submit" disabled={uploading || !title.trim()}><UploadCloud size={16} />{uploading ? 'Uploading…' : 'Upload video'}</Button>
          </form>
          <div className="upload-note"><LockKeyhole size={14} /> Public playback is disabled after upload. Access is issued only after viewer assignment.</div>
        </section>
        <section className="upload-info">
          <div className="info-icon"><ShieldCheck size={21} /></div>
          <h3>Private by default</h3>
          <p>The portal stores the video reference, not an exposed public playback link. A signed playback token is created only after checking the viewer's assignment.</p>
          <div className="info-rule" /><div className="info-stat"><b>3</b><span>Maximum viewer accounts</span></div><div className="info-stat"><b>10 sec</b><span>Playback heartbeat interval</span></div>
        </section>
      </div>
      <section className="video-library">
        <div className="section-title"><div><h2>Video library</h2><p>{videos.length} video{videos.length === 1 ? '' : 's'} in this portal</p></div></div>
        {videos.length ? <div className="video-list">{videos.map((video) => <VideoAdminCard key={video.id} video={video} viewers={viewers} onAccessSaved={onAccessSaved} onDelete={onDelete} />)}</div> : <EmptyState icon={Film} title="Your library is empty" text="Upload your first video using the form above." />}
      </section>
    </>
  );
}

function VideoAdminCard({ video, viewers, onAccessSaved, onDelete }) {
  const [selected, setSelected] = useState(video.viewerIds || []);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => setSelected(video.viewerIds || []), [video.viewerIds]);
  const toggle = (id) => setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const save = async () => {
    setSaving(true); setMessage('');
    try {
      await onAccessSaved(video.id, selected);
      setMessage('Access saved');
    } catch (error) {
      setMessage(errorText(error));
    } finally { setSaving(false); }
  };
  return (
    <article className="video-admin-card">
      <div className="video-card-main">
        <div className="video-art"><Film size={22} /></div>
        <div className="video-card-copy"><div className="video-title-line"><h3>{video.title}</h3><StatusPill status={video.status} /></div><p>{video.description || 'No description provided.'}</p><div className="video-meta"><span><Clock3 size={13} />{duration(video.duration_seconds)}</span><span>Added {dateOnly(video.created_at)}</span></div></div>
      </div>
      <div className="access-box">
        <div className="access-heading"><div><b>Viewer access</b><small>Choose who can watch this video.</small></div><span>{selected.length}/3</span></div>
        <div className="viewer-checks">{viewers.filter((v) => v.active).map((viewer) => <label key={viewer.id} className="viewer-check"><input type="checkbox" checked={selected.includes(viewer.id)} onChange={() => toggle(viewer.id)} /><span className="fake-check"><Check size={12} /></span><span>{viewer.name}</span></label>)}</div>
        <div className="access-footer"><span className="save-message">{message}</span><Button variant="outline" onClick={save} disabled={saving || video.status !== 'ready'}>{saving ? 'Saving…' : 'Save access'}</Button></div>
      </div>
      <button className="icon-action danger-action" title="Delete video" onClick={() => onDelete(video)}><Trash2 size={16} /></button>
    </article>
  );
}

function ViewersPage({ viewers, onCreated, onToggle, busy }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async (event) => {
    event.preventDefault(); setSaving(true); setError('');
    try {
      await api('/api/admin/viewers', { method: 'POST', body: JSON.stringify({ name, email, password }) });
      setName(''); setEmail(''); setPassword(''); event.target.reset();
      await onCreated();
    } catch (err) { setError(errorText(err)); }
    finally { setSaving(false); }
  };
  const activeCount = viewers.filter((v) => v.active).length;
  return (
    <>
      <PageHeading eyebrow="AUTHORISED PEOPLE" title="Viewers" description="Create individual accounts and control who can access the videos." action={<span className="account-counter"><Users size={15} /> {activeCount} active · {viewers.length}/3 accounts</span>} />
      <div className="viewer-layout">
        <section className="panel viewer-create">
          <div className="panel-heading"><div><h2>Add a viewer</h2><p>Share credentials with that person privately.</p></div><UserPlus size={19} /></div>
          {viewers.length >= 3 ? <div className="limit-state"><ShieldCheck size={20} /><b>Viewer limit reached</b><p>This portal allows three viewer accounts in total. You can deactivate or reactivate existing accounts below.</p></div> :
            <form className="stack-form" onSubmit={submit}>
              <label>Full name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Viewer's name" maxLength={100} required /></label>
              <label>Email address<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" maxLength={254} required /></label>
              <label>Temporary password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 10 characters" minLength={10} maxLength={100} required /></label>
              {error && <div className="inline-error">{error}</div>}
              <Button type="submit" disabled={saving}><Plus size={16} />{saving ? 'Creating…' : 'Create viewer account'}</Button>
            </form>}
          <div className="upload-note"><KeyRound size={14} /> Passwords are stored as secure hashes and cannot be viewed later.</div>
        </section>
        <section className="panel viewer-list-panel">
          <div className="panel-heading"><div><h2>Viewer accounts</h2><p>{activeCount} currently active</p></div><Users size={19} /></div>
          {viewers.length ? <div className="viewer-list">{viewers.map((viewer) => <div className="viewer-row" key={viewer.id}><span className="viewer-avatar">{viewer.name.slice(0, 1).toUpperCase()}</span><div className="viewer-details"><b>{viewer.name}</b><small>{viewer.email}</small><span>{viewer.assigned_videos} assigned videos · {viewer.sessions} sessions</span></div><div className="viewer-row-action"><span className={'account-status ' + (viewer.active ? 'is-active' : 'is-paused')}>{viewer.active ? 'Active' : 'Paused'}</span><button className="text-button" onClick={() => onToggle(viewer)}>{viewer.active ? 'Deactivate' : 'Reactivate'}</button></div></div>)}</div> : <EmptyState icon={Users} title="No viewer accounts yet" text="Create the first individual viewer account." />}
        </section>
      </div>
    </>
  );
}

function Timeline({ segments, durationSeconds }) {
  const durationValue = Number(durationSeconds) || 0;
  return <div className="timeline"><div className="timeline-base" />{segments.map((segment, index) => {
    const left = durationValue ? Math.max(0, segment.start / durationValue * 100) : 0;
    const width = durationValue ? Math.max(0.35, (segment.end - segment.start) / durationValue * 100) : 0;
    return <span key={index} style={{ left: left + '%', width: width + '%' }} />;
  })}</div>;
}

function ReportsPage({ reports, onRefresh, busy }) {
  const [filter, setFilter] = useState('all');
  const visible = reports.filter((row) => filter === 'all' || (filter === 'started' ? row.sessionCount > 0 : row.sessionCount === 0));
  const totalUnique = reports.reduce((sum, row) => sum + row.uniqueWatchedSeconds, 0);
  const viewers = new Set(reports.map((row) => row.viewerId)).size;
  return (
    <>
      <PageHeading eyebrow="VIEWING ANALYTICS" title="Watch reports" description="See the exact portions recorded as watched for every assigned viewer and video." action={<div className="heading-actions"><Button variant="outline" onClick={onRefresh} disabled={busy}><RefreshCw size={15} /> Refresh</Button><Button onClick={() => { window.location.href = '/api/admin/reports.csv'; }}><Download size={15} /> Export CSV</Button></div>} />
      <div className="report-summary"><div><span>Viewer-video assignments</span><b>{reports.length}</b></div><div><span>Unique watched time</span><b>{duration(totalUnique)}</b></div><div><span>Viewers represented</span><b>{viewers}</b></div></div>
      <section className="panel reports-panel">
        <div className="report-toolbar"><div><h2>Viewer activity by video</h2><p>Green segments indicate confirmed playback intervals. Unwatched gaps remain unfilled.</p></div><select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">All assignments</option><option value="started">Started</option><option value="not-started">Not started</option></select></div>
        {visible.length ? <div className="report-list">{visible.map((row) => <article className="report-row" key={row.viewerId + row.videoId}>
          <div className="report-person"><span className="viewer-avatar">{row.viewer.slice(0, 1).toUpperCase()}</span><div><b>{row.viewer}</b><small>{row.email}</small></div></div>
          <div className="report-video"><b>{row.video}</b><Timeline segments={row.segments} durationSeconds={row.durationSeconds} /><div className="timeline-labels"><span>00:00</span><span>{duration(row.durationSeconds)}</span></div></div>
          <div className="report-completion"><b>{row.completionPercent}%</b><small>{duration(row.uniqueWatchedSeconds)} watched</small><small>{row.sessionCount} session{row.sessionCount === 1 ? '' : 's'}</small></div>
          <div className="report-last"><small>LAST ACTIVITY</small><b>{dateTime(row.lastViewed)}</b></div>
        </article>)}</div> : <EmptyState icon={BarChart3} title="No viewing records yet" text="Assign a ready video to a viewer. Their playback activity will appear here." />}
        <div className="legend"><span><i className="legend-watched" /> Confirmed watched</span><span><i className="legend-unwatched" /> Not recorded</span><span>Tracking uses playback heartbeats, not seek position alone.</span></div>
      </section>
      <div className="notice-box report-note"><CircleHelp size={16} /> Viewing analytics are browser-based evidence of playback. They cannot prove that a person was looking at the screen or prevent external screen recording.</div>
    </>
  );
}

function ViewerHome({ user, onLogout }) {
  const [videos, setVideos] = useState([]);
  const [active, setActive] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refresh = async () => {
    setLoading(true); setError('');
    try { const data = await api('/api/videos'); setVideos(data.videos); }
    catch (err) { setError(errorText(err)); }
    finally { setLoading(false); }
  };
  useEffect(() => { refresh(); }, []);
  const openVideo = async (video) => {
    setError('');
    try {
      const session = await api('/api/videos/' + video.id + '/play', { method: 'POST', body: JSON.stringify({}) });
      setActive({ ...session, description: video.description, lastViewed: video.last_viewed });
    } catch (err) { setError(errorText(err)); }
  };
  return (
    <AppShell user={user} nav={[{ id: 'library', label: 'My videos', icon: MonitorPlay }]} active="library" onNavigate={() => setActive(null)} onLogout={onLogout}>
      {active ? <>
        <button className="back-link" onClick={() => setActive(null)}><ArrowLeft size={16} /> Back to my videos</button>
        <PageHeading eyebrow="PRIVATE PLAYBACK" title={active.video.title} description="Your viewing progress is recorded for this video." />
        <div className="viewer-player-panel">
          <CloudflarePlayer playerUrl={active.playerUrl} sessionId={active.sessionId} viewerName={user.name} viewerEmail={user.email} resumeSeconds={active.resumeSeconds} />
          <div className="player-caption"><div><b>{active.video.title}</b><small>Private session · Activity tracking enabled</small></div><span className="tracking-badge"><span /> Tracking active</span></div>
        </div>
        <div className="notice-box"><ShieldCheck size={16} /> This video is assigned to your account. Do not share your login or attempt to redistribute the content.</div>
      </> : <>
        <PageHeading eyebrow="YOUR LIBRARY" title={'Welcome, ' + user.name.split(' ')[0]} description="These are the videos the administrator has assigned to your account." action={<Button variant="outline" onClick={refresh} disabled={loading}><RefreshCw size={15} /> Refresh</Button>} />
        {error && <div className="inline-error">{error}</div>}
        {loading ? <div className="loading-state">Loading your videos…</div> : videos.length ? <div className="viewer-video-grid">{videos.map((video) => {
          const pct = video.duration_seconds ? Math.min(100, Math.round(Number(video.uniqueWatchedSeconds || 0) / Number(video.duration_seconds) * 100)) : 0;
          return <article className="viewer-video-card" key={video.id}><div className="viewer-video-cover"><div className="cover-mark"><Play size={24} fill="currentColor" /></div><span>PRIVATE VIDEO</span></div><div className="viewer-video-body"><h3>{video.title}</h3><p>{video.description || 'Private video assigned to you.'}</p><div className="viewer-progress-label"><span>{pct ? duration(video.uniqueWatchedSeconds) + ' unique watch time' : 'Not watched yet'}</span><span>{pct}%</span></div><div className="progress-track"><span style={{ width: pct + '%' }} /></div><div className="viewer-video-footer"><span><Clock3 size={13} />{duration(video.duration_seconds)}</span><Button onClick={() => openVideo(video)}><Play size={14} fill="currentColor" />{pct >= 100 ? 'Watch again' : pct ? 'Continue' : 'Watch now'}</Button></div></div></article>;
        })}</div> : <EmptyState icon={MonitorPlay} title="No videos assigned yet" text="The administrator has not assigned any videos to your account." />}
      </>}
    </AppShell>
  );
}

function AdminHome({ user, onLogout }) {
  const [page, setPage] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [viewers, setViewers] = useState([]);
  const [videos, setVideos] = useState([]);
  const [reports, setReports] = useState([]);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const refresh = async () => {
    setBusy(true); setError('');
    try {
      const [o, v, media, r] = await Promise.all([
        api('/api/admin/overview'), api('/api/admin/viewers'), api('/api/admin/videos'), api('/api/admin/reports'),
      ]);
      setOverview(o); setViewers(v.viewers); setVideos(media.videos); setReports(r.reports);
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  };
  useEffect(() => { refresh(); }, []);
  const flash = (message) => { setToast(message); window.setTimeout(() => setToast(''), 2800); };
  const saveAccess = async (videoId, userIds) => {
    await api('/api/admin/videos/' + videoId + '/access', { method: 'PUT', body: JSON.stringify({ userIds }) });
    await refresh();
  };
  const deleteVideo = async (video) => {
    if (!window.confirm('Permanently delete "' + video.title + '" from the portal and video storage?')) return;
    try { await api('/api/admin/videos/' + video.id, { method: 'DELETE' }); await refresh(); flash('Video deleted.'); }
    catch (err) { setError(errorText(err)); }
  };
  const toggleViewer = async (viewer) => {
    try {
      await api('/api/admin/viewers/' + viewer.id, { method: 'PATCH', body: JSON.stringify({ active: !viewer.active }) });
      await refresh(); flash(viewer.active ? 'Viewer deactivated.' : 'Viewer reactivated.');
    } catch (err) { setError(errorText(err)); }
  };
  const nav = [
    { id: 'overview', label: 'Overview', icon: Gauge },
    { id: 'videos', label: 'Video library', icon: Film },
    { id: 'viewers', label: 'Viewers', icon: Users },
    { id: 'reports', label: 'Watch reports', icon: BarChart3 },
  ];
  const navigate = (next) => { setPage(next); setError(''); };
  return (
    <AppShell user={user} nav={nav} active={page} onNavigate={navigate} onLogout={onLogout}>
      {error && <div className="global-error"><span>{error}</span><button onClick={() => setError('')}><X size={15} /></button></div>}
      {page === 'overview' && <OverviewPage overview={overview} viewers={viewers} videos={videos} onNavigate={navigate} onRefresh={refresh} busy={busy} />}
      {page === 'videos' && <VideosPage videos={videos} viewers={viewers} onRefresh={refresh} onUploaded={() => { refresh(); flash('Video uploaded. It will appear as ready after processing.'); }} onAccessSaved={saveAccess} onDelete={deleteVideo} busy={busy} />}
      {page === 'viewers' && <ViewersPage viewers={viewers} onCreated={() => { refresh(); flash('Viewer account created.'); }} onToggle={toggleViewer} busy={busy} />}
      {page === 'reports' && <ReportsPage reports={reports} onRefresh={refresh} busy={busy} />}
      {toast && <div className="toast"><CheckCircle2 size={16} />{toast}</div>}
    </AppShell>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  useEffect(() => {
    api('/api/session').then((data) => setUser(data.user)).catch(() => setUser(null)).finally(() => setBooting(false));
  }, []);
  const login = async (email, password) => {
    const data = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    setUser(data.user);
  };
  const logout = async () => {
    try { await api('/api/auth/logout', { method: 'POST', body: JSON.stringify({}) }); }
    finally { setUser(null); }
  };
  if (booting) return <div className="boot-screen"><div className="boot-spinner" /><span>Opening private portal…</span></div>;
  if (!user) return <LoginScreen onLogin={login} />;
  return user.role === 'admin' ? <AdminHome user={user} onLogout={logout} /> : <ViewerHome user={user} onLogout={logout} />;
}
