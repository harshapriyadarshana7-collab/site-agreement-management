/* Site Agreement Management - single page front-end */
(() => {
'use strict';

// ---------------------------------------------------------------- helpers
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const S = { user: null, meta: null, counts: {}, chartRefs: [] };
const TZ = 'Asia/Colombo';

async function api(method, url, body) {
  try { return await window.SAM.request(method, url, body); }
  catch (e) { if (e.status === 401 && S.user) { S.user = null; renderAuth(); } throw e; }
}
function download(fn) { try { fn(); toast('Excel file downloaded', 'ok'); } catch (e) { toast(e.message, 'bad'); } }
const IMG = 'assets/img/process-flow.webp';
const LOGO = 'assets/img/hutch-logo.png';
const HERO = 'assets/img/hero-handshake.jpg';
function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind; el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), 3800);
}
const fmtDate = s => s ? new Date(s.length === 10 ? s + 'T00:00:00' : s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const fmtDT = s => s ? new Date(s).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '';
const initials = n => (n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase();
const hue = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const avatar = (n, size = 34) => `<span class="avatar" style="width:${size}px;height:${size}px;background:hsl(${hue(n)} 55% 45%)">${esc(initials(n))}</span>`;
const todayISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const isAdmin = () => S.user?.dept === 'ADMIN';
const isSAQ = () => S.user?.dept === 'SAQ' || isAdmin();
const isLegal = () => S.user?.dept === 'LEGAL';

// ---------------------------------------------------------------- icons
const P = {
  dash: '<path d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  task: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  pool: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8M12 8v8"/>',
  truck: '<path d="M1 3h15v13H1zM16 8h4l3 3v5h-7"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  sheet: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8M8 9h2"/>',
  flow: '<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="15" width="6" height="6" rx="1"/><path d="M9 6h4a2 2 0 0 1 2 2v7"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0"/>',
  out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  down: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
  board: '<rect x="3" y="3" width="5" height="18" rx="1"/><rect x="10" y="3" width="5" height="12" rx="1"/><rect x="17" y="3" width="4" height="8" rx="1"/>',
  radar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12 19 5"/>',
  doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  fire: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14 0-5.5 3-7 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  building: '<path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6"/>',
};
const ic = (n, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${P[n] || ''}</svg>`;

// ---------------------------------------------------------------- theme + clock
function curTheme() {
  const t = document.documentElement.dataset.theme;
  if (t) return t;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function toggleTheme() {
  const n = curTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = n;
  try { localStorage.setItem('sam-theme', n); } catch (e) {}
  $$('.theme-ic').forEach(el => el.innerHTML = ic(n === 'dark' ? 'sun' : 'moon'));
  if (S.rerenderCharts) S.rerenderCharts();
}
function holidayToday() {
  const t = todayISO();
  return S.meta?.holidays?.find(h => h.date === t);
}
function tickClock() {
  const now = new Date();
  const t = now.toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const d = now.toLocaleDateString('en-GB', { timeZone: TZ, weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
  $$('.clock .t').forEach(el => el.textContent = t);
  $$('.clock .d').forEach(el => el.textContent = d);
  const wd = $$('.clock .wd');
  if (wd.length) {
    const dow = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short' }).format(now);
    const h = holidayToday();
    const txt = h ? `● Holiday · ${h.name}` : (dow === 'Sat' || dow === 'Sun') ? '● Weekend · TAT paused' : '● Working day';
    const col = h || dow === 'Sat' || dow === 'Sun' ? 'var(--warn)' : 'var(--ok)';
    wd.forEach(el => { el.textContent = txt; el.style.color = col; });
  }
}
setInterval(tickClock, 1000);
const clockHTML = () => `<div class="clock" title="Sri Lanka time (Asia/Colombo)"><span class="t">--:--:--</span><span class="d"></span><span class="wd"></span></div>`;

// ---------------------------------------------------------------- shared UI bits
const roleChip = (stage) => {
  const m = S.meta?.stages?.[stage]; if (!m) return '';
  if (stage === 'COMPLETED') return `<span class="chip ok"><span class="d"></span>Completed</span>`;
  if (stage.startsWith('VENDOR')) return `<span class="chip vendor">Vendor · Techno</span>`;
  return ({ LEGAL: '<span class="chip legal">Legal</span>', HANDLER: '<span class="chip brand">SAQ officer</span>',
    RUNNER: '<span class="chip accent">Runner (Yasiru)</span>', SAQ_ANY: '<span class="chip info">SAQ team</span>' })[m.role] || '';
};
const stageChip = t => {
  if (t.status === 'COMPLETED') return `<span class="chip ok"><span class="d"></span>Completed</span>`;
  const cls = t.overdue ? 'bad pulse' : (t.days_left === 0 ? 'warn' : 'brand');
  return `<span class="chip ${cls}"><span class="d"></span>${esc(t.stage_label)}</span>`;
};
// case type (renewal / ownership change) + how the draft is prepared, once known
const caseChips = t => (t.pre_type ? `<span class="chip ${{ RENEWAL: 'vendor', NEW_SITE: 'brand', OWNERSHIP: 'info' }[t.pre_type]}">${{ RENEWAL: 'Renewal', NEW_SITE: 'New site', OWNERSHIP: 'Ownership change' }[t.pre_type]}</span> ` : '')
  + (t.flow ? `<span class="chip ${t.flow === 'LL' ? 'accent' : 'legal'}">${t.flow === 'LL' ? 'Draft by LL' : 'Draft by Legal'}</span>` : '');
function ageBar(t) {
  if (t.status === 'COMPLETED') return `<span class="chip ok">${t.total_age} wd total</span>`;
  const tat = t.stage_tat || 1, a = t.stage_age || 0, pct = Math.min(100, Math.round(a / tat * 100));
  const cls = t.overdue ? 'bad' : pct >= 70 ? 'warn' : '';
  return `<div class="age ${cls}" title="${a} of ${tat} working days used in this stage"><div class="bar"><i style="width:${Math.max(pct, 4)}%"></i></div><span class="n">${a}/${tat}d</span></div>`;
}
function dueTxt(t) {
  if (t.status === 'COMPLETED') return `<span class="muted small">${fmtDate(t.completed_on)}</span>`;
  if (t.overdue) return `<span class="chip bad">${Math.abs(t.days_left)}d overdue</span>`;
  if (t.days_left === 0) return `<span class="chip warn">Due today</span>`;
  return `<span class="small">${fmtDate(t.stage_due_on)}<br><span class="muted">${t.days_left} wd left</span></span>`;
}
function ticketTable(list, opts = {}) {
  if (!list.length) return `<div class="empty">${ic('inbox')}<div>${esc(opts.empty || 'No tickets here yet.')}</div></div>`;
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Site</th><th>Process</th><th>Current stage</th><th>With</th><th>Stage aging</th><th>Total age</th><th>Due</th>${opts.action ? '<th></th>' : ''}</tr></thead><tbody>
  ${list.map(t => `<tr class="click" data-go="#/t/${t.id}">
    <td><div class="site">${esc(t.site_id)} · ${esc(t.site_name)}</div><div class="ref">${esc(t.ref)}${t.revisions ? ` · <span style="color:var(--bad)">${t.revisions}× rejected</span>` : ''}</div></td>
    <td><div class="row wrap" style="gap:4px">${caseChips(t)}</div></td>
    <td>${stageChip(t)}<div style="margin-top:4px">${t.status === 'OPEN' ? roleChip(t.stage) : ''}</div></td>
    <td>${t.handler_name ? `<div class="row" style="gap:8px">${avatar(t.handler_name, 26)}<span class="small">${esc(t.handler_name)}</span></div>` : '<span class="muted small">Unassigned</span>'}</td>
    <td>${ageBar(t)}</td>
    <td><b>${t.total_age}</b> <span class="muted small">wd</span></td>
    <td>${dueTxt(t)}</td>
    ${opts.action ? `<td>${t.stage === 'DRAFT_POOL' && t.can_act ? `<button class="btn primary sm" data-claim="${t.id}">Pick up</button>` : `<button class="btn sm">Open</button>`}</td>` : ''}
  </tr>`).join('')}</tbody></table></div>`;
}
function bindRows(root) {
  $$('[data-go]', root).forEach(el => el.addEventListener('click', e => { if (e.target.closest('button')) return; location.hash = el.dataset.go; }));
  $$('[data-claim]', root).forEach(b => b.addEventListener('click', async e => {
    e.stopPropagation();
    b.disabled = true;
    try { await api('POST', `/api/tickets/${b.dataset.claim}/action`, { action: 'claim' }); toast('Ticket picked up — it is now yours until the end.', 'ok'); location.hash = '#/t/' + b.dataset.claim; }
    catch (er) { toast(er.message, 'bad'); b.disabled = false; }
  }));
}
function modal(html, cls = '') {
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-bg"><div class="modal card ${cls}">${html}</div></div>`;
  const close = () => root.innerHTML = '';
  $('.modal-bg', root).addEventListener('click', e => { if (e.target.classList.contains('modal-bg') || e.target.closest('[data-close]')) close(); });
  return { el: $('.modal', root), close };
}
function showFlowImage() {
  modal(`<div class="card-h"><h3>Process block diagram</h3><button class="btn ghost sm right" data-close>Close</button></div><div class="card-b" style="background:#fff;border-radius:0 0 14px 14px"><img src="${IMG}" style="width:100%;display:block" alt="SAQ and Legal landlord agreement process block diagram"></div>`, 'wide');
}
function confetti() {
  const c = document.createElement('canvas'); c.className = 'confetti'; document.body.appendChild(c);
  const x = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight;
  const cols = ['#14b8a6', '#4f46e5', '#f59e0b', '#ef4444', '#22c55e', '#ec4899'];
  const ps = Array.from({ length: 160 }, () => ({ x: innerWidth / 2, y: innerHeight / 3, vx: (Math.random() - .5) * 16, vy: Math.random() * -14 - 4, s: Math.random() * 6 + 4, c: cols[Math.random() * cols.length | 0], r: Math.random() * 6 }));
  let f = 0;
  (function loop() {
    x.clearRect(0, 0, c.width, c.height);
    ps.forEach(p => { p.vy += .4; p.x += p.vx; p.y += p.vy; p.r += .1; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.restore(); });
    if (++f < 150) requestAnimationFrame(loop); else c.remove();
  })();
}

// ---------------------------------------------------------------- AUTH
function renderAuth(mode = 'login') {
  S.user = null;
  $('#app').innerHTML = `
  <div class="auth">
    <section class="auth-hero">
      <div class="hero-top">
        <div class="brand"><div class="logo-mark"><img src="${LOGO}" alt="HUTCH"></div><div><b style="font-size:15px">SAQ ⇄ Legal</b><div style="font-size:12px;opacity:.75">Landlord agreement desk</div></div></div>
        ${clockHTML().replace('class="clock"', 'class="clock hero-clock"')}
      </div>
      <h1>Site Agreement Management</h1>
      <div class="hero-art"><img src="${HERO}" alt="SAQ and Legal agreeing a site lease beside telecom towers"></div>
    </section>
    <section class="auth-side">
      <div class="auth-top"><button class="iconbtn" id="thm" title="Toggle dark / light"><span class="theme-ic">${ic(curTheme() === 'dark' ? 'sun' : 'moon')}</span></button></div>
      <div class="auth-card">
        <h2 id="auth-title">${mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
        <p class="muted" style="margin:6px 0 0">${mode === 'login' ? 'Sign in with your work email.' : 'Pick your department and register with your email.'}</p>
        <div class="auth-tabs"><button data-m="login" class="${mode === 'login' ? 'on' : ''}">Sign in</button><button data-m="signup" class="${mode === 'signup' ? 'on' : ''}">Sign up</button></div>
        <form id="authf" class="stack">
          ${mode === 'signup' ? `
          <div class="field"><label>Department</label>
            <div class="dept-pick">
              <label><input type="radio" name="dept" value="SAQ" checked><div><b>SAQ</b><div class="small muted">Site acquisition</div></div></label>
              <label><input type="radio" name="dept" value="LEGAL"><div><b>Legal</b><div class="small muted">Drafting & review</div></div></label>
            </div></div>
          <div class="field"><label>Full name</label><input class="input" name="name" required autocomplete="name" placeholder="e.g. Pumuditha Perera"></div>` : ''}
          <div class="field"><label>Email address</label><input class="input" name="email" type="email" required autocomplete="email" placeholder="name@hutchison.lk"></div>
          <div class="field"><label>Password</label><input class="input" name="password" type="password" required autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" minlength="4"></div>
          <div id="autherr"></div>
          <button class="btn primary" style="padding:12px">${mode === 'login' ? 'Sign in' : 'Create account'}</button>
        </form>
        ${window.SAM.backend.mode === 'demo' ? `<div class="banner warn small" style="margin-top:14px">${ic('alert')}<div><b>Demo mode</b> — data stays in this browser until Supabase is connected. Try admin <span class="mono">harshap@hutchison.lk / 1234</span>, or <span class="mono">pumuditha@demo.lk</span>, <span class="mono">yasiru@demo.lk</span> (runner), <span class="mono">legal@demo.lk</span> — password <span class="mono">1234</span>.</div></div>` : ''}
      </div>
    </section>
  </div>`;
  tickClock();
  $('#thm').onclick = toggleTheme;
  $$('.auth-tabs button').forEach(b => b.onclick = () => renderAuth(b.dataset.m));
  $('#authf').onsubmit = async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try {
      const r = await api('POST', mode === 'login' ? '/api/login' : '/api/signup', f);
      S.user = r.user;
      await boot();
    } catch (er) { $('#autherr').innerHTML = `<div class="err">${esc(er.message)}</div>`; }
  };
}

// ---------------------------------------------------------------- SHELL
const NAV = () => [
  ['sec', 'Workspace'],
  ['#/dashboard', 'dash', 'Dashboard'],
  isSAQ() && ['#/new', 'plus', 'New request'],
  ['#/tasks', 'task', 'My action queue', 'action'],
  !isLegal() && ['#/mine', 'inbox', 'My requests', 'mine'],
  ['#/pre', 'undo', 'Renewal & ownership', 'pre'],
  isSAQ() && ['#/pool', 'pool', 'Draft pool', 'pool'],
  isSAQ() && ['#/vendor', 'truck', 'Vendor watch', 'vendor'],
  ['sec', 'Tracking'],
  ['#/tickets', 'board', 'All tickets'],
  ['#/aging', 'clock', 'Aging'],
  ['#/master', 'sheet', 'Master data'],
  ['#/process', 'flow', 'Process map'],
  isAdmin() && ['sec', 'Administration'],
  isAdmin() && ['#/insights', 'chart', 'Insights'],
  isAdmin() && ['#/admin', 'gear', 'Admin settings'],
].filter(Boolean);

function renderShell() {
  const u = S.user;
  $('#app').innerHTML = `
  <div class="shell">
    <aside class="side" id="side">
      <div class="logo"><div class="logo-mark"><img src="${LOGO}" alt="HUTCH"></div><div><b>Site Agreement<br>Management</b><span>SAQ ⇄ Legal</span></div></div>
      <nav class="nav" id="nav"></nav>
      <div class="side-foot">
        <a class="me" href="#/profile">${avatar(u.name)}<div style="min-width:0"><div style="font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(u.name)}</div><div class="small muted">${u.dept === 'ADMIN' ? 'Administrator' : u.dept === 'SAQ' ? 'SAQ' + (u.is_runner ? ' · Runner' : '') : 'Legal (read-only + Legal steps)'}</div></div></a>
        <button class="btn ghost sm" id="logout" style="margin-top:10px;width:100%">${ic('out')} Sign out</button>
      </div>
    </aside>
    <div class="main">
      <header class="topbar">
        <button class="iconbtn hamb" id="hamb">${ic('menu')}</button>
        <div class="title"><h1>Site Agreement Management</h1><div class="sub">Landlord agreement handling · SAQ ⇄ Legal ⇄ Vendor</div></div>
        <div class="right row" style="gap:10px">
          ${window.SAM.backend.mode === 'demo' ? '<span class="chip warn" title="Supabase is not connected yet: data is stored only in this browser">Demo mode</span>' : ''}
          ${clockHTML()}
          <div style="position:relative"><button class="iconbtn" id="bell" title="Activity">${ic('bell')}<span class="dot hidden" id="belldot"></span></button><div id="notif"></div></div>
          <button class="iconbtn" id="thm" title="Toggle dark / light"><span class="theme-ic">${ic(curTheme() === 'dark' ? 'sun' : 'moon')}</span></button>
        </div>
      </header>
      <main class="content" id="page"></main>
    </div>
  </div>`;
  tickClock();
  $('#thm').onclick = toggleTheme;
  $('#logout').onclick = async () => { await api('POST', '/api/logout'); renderAuth(); };
  $('#hamb').onclick = () => $('#side').classList.toggle('open');
  $('#bell').onclick = toggleNotif;
  document.addEventListener('click', e => { if (!e.target.closest('#bell') && !e.target.closest('#notif')) $('#notif') && ($('#notif').innerHTML = ''); });
  renderNav();
}
function renderNav() {
  const cur = '#/' + (location.hash.slice(2).split('/')[0] || 'dashboard');
  $('#nav').innerHTML = NAV().map(n => n[0] === 'sec' ? `<div class="sec">${n[1]}</div>` :
    `<a href="${n[0]}" class="${cur === n[0] ? 'on' : ''}">${ic(n[1])}<span>${n[2]}</span>${n[3] && S.counts[n[3]] ? `<span class="count ${n[3] === 'action' && S.counts.my_overdue ? 'hot' : ''}">${S.counts[n[3]]}</span>` : ''}</a>`).join('');
}
async function refreshCounts() {
  try { const d = await api('GET', '/api/dashboard'); S.counts = d.counts; renderNav(); $('#belldot')?.classList.toggle('hidden', !d.counts.action); return d; } catch (e) { return null; }
}
async function toggleNotif() {
  const box = $('#notif');
  if (box.innerHTML) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="card drop"><div class="card-b"><div class="skeleton"></div></div></div>`;
  const d = await api('GET', '/api/notifications');
  box.innerHTML = `<div class="card drop"><div class="card-h"><h3>Recent activity</h3></div>${d.items.length ? d.items.map(e => `
    <div class="notif" data-go="#/t/${e.ticket_id}"><div class="row" style="gap:8px"><span class="ref">${esc(e.ref)}</span><b class="small">${esc(e.site_id)}</b><span class="right tiny faint">${fmtDT(e.at)}</span></div>
    <div class="small">${esc(e.label)}</div><div class="tiny muted">by ${esc(e.user_name || 'System')}</div></div>`).join('') : '<div class="empty">No activity yet</div>'}</div>`;
  $$('[data-go]', box).forEach(el => el.onclick = () => { location.hash = el.dataset.go; box.innerHTML = ''; });
}

// ---------------------------------------------------------------- ROUTER
const routes = {
  dashboard: pgDashboard, new: pgNew, tasks: () => pgList('action'), mine: () => pgList('mine'), pool: () => pgList('pool'),
  vendor: () => pgList('vendor'), pre: () => pgList('pre'), tickets: pgAll, t: pgTicket, aging: pgAging, master: pgMaster, process: pgProcess,
  insights: pgInsights, admin: pgAdmin, profile: pgProfile,
};
async function route() {
  if (!S.user) return;
  const [name, arg] = location.hash.slice(2).split('/');
  const fn = routes[name] || pgDashboard;
  S.chartRefs.forEach(c => c.destroy()); S.chartRefs = []; S.rerenderCharts = null;
  $('#side')?.classList.remove('open');
  renderNav();
  const pg = $('#page');
  pg.innerHTML = `<div class="stack"><div class="skeleton" style="width:240px;height:22px"></div><div class="skeleton" style="height:120px"></div></div>`;
  window.scrollTo(0, 0);
  try { await fn(pg, arg); } catch (e) { pg.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
  refreshCounts();
}
window.addEventListener('hashchange', route);

// ---------------------------------------------------------------- PAGES
const head = (t, p, right = '') => `<div class="page-head"><div><h2>${t}</h2>${p ? `<p>${p}</p>` : ''}</div><div class="right row wrap">${right}</div></div>`;
const kpi = (lbl, val, icn, col, foot = '', go = '') => `<div class="card kpi ${go ? 'link' : ''}" ${go ? `data-go="${go}"` : ''}><div class="ic" style="background:var(--${col}-soft);color:var(--${col})">${ic(icn)}</div><div class="lbl">${lbl}</div><div class="val">${val}</div><div class="foot">${foot}</div></div>`;

async function pgDashboard(pg) {
  const d = await refreshCounts() || await api('GET', '/api/dashboard');
  const c = d.counts, u = S.user;
  const hr = +new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: 'numeric', hour12: false }).format(new Date());
  const greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const stages = S.meta.stages;
  const maxStage = Math.max(1, ...Object.values(d.by_stage));
  pg.innerHTML = `
    ${head(`${greet}, ${esc(u.name.split(' ')[0])}`, isLegal() ? 'Legal view — you can submit draft / review dates on Legal steps. Everything else is read-only.' : 'Here is where every landlord agreement stands right now.',
      isSAQ() ? `<a class="btn primary" href="#/new">${ic('plus')} New request</a>` : '')}
    ${!d.is_working_day ? `<div class="banner warn">${ic('cal')}<div>Today is not a working day — TAT clocks are paused and resume on the next working day.</div></div>` : ''}
    ${!S.meta.runner_configured && isAdmin() ? `<div class="banner warn">${ic('alert')}<div>No document runner (Yasiru) is set yet. Until you flag one in <a href="#/admin">Admin settings</a>, each ticket's SAQ officer can do the print/collect steps.</div></div>` : ''}
    <div class="kpis">
      ${kpi('Needs my action', c.action, 'task', 'brand', c.my_overdue ? `<span style="color:var(--bad);font-weight:700">${c.my_overdue} overdue</span>` : 'All within TAT', '#/tasks')}
      ${isSAQ() ? kpi('Draft pool', c.pool, 'pool', 'info', 'Drafts waiting for an officer', '#/pool') : kpi('Open tickets', c.open, 'list', 'info', 'Across all sites', '#/tickets')}
      ${kpi('Overdue (all)', c.overdue, 'fire', 'bad', 'Past stage TAT', '#/tickets')}
      ${kpi('With vendor (Techno)', c.vendor, 'truck', 'vendor', 'Handover / LL signing', isSAQ() ? '#/vendor' : '')}
      ${kpi('Renewal & ownership', c.pre, 'undo', 'legal', 'Cases before the agreement', '#/pre')}
      ${kpi('Completed', c.completed, 'check', 'ok', `${c.done_month} this month`, '#/tickets')}
    </div>
    <div class="grid g-dash">
      <div class="stack">
        <div class="card"><div class="card-h">${ic('task', 'width=18')}<h3>My action queue</h3><a class="right small" href="#/tasks">View all →</a></div>${ticketTable(d.action, { empty: 'Nothing waiting on you. Nice.', action: true })}</div>
        ${!isLegal() ? `<div class="card"><div class="card-h">${ic('inbox', 'width=18')}<h3>My requests — oldest first</h3><a class="right small" href="#/mine">View all →</a></div>${ticketTable(d.mine, { empty: 'You have no requests yet. Start with “New request”.' })}</div>` : ''}
      </div>
      <div class="stack">
        <div class="card"><div class="card-h">${ic('flow', 'width=18')}<h3>Pipeline</h3><a class="right small" href="#/process">Map →</a></div><div class="card-b">
          ${Object.keys(d.by_stage).length ? Object.entries(stages).filter(([k]) => d.by_stage[k]).map(([k, s]) => `<div class="hbar"><span class="lb" title="${esc(s.label)}">${esc(s.label)}</span><span class="tr"><i style="width:${d.by_stage[k] / maxStage * 100}%"></i></span><b>${d.by_stage[k]}</b></div>`).join('') : '<div class="muted small">No open tickets.</div>'}
        </div></div>
        <div class="card"><div class="card-h">${ic('radar', 'width=18')}<h3>Renewal radar</h3><span class="chip right">next 180 days</span></div><div class="card-b">
          ${d.expiring.length ? d.expiring.map(x => `<div class="row" style="padding:6px 0;border-bottom:1px dashed var(--line);${x.id ? 'cursor:pointer' : ''}" ${x.id ? `data-go="#/t/${x.id}"` : ''}><div class="grow"><b>${esc(x.site_id)}</b> <span class="small muted">${esc(x.site_name || '')}</span><div class="tiny muted">${esc(x.agreement_id || '')} ends ${fmtDate(x.agr_end)}</div></div><span class="chip ${x.days < 0 ? 'bad' : x.days < 60 ? 'warn' : 'info'}">${x.days < 0 ? 'Expired' : x.days + ' days'}</span>${isSAQ() && !x.has_open ? `<button class="btn sm" data-renew="${esc(x.site_id)}" data-name="${esc(x.site_name)}" title="Open an agreement renewal case">${ic('undo')} Renew</button>` : x.has_open ? '<span class="chip vendor">In progress</span>' : ''}</div>`).join('') : (d.master_count ? '<div class="muted small">No agreements in the master data end in the next 6 months.</div>' : '<div class="muted small">The master data is empty — import the Agreement list on the Master data page.</div>')}
          ${d.expiring_count > 8 ? `<a class="small" href="#/master" style="display:block;margin-top:8px">All ${d.expiring_count} on the Master data page →</a>` : ''}
        </div></div>
        <div class="card"><div class="card-h">${ic('cal', 'width=18')}<h3>Upcoming holidays</h3><span class="small muted right">TAT skips these</span></div><div class="card-b">
          ${d.holidays.map(h => `<div class="row" style="padding:5px 0"><span class="chip">${fmtDate(h.date)}</span><span class="small">${esc(h.name)}</span></div>`).join('') || '<span class="muted small">None configured.</span>'}
        </div></div>
      </div>
    </div>`;
  bindRows(pg);
  $$('.kpi[data-go]', pg).forEach(el => el.onclick = () => location.hash = el.dataset.go);
  $$('[data-renew]', pg).forEach(b => b.onclick = e => { e.stopPropagation(); S.prefill = { type: 'RENEWAL', site_id: b.dataset.renew, site_name: b.dataset.name }; location.hash = '#/new'; });
}

async function pgList(scope) {
  const pg = $('#page');
  const titles = {
    action: ['My action queue', 'Tickets where the next step is yours. Sorted by deadline.'],
    mine: ['My requests', 'Management sheets you submitted and tickets you handle — tracked until handover to Legal.'],
    pool: ['Draft pool', 'Legal has submitted these drafts. Pick one up — you will handle it until the end of the process.'],
    vendor: ['Vendor watch · Techno', 'Agreements with the vendor for landlord signature. Log follow-ups and move them on when signed.'],
    pre: ['Renewal & ownership change', 'Cases before the agreement process: LL offer & negotiation, document collection and the datasheet. Once the datasheet is created they move into the agreement process.'],
  };
  const d = await api('GET', `/api/tickets?scope=${scope}`);
  let list = d.tickets;
  if (scope === 'action') list.sort((a, b) => (a.days_left ?? 99) - (b.days_left ?? 99));
  pg.innerHTML = head(titles[scope][0], titles[scope][1], `<div class="search">${ic('search')}<input class="input" id="q" placeholder="Search site ID, name, ref…"></div>`) +
    (scope === 'pre' && isSAQ() ? `<div class="row" style="margin-bottom:14px;gap:8px"><button class="btn primary" data-newcase="RENEWAL">${ic('plus')} New agreement renewal</button><button class="btn" data-newcase="OWNERSHIP">${ic('plus')} New ownership change</button></div>` : '') +
    (scope === 'vendor' ? `<div class="banner">${ic('truck')}<div>Techno has no login. The SAQ officer on each ticket records the handover, adds follow-up notes, and confirms when the landlord has signed (TAT 14 working days).</div></div>` : '') +
    `<div class="card" id="lst">${ticketTable(list, { action: true, empty: scope === 'pool' ? 'The pool is empty — no drafts waiting.' : 'Nothing here.' })}</div>`;
  bindRows(pg);
  $$('[data-newcase]', pg).forEach(b => b.onclick = () => { S.prefill = { type: b.dataset.newcase }; location.hash = '#/new'; });
  $('#q').oninput = e => {
    const q = e.target.value.trim().toUpperCase();
    $('#lst').innerHTML = ticketTable(list.filter(t => !q || (t.site_id + t.site_name + t.ref).toUpperCase().includes(q)), { action: true });
    bindRows($('#lst'));
  };
}

async function pgAll(pg) {
  const d = await api('GET', '/api/tickets?scope=all');
  let view = 'board', filter = 'open';
  try { view = localStorage.getItem('sam-view') || 'board'; } catch (e) {}
  const draw = () => {
    const q = ($('#q')?.value || '').trim().toUpperCase();
    let list = d.tickets.filter(t => (filter === 'all' || (filter === 'open' ? t.status === 'OPEN' : filter === 'overdue' ? t.overdue : t.status === 'COMPLETED')) && (!q || (t.site_id + t.site_name + t.ref).toUpperCase().includes(q)));
    const box = $('#allbox');
    if (view === 'list') { box.innerHTML = `<div class="card">${ticketTable(list)}</div>`; }
    else {
      const order = Object.keys(S.meta.stages).filter(k => filter === 'completed' || filter === 'all' || k !== 'COMPLETED');
      const cols = order.map(k => [k, list.filter(t => t.stage === k)]).filter(([k, l]) => l.length || ['LEGAL_DRAFT', 'DRAFT_POOL', 'LL_CONFIRM', 'COLLECT_PRINTED', 'VENDOR_SIGNING', 'LEGAL_HANDOVER'].includes(k));
      box.innerHTML = `<div class="board">${cols.map(([k, l]) => `<div class="col"><div class="col-h">${esc(S.meta.stages[k].label)}<span class="n">${l.length}</span></div>
        <div style="margin:-4px 0 8px 4px">${k === 'COMPLETED' ? '' : roleChip(k)}</div>
        ${l.map(t => `<div class="tcard ${t.overdue ? 'over' : ''}" data-go="#/t/${t.id}"><div class="row"><b>${esc(t.site_id)}</b><span class="ref right">${esc(t.ref)}</span></div><div class="small muted" style="margin:2px 0 8px">${esc(t.site_name)}</div>${ageBar(t)}<div class="row tiny muted" style="margin-top:8px">${t.handler_name ? avatar(t.handler_name, 20) + esc(t.handler_name) : 'Unassigned'}<span class="right">${t.total_age} wd total</span></div></div>`).join('') || '<div class="tiny faint" style="padding:8px">—</div>'}</div>`).join('')}</div>`;
    }
    bindRows(box);
  };
  pg.innerHTML = head('All tickets', 'Every landlord agreement ticket. Everyone can view; only the right person can act on each step.',
    `<div class="search">${ic('search')}<input class="input" id="q" placeholder="Search…"></div>
     <div class="seg" id="flt">${['open', 'overdue', 'completed', 'all'].map(f => `<button data-f="${f}" class="${f === filter ? 'on' : ''}">${f[0].toUpperCase() + f.slice(1)}</button>`).join('')}</div>
     <div class="seg" id="vw"><button data-v="board" class="${view === 'board' ? 'on' : ''}">Board</button><button data-v="list" class="${view === 'list' ? 'on' : ''}">List</button></div>`) + `<div id="allbox"></div>`;
  $('#q').oninput = draw;
  $$('#flt button').forEach(b => b.onclick = () => { filter = b.dataset.f; $$('#flt button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
  $$('#vw button').forEach(b => b.onclick = () => { view = b.dataset.v; try { localStorage.setItem('sam-view', view); } catch (e) {} $$('#vw button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
  draw();
}

// ---------- New request
// ---------- Site fields with master-data autofill (Site ID <-> Site Name)
const STATUSES = ['On Air', 'Upcoming', 'STR retain', 'Vacating', 'Tower Vacating', 'Switched off', 'Dummy (Billing)', 'Removed'];
function siteFields(pre = {}) {
  return `<div class="field"><label>Site ID *</label><input class="input mono" name="site_id" required autocomplete="off" list="dl-site-id" placeholder="Type a Site ID, e.g. COL029" style="text-transform:uppercase" value="${esc(pre.site_id || '')}"><datalist id="dl-site-id"></datalist></div>
    <div class="field"><label>Site name *</label><input class="input" name="site_name" required autocomplete="off" list="dl-site-name" placeholder="…or type the Site Name" value="${esc(pre.site_name || '')}"><datalist id="dl-site-name"></datalist></div>
    <div class="full" id="siteinfo"></div>`;
}
const mdRow = (k, v) => v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : '';
function masterCard(main, subs, title = 'Existing master data') {
  if (!main) return '';
  const days = main.agr_end ? Math.round((new Date(main.agr_end) - new Date(todayISO())) / 864e5) : null;
  return `<div class="card" style="box-shadow:none;background:var(--panel2)"><div class="card-h">${ic('sheet', 'width=18')}<h3>${title}</h3>
      ${days == null ? '<span class="chip right">No agreement yet</span>' : `<span class="chip right ${days < 0 ? 'bad' : days < 180 ? 'warn' : 'ok'}">${days < 0 ? 'Expired ' + Math.abs(days) + ' days ago' : days + ' days left'}</span>`}</div>
    <div class="card-b"><dl class="kv">${mdRow('Agreement ID', main.agreement_id)}${mdRow('Tower owner', main.party)}${mdRow('Land owner', main.land_owner)}${mdRow('Site address', main.site_address)}${mdRow('Site status', main.site_status)}${mdRow('Type', main.type)}
      <dt>Current agreement</dt><dd>${main.agr_start ? `${fmtDate(main.agr_start)} → ${fmtDate(main.agr_end)} <span class="muted small">(${esc(main.start_quarter || '')} → ${esc(main.end_quarter || '')})</span>` : '<span class="muted">—</span>'}</dd>
      ${subs && subs.length ? `<dt>Sub agreements</dt><dd>${subs.map(s => `<div class="small">${esc(s.agreement_id || '')} · ${esc(s.party || '')} · ends ${fmtDate(s.agr_end)}</div>`).join('')}</dd>` : ''}</dl></div></div>`;
}
function bindSite(form) {
  if (!form || !form.site_id) return;
  const idIn = form.site_id, nameIn = form.site_name, box = $('#siteinfo', form);
  let timer = null;
  const suggest = async (inp, field, dl) => {
    const { items } = await api('GET', `/api/site-suggest?field=${field}&q=${encodeURIComponent(inp.value)}`);
    $('#' + dl).innerHTML = items.map(i => field === 'id' ? `<option value="${esc(i.site_id)}">${esc(i.site_name || '')}</option>` : `<option value="${esc(i.site_name || '')}">${esc(i.site_id)}</option>`).join('');
  };
  const show = r => {
    const warn = r.open_ticket ? `<div class="banner warn" style="margin:0 0 10px">${ic('alert')}<div>This site already has an open ticket: <a href="#/t/${r.open_ticket.id}">${esc(r.open_ticket.ref)}</a>.</div></div>` : '';
    if (r.main) { box.innerHTML = warn + masterCard(r.main, r.subs, 'Found in master data — existing details'); return; }
    if (r.matches && r.matches.length > 1) {
      box.innerHTML = `<div class="banner" style="margin:0">${ic('alert')}<div>${r.matches.length} sites use this name — pick one: ${r.matches.map(m => `<button type="button" class="btn sm" data-pick="${esc(m.site_id)}">${esc(m.site_id)}</button>`).join(' ')}</div></div>`;
      $$('[data-pick]', box).forEach(b => b.onclick = () => { idIn.value = b.dataset.pick; lookup('id'); });
      return;
    }
    if (idIn.value.trim().length < 6) { box.innerHTML = warn; return; }   // still typing a Site ID
    if ($('[name=party]', box)) return;                                     // keep what was typed in the new-site fields
    box.innerHTML = warn + `<div class="card" style="box-shadow:none;background:var(--panel2)"><div class="card-h">${ic('plus', 'width=18')}<h3>New site — not in the master data</h3><span class="chip right info">added to master on completion</span></div>
      <div class="card-b form-grid">
        <div class="field"><label>Tower owner</label><input class="input" name="party" placeholder="e.g. Hutch"></div>
        <div class="field"><label>Land owner</label><input class="input" name="land_owner" placeholder="e.g. Private"></div>
        <div class="field full"><label>Site address</label><input class="input" name="site_address"></div>
        <div class="field"><label>Site status</label><select class="input" name="site_status"><option value="">—</option>${STATUSES.map(s => `<option>${s}</option>`).join('')}</select></div>
        <div class="field"><label>Type</label><select class="input" name="type"><option value="">—</option><option>Own</option><option>Sharing</option></select></div>
      </div></div>`;
  };
  const lookup = async by => {
    const v = by === 'id' ? idIn.value.trim() : nameIn.value.trim(); if (!v) { show({}); return; }
    const r = await api('GET', `/api/site?${by === 'id' ? 'id' : 'name'}=${encodeURIComponent(v)}`);
    if (r.main) { if (by === 'id') nameIn.value = r.main.site_name || nameIn.value; else idIn.value = r.main.site_id; }
    if (by === 'name' && !r.main && !(r.matches || []).length) { if (idIn.value.trim()) return lookup('id'); box.innerHTML = ''; return; }
    show(r);
  };
  idIn.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { suggest(idIn, 'id', 'dl-site-id'); lookup('id'); }, 200); });
  nameIn.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { suggest(nameIn, 'name', 'dl-site-name'); lookup('name'); }, 200); });
  if (idIn.value) lookup('id'); else if (nameIn.value) lookup('name');
}

async function pgNew(pg) {
  if (!isSAQ()) { pg.innerHTML = `<div class="err">Only SAQ officers can submit management sheets.</div>`; return; }
  const pre = S.prefill || {}; S.prefill = null;
  let flow = pre.type || null;
  const isCase = () => ['RENEWAL', 'OWNERSHIP', 'NEW_SITE'].includes(flow);
  const draw = () => {
    pg.innerHTML = head('New request', 'Step 1: pick the type of request. Step 2: fill in the details. Site details cannot be changed after submission.') + `
    <div class="small muted" style="font-weight:700;margin:0 0 8px">Before the agreement — offer, documents, datasheet PDF & management approval</div>
    <div class="choice choice3" style="margin-bottom:18px">
      <button data-f="RENEWAL" class="${flow === 'RENEWAL' ? 'on' : ''}"><div class="num" style="background:var(--vendor)">${ic('undo')}</div><h3>Agreement Renewal</h3><div class="muted small">Renew an existing site agreement. <b>Responsible: Chamika & Pumuditha</b></div>
        <ol><li>Contact LL & make the initial offer (consent letter)</li><li>LL accepts — or rejects → negotiate → finalize</li><li>DOC runner collects documents</li><li>Datasheet PDF (auto-filled) → management approval</li><li>Approved → agreement process starts</li></ol></button>
      <button data-f="NEW_SITE" class="${flow === 'NEW_SITE' ? 'on' : ''}"><div class="num" style="background:var(--brand)">${ic('plus')}</div><h3>New Site</h3><div class="muted small">A new site agreement with a landlord. <b>Responsible: Tharaka & Pumuditha</b></div>
        <ol><li>Contact LL & make the initial offer</li><li>LL accepts — or rejects → negotiate → finalize</li><li>DOC runner collects documents</li><li>Datasheet PDF → management approval</li><li>Approved → agreement process starts</li></ol></button>
      <button data-f="OWNERSHIP" class="${flow === 'OWNERSHIP' ? 'on' : ''}"><div class="num" style="background:var(--legal)">${ic('user')}</div><h3>Ownership Change</h3><div class="muted small">The landlord sent a termination notice (new owner).</div>
        <ol><li>LL termination notice → proceed with existing terms</li><li>DOC runner collects documents</li><li>New LL demands rent revision → negotiate</li><li>Datasheet PDF → management approval</li><li>Approved → agreement process starts</li></ol></button>
    </div>
    <div class="small muted" style="font-weight:700;margin:0 0 8px">Agreement process — management sheet ready</div>
    <div class="choice" style="margin-bottom:18px">
      <button data-f="LEGAL" class="${flow === 'LEGAL' ? 'on' : ''}"><div class="num">1</div><h3>Draft done by Legal</h3><div class="muted small">Legal drafts from your management sheet.</div>
        <ol><li>Send management sheet to Legal (24 h)</li><li>Legal creates draft (3 wd)</li><li>Draft pool → SAQ officer picks up</li><li>LL confirmation (10 wd) — rejection returns to Legal</li><li>Print → collect → sign → hand over to Legal</li></ol></button>
      <button data-f="LL" class="${flow === 'LL' ? 'on' : ''}"><div class="num">2</div><h3>Draft done by LL (Landlord)</h3><div class="muted small">Landlord provides the draft; Legal reviews it.</div>
        <ol><li>Get LL draft and pass to Legal</li><li>Legal reviews</li><li>SAQ passes reviewed draft back to LL</li><li>LL prints & reviews</li><li>Collect → sign → hand over to Legal</li></ol></button>
    </div>
    ${isCase() ? `<div class="card"><div class="card-h">${ic('doc', 'width=18')}<h3>${{ RENEWAL: 'Agreement renewal', NEW_SITE: 'New site', OWNERSHIP: 'Ownership change' }[flow]} — open case</h3></div><form class="card-b" id="cf">
      <div class="form-grid">
        ${siteFields(pre)}
        <div class="field"><label>${flow === 'OWNERSHIP' ? 'Termination notice received date' : 'Date LL was contacted'} *</label><input class="input" type="date" name="opened_on" required value="${todayISO()}" max="${todayISO()}"></div>
        <div class="field"><label>Handled by</label><div class="input" style="background:var(--bg2)">${esc(S.user.name)} (until the end of the process)</div></div>
        <div class="field full"><label>Remarks (optional)</label><textarea class="input" name="remarks" placeholder="${flow === 'RENEWAL' ? 'Current agreement end date, offer details…' : 'New owner, notice details…'}"></textarea></div>
      </div>
      <div class="banner" style="margin:16px 0 0">${ic('clock')}<div>Agreement dates and monthly rent are entered at the <b>datasheet</b> step, which then sends the management sheet to Legal.</div></div>
      <div id="nerr" style="margin-top:12px"></div>
      <div class="row" style="margin-top:16px"><button class="btn primary right">${ic('check')} Open case</button></div>
    </form></div>` : flow ? `<div class="card"><div class="card-h">${ic('doc', 'width=18')}<h3>Management sheet — ${flow === 'LEGAL' ? 'Draft done by Legal' : 'Draft done by LL'}</h3></div><form class="card-b" id="nf">
      <div class="form-grid">
        ${siteFields(pre)}
        <div class="field"><label>New agreement start date <span class="faint">(optional now)</span></label><input class="input" type="date" name="agr_start"></div>
        <div class="field"><label>New agreement end date <span class="faint">(optional now)</span></label><input class="input" type="date" name="agr_end"></div>
        <div class="field"><label>${flow === 'LEGAL' ? 'Management sheet received date' : 'LL draft received date'} *</label><input class="input" type="date" name="received_on" required value="${todayISO()}" max="${todayISO()}"><span class="tiny muted">${flow === 'LEGAL' ? 'Must reach Legal within 24 h (1 working day) of this date.' : 'Date SAQ received the landlord draft.'}</span></div>
        <div class="field"><label>Agreement term</label><div class="input" id="term" style="background:var(--bg2)">—</div></div>
        <div class="field full"><label>Remarks (optional)</label><textarea class="input" name="remarks" placeholder="Anything Legal should know…"></textarea></div>
      </div>
      <div class="banner" id="preview" style="margin:16px 0 0">${ic('clock')}<div>Calculating TAT…</div></div>
      <div id="nerr" style="margin-top:12px"></div>
      <div class="row" style="margin-top:16px"><span class="small muted">Site details are locked once submitted. The new agreement dates can be added later on the ticket, and are written to the master data when the ticket is completed.</span><button class="btn primary right">${ic('check')} Submit request</button></div>
    </form></div>` : `<div class="empty card">${ic('flow')}<div>Pick a process type above to continue.</div></div>`}`;
    $$('.choice button', pg).forEach(b => b.onclick = () => { flow = b.dataset.f; draw(); });
    if (!flow) return;
    bindSite($('#cf') || $('#nf'));
    if (isCase()) {
      const cf = $('#cf');
      cf.onsubmit = async e => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(cf)); body.type = flow;
        const btn = $('button.primary', cf); btn.disabled = true;
        try { const r = await api('POST', '/api/cases', body); toast(`${r.ticket.ref} opened for ${r.ticket.site_id}`, 'ok'); location.hash = '#/t/' + r.ticket.id; }
        catch (er) { $('#nerr').innerHTML = `<div class="err">${esc(er.message)}</div>`; btn.disabled = false; }
      };
      return;
    }
    const f = $('#nf');
    const upd = async () => {
      const s = f.agr_start.value, e = f.agr_end.value;
      if (s && e) { const m = Math.round((new Date(e) - new Date(s)) / (864e5 * 30.44)); $('#term').textContent = m > 0 ? `${Math.floor(m / 12)} yr ${m % 12} mo` : 'End must be after start'; }
      const first = flow === 'LEGAL' ? 'LEGAL_DRAFT' : 'LL_DRAFT_TO_LEGAL';
      const tat = S.meta.stages[first].tat;
      try {
        const r = await api('GET', `/api/workdays?from=${todayISO()}&n=${tat}`);
        const r2 = await api('GET', `/api/workdays?from=${f.received_on.value || todayISO()}&n=1`);
        const late = todayISO() > r2.due;
        $('#preview').innerHTML = `${ic('clock')}<div>${flow === 'LEGAL' ? `Legal must submit the draft by <b>${fmtDate(r.due)}</b> (${tat} working days, holidays excluded).` : `Pass the LL draft to Legal by <b>${fmtDate(r.due)}</b>.`} ${late && flow === 'LEGAL' ? `<br><span style="color:var(--bad)">⚠ The management sheet was received over 24 h ago (due ${fmtDate(r2.due)}). This will be recorded as late.</span>` : ''}</div>`;
      } catch (e) {}
    };
    ['agr_start', 'agr_end', 'received_on'].forEach(n => f[n].onchange = upd);
    upd();
    f.onsubmit = async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(f)); body.flow = flow;
      const btn = $('button.primary', f); btn.disabled = true;
      try { const r = await api('POST', '/api/tickets', body); toast(`${r.ticket.ref} created for ${r.ticket.site_id}`, 'ok'); location.hash = '#/t/' + r.ticket.id; }
      catch (er) { $('#nerr').innerHTML = `<div class="err">${esc(er.message)}</div>`; btn.disabled = false; }
    };
  };
  draw();
}

// ---------- Ticket detail
async function pgTicket(pg, id) {
  const { ticket: t } = await api('GET', `/api/tickets/${id}`);
  const st = S.meta.stages;
  const doneStages = new Set(t.runs.filter(r => r.ended_on).map(r => r.stage));
  const pathLabel = { MGMT_SHEET: 'Mgmt sheet', SIGNING: t.sign_route === 'DIRECT' ? 'Direct LL sign' : t.sign_route === 'VENDOR' ? 'Vendor → LL sign' : 'Signing' };
  const signingStages = ['VENDOR_HANDOVER', 'VENDOR_SIGNING', 'COLLECT_SIGNED', 'DIRECT_SIGN'];
  const steps = t.path.map(p => {
    const label = pathLabel[p] || st[p]?.label || p;
    let cls = '';
    if (p === 'SIGNING') { cls = signingStages.includes(t.stage) ? 'cur' : (t.sign_route && !signingStages.includes(t.stage) && (t.stage === 'LEGAL_HANDOVER' || t.status === 'COMPLETED')) ? 'done' : ''; }
    else if (p === 'COMPLETED') cls = t.status === 'COMPLETED' ? 'done' : '';
    else if (p === t.stage) cls = 'cur';
    else if (doneStages.has(p)) cls = 'done';
    if (cls === 'done' && p !== 'MGMT_SHEET' && p !== 'SIGNING' && p !== 'COMPLETED') {
      const idx = t.path.indexOf(p), curIdx = t.path.indexOf(signingStages.includes(t.stage) ? 'SIGNING' : t.stage);
      if (curIdx !== -1 && idx > curIdx) cls = ''; // looped back after rejection
    }
    return `<div class="step ${cls}"><div class="b">${cls === 'done' ? ic('check') : t.path.indexOf(p) + 1}</div><div class="l">${esc(label)}</div></div>`;
  }).join('');
  const pct = t.stage_tat ? Math.min(100, Math.round(t.stage_age / t.stage_tat * 100)) : 100;
  const ringCol = t.overdue ? 'var(--bad)' : pct >= 70 ? 'var(--warn)' : 'var(--ok)';
  const canComment = isAdmin() || S.user.dept === 'SAQ' || t.actions.length;
  pg.innerHTML = `
    <div class="row wrap" style="margin-bottom:14px"><a class="btn ghost sm" href="javascript:history.back()">${ic('back')} Back</a></div>
    <div class="page-head"><div><div class="row" style="gap:8px"><span class="ref">${esc(t.ref)}</span>${caseChips(t)}${t.revisions ? `<span class="chip bad">${t.revisions}× LL rejected</span>` : ''}</div>
      <h2 style="margin-top:6px">${esc(t.site_id)} · ${esc(t.site_name)}</h2><p>${t.status === 'COMPLETED' ? `Completed on ${fmtDate(t.completed_on)} in <b>${t.total_age}</b> working days.` : `Open for <b>${t.total_age}</b> working days (${t.calendar_age} calendar days).`}</p></div>
      <div class="right row">${stageChip(t)}</div></div>
    <div class="card" style="margin-bottom:16px"><div class="card-b"><div class="stepper">${steps}</div>${revertBar(t)}</div></div>
    <div class="grid g-dash">
      <div class="stack">
        ${t.status === 'OPEN' ? `<div class="card"><div class="card-h">${ic('clock', 'width=18')}<h3>Current stage</h3><span class="right">${roleChip(t.stage)}</span></div><div class="card-b">
          <div class="row wrap" style="gap:22px;align-items:flex-start">
            <div class="ring" style="--p:${pct};--c:${ringCol}"><div><div><b>${t.stage_age}</b><span>of ${t.stage_tat} wd</span></div></div></div>
            <div class="grow" style="min-width:240px">
              <h3 style="font-size:18px">${esc(t.stage_label)}</h3>
              <p class="muted" style="margin:6px 0 12px">${esc(t.stage_hint)}</p>
              <dl class="kv"><dt>Stage started</dt><dd>${fmtDate(t.stage_started_on)}</dd><dt>Due (TAT ${t.stage_tat} wd)</dt><dd>${fmtDate(t.stage_due_on)} ${t.overdue ? `<span class="chip bad">${Math.abs(t.days_left)} wd overdue</span>` : t.days_left === 0 ? '<span class="chip warn">today</span>' : `<span class="chip ok">${t.days_left} wd left</span>`}</dd>
              <dt>Handling officer</dt><dd>${t.handler_name ? esc(t.handler_name) : '<span class="muted">Not yet picked from pool</span>'}</dd>${t.vendor ? `<dt>Vendor</dt><dd>${esc(t.vendor)}</dd>` : ''}</dl>
            </div>
          </div>
          ${t.actions.length ? `<form id="actf" style="margin-top:18px;padding-top:16px;border-top:1px solid var(--line)">
            ${t.stage === 'PRE_DATASHEET' ? `<div id="dsbox" style="margin-bottom:14px"><div class="skeleton" style="height:120px"></div></div>` : ''}
            ${t.stage === 'PRE_APPROVAL' && t.datasheet ? `<div class="banner" style="margin:0 0 14px">${ic('doc')}<div>Send the datasheet PDF to management by email, then record the outcome here. <button type="button" class="btn sm" data-dspdf>${ic('down')} Datasheet PDF</button></div></div>` : ''}
            ${t.stage === 'LG_STAMP_SIGN' ? `<div class="kv" style="margin-bottom:14px"><dt>Stamp duty (Finance)</dt><dd>${t.stamp_on ? `<span class="chip ok">received ${fmtDate(t.stamp_on)}</span>` : '<span class="chip warn">pending</span>'}</dd>
              <dt>Hutch signature</dt><dd>${t.sign_on ? `<span class="chip ok">collected ${fmtDate(t.sign_on)}</span>` : '<span class="chip warn">pending</span>'}</dd></div>` : ''}
            <div class="form-grid"><div class="field"><label>${t.stage === 'LEGAL_DRAFT' ? 'Draft submitted date' : t.stage === 'LEGAL_REVIEW' ? 'Review completed date' : t.stage === 'PRE_DATASHEET' ? 'Datasheet date' : 'Date completed'}</label><input class="input" type="date" name="date" value="${todayISO()}" max="${todayISO()}" min="${t.stage_started_on}"></div>
            <div class="field"><label>Remarks <span class="faint">(required when rejecting)</span></label><input class="input" name="note" placeholder="Optional note…"></div></div>
            <div id="aerr" style="margin-top:10px"></div>
            <div class="row wrap" style="margin-top:14px;gap:8px">${t.actions.map(a => `<button type="button" class="btn ${a.style}" data-act="${a.key}" data-note="${a.needs_note ? 1 : 0}">${a.style === 'danger' ? ic('alert') : ic('check')} ${esc(a.label)}</button>`).join('')}</div>
          </form>` : `<div class="banner" style="margin:16px 0 0">${ic('user')}<div>${waitingOn(t)}</div></div>`}
        </div></div>` : `<div class="card"><div class="card-b row" style="gap:16px"><div class="ring" style="--p:100;--c:var(--ok)"><div><div><b>${t.total_age}</b><span>working days</span></div></div></div><div><h3 style="font-size:18px">Completed — registered and the LL's copy sent</h3><p class="muted">The new agreement dates are now in the <a href="#/master">master data</a>.</p></div></div></div>`}
        <div class="card"><div class="card-h">${ic('list', 'width=18')}<h3>Stage history & TAT</h3></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Stage</th><th>Started</th><th>Due</th><th>Ended</th><th>Took</th><th>Result</th><th>By</th><th></th></tr></thead><tbody>
          ${t.runs.map(r => `<tr><td><b class="small">${esc(r.label)}</b></td><td class="small">${fmtDate(r.started_on)}</td><td class="small">${fmtDate(r.due_on)}</td><td class="small">${r.ended_on ? fmtDate(r.ended_on) : '<span class="chip info">in progress</span>'}</td><td><b>${r.live_elapsed ?? '—'}</b><span class="muted small">/${r.tat} wd</span></td>
          <td>${r.ended_on ? (r.on_time ? '<span class="chip ok">On time</span>' : '<span class="chip bad">Late</span>') : ''} ${/reject/.test(r.outcome || '') ? '<span class="chip bad">Rejected</span>' : ''}</td><td class="small">${esc(r.actor_name || '')}</td><td>${t.revert && t.revert.can && t.revert.run_id === r.id ? `<button class="btn sm" data-revert title="Undo this step">${ic('undo')} Revert</button>` : ''}</td></tr>`).join('')}
        </tbody></table></div></div>
      </div>
      <div class="stack">
        <div class="card"><div class="card-h">${ic('doc', 'width=18')}<h3>Agreement details</h3><span class="chip right" title="Ticket details are locked after submission">🔒 Locked</span></div><div class="card-b">
          <dl class="kv"><dt>Site ID</dt><dd class="mono">${esc(t.site_id)}</dd><dt>Site name</dt><dd>${esc(t.site_name)}</dd><dt>Case type</dt><dd>${esc(t.case_label)}${t.responsible ? `<div class="tiny muted">Responsible: ${esc(t.responsible)}</div>` : ''}</dd>
          ${t.datasheet ? `<dt>Datasheet</dt><dd><button class="btn sm" data-dspdf>${ic('down')} Download datasheet PDF</button></dd>` : ''}
          <dt>New agreement</dt><dd>${t.agr_start ? `${fmtDate(t.agr_start)} → ${fmtDate(t.agr_end)}` : `<span class="${t.status === 'OPEN' ? 'chip warn' : 'muted'}">${t.in_pre ? 'Entered at the datasheet step' : 'Not entered yet — needed before completion'}</span>`}
            ${t.can_set_dates ? `<div><button class="btn sm" id="setdates" style="margin-top:6px">${ic('cal')} ${t.agr_start ? 'Change' : 'Set'} new agreement dates</button></div>` : ''}</dd>
          ${t.monthly_rent != null ? `<dt>Monthly rent</dt><dd>LKR ${Number(t.monthly_rent).toLocaleString('en-LK', { minimumFractionDigits: 2 })}</dd>` : ''}
          <dt>${t.pre_type === 'RENEWAL' ? 'LL contacted' : t.pre_type === 'OWNERSHIP' ? 'Termination notice' : t.flow === 'LEGAL' ? 'Mgmt sheet received' : 'LL draft received'}</dt><dd>${fmtDate(t.received_on)}</dd>
          ${t.datasheet_on ? `<dt>Datasheet / mgmt sheet</dt><dd>${fmtDate(t.datasheet_on)}</dd>` : ''}<dt>Requested by</dt><dd>${esc(t.created_by_name)}</dd><dt>Signing route</dt><dd>${t.sign_route === 'VENDOR' ? 'Via vendor (Techno)' : t.sign_route === 'DIRECT' ? 'Directly with LL' : '—'}</dd>
          ${t.remarks ? `<dt>Remarks</dt><dd style="white-space:pre-wrap">${esc(t.remarks)}</dd>` : ''}</dl>
          ${isAdmin() && t.status === 'OPEN' && t.handler_id ? `<button class="btn sm" id="reasg" style="margin-top:14px">${ic('user')} Reassign officer</button>` : ''}
          ${t.master_main ? `<div style="margin-top:14px">${masterCard(t.master_main, t.master_subs, t.status === 'COMPLETED' ? 'Master data (after this ticket)' : 'Current agreement — master data')}</div>`
            : `<div class="banner" style="margin:14px 0 0">${ic('plus')}<div>New site — it is added to the master data when this ticket is completed.</div></div>`}
        </div></div>
        <div class="card"><div class="card-h">${ic('bell', 'width=18')}<h3>Activity</h3></div><div class="card-b">
          ${canComment && t.status === 'OPEN' ? `<form id="cmf" class="row" style="margin-bottom:16px"><input class="input" name="note" placeholder="${t.stage.startsWith('VENDOR') ? 'Log a vendor follow-up…' : 'Add a note…'}"><button class="btn sm">Add</button></form>` : ''}
          <div class="timeline">${t.events.map(e => `<div class="tl ${/reject/i.test(e.label) ? 'bad' : e.kind === 'revert' ? 'revert' : e.kind === 'comment' ? 'note' : e.kind === 'followup' ? 'vendor' : ''}"><div class="h small">${esc(e.label)}</div><div class="m">${esc(e.user_name || 'System')} · ${fmtDT(e.at)}${e.action_date ? ` · dated ${fmtDate(e.action_date)}` : ''}</div>${e.note ? `<div class="note-b">${esc(e.note)}</div>` : ''}</div>`).join('')}</div>
        </div></div>
      </div>
    </div>`;
  $$('[data-act]', pg).forEach(b => b.onclick = async () => {
    const f = $('#actf');
    if (b.dataset.note === '1' && !f.note.value.trim()) { $('#aerr').innerHTML = `<div class="err">Please enter the reason in Remarks.</div>`; f.note.focus(); return; }
    $$('[data-act]', pg).forEach(x => x.disabled = true);
    try {
      let extra = {};
      if (t.stage === 'PRE_DATASHEET') {
        const ds = readDatasheet(f);
        if (!f.ds_flow.value) throw new Error('Choose how the draft is prepared (Legal or LL).');
        extra = { flow: f.ds_flow.value, agr_start: ds.pr_start, agr_end: ds.pr_end, rent: numOrNull(ds.pr_rent) == null ? '' : numOrNull(ds.pr_rent), data: ds };
      }
      const r = await api('POST', `/api/tickets/${t.id}/action`, Object.assign({ action: b.dataset.act, date: f.date.value, note: f.note.value }, extra));
      if (r.ticket.status === 'COMPLETED') { confetti(); toast(`${r.ticket.site_id} completed — master data updated 🎉`, 'ok'); }
      else toast(`Moved to: ${r.ticket.stage_label}`, 'ok');
      route();
    } catch (er) { $('#aerr').innerHTML = `<div class="err">${esc(er.message)}</div>`; $$('[data-act]', pg).forEach(x => x.disabled = false); }
  });
  $$('[data-revert]', pg).forEach(b => b.onclick = () => revertDialog(t));
  $$('[data-dspdf]', pg).forEach(b => b.onclick = () => { try { datasheetPDF(t.datasheet); } catch (er) { toast(er.message, 'bad'); } });
  if ($('#dsbox')) {   // datasheet form, auto-filled from the master data + Agreement Renewal Data Base + Revenue & opex
    api('GET', `/api/site-ref?id=${encodeURIComponent(t.site_id)}&ticket=${t.id}`).then(ref => {
      $('#dsbox').innerHTML = datasheetForm(t, ref);
      bindDatasheet($('#actf'));
    }).catch(er => { $('#dsbox').innerHTML = `<div class="err">${esc(er.message)}</div>`; });
  }
  const cmf = $('#cmf');
  if (cmf) cmf.onsubmit = async e => { e.preventDefault(); try { await api('POST', `/api/tickets/${t.id}/comment`, { note: cmf.note.value }); route(); } catch (er) { toast(er.message, 'bad'); } };
  const sd = $('#setdates');
  if (sd) sd.onclick = () => {
    const m = modal(`<div class="card-h">${ic('cal', 'width=18')}<h3>New agreement dates — ${esc(t.site_id)}</h3></div><form class="card-b stack" id="ndf">
      <div class="form-grid"><div class="field"><label>New agreement start *</label><input class="input" type="date" name="agr_start" required value="${t.agr_start || ''}"></div>
      <div class="field"><label>New agreement end *</label><input class="input" type="date" name="agr_end" required value="${t.agr_end || ''}"></div></div>
      ${t.master_main && t.master_main.agr_end ? `<div class="small muted">Current agreement in the master: ${fmtDate(t.master_main.agr_start)} → ${fmtDate(t.master_main.agr_end)}</div>` : ''}
      <div class="small muted">These dates replace the site's agreement dates in the master data when the ticket is completed.</div>
      <div id="nderr"></div><div class="row"><button type="button" class="btn right" data-close>Cancel</button><button class="btn primary">Save dates</button></div></form>`);
    $('#ndf', m.el).onsubmit = async e => {
      e.preventDefault();
      try { await api('POST', `/api/tickets/${t.id}/dates`, { agr_start: e.target.agr_start.value, agr_end: e.target.agr_end.value }); m.close(); toast('New agreement dates saved', 'ok'); route(); }
      catch (er) { $('#nderr', m.el).innerHTML = `<div class="err">${esc(er.message)}</div>`; }
    };
  };
  const rb = $('#reasg');
  if (rb) rb.onclick = async () => {
    const { users } = await api('GET', '/api/admin/users');
    const saq = users.filter(u => u.dept === 'SAQ' && u.active);
    const m = modal(`<div class="card-h"><h3>Reassign ${esc(t.site_id)}</h3></div><form class="card-b stack" id="rf"><div class="field"><label>SAQ officer</label><select class="input" name="h">${saq.map(u => `<option value="${u.id}" ${u.id === t.handler_id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></div><div class="field"><label>Reason</label><input class="input" name="note"></div><div class="row"><button type="button" class="btn right" data-close>Cancel</button><button class="btn primary">Reassign</button></div></form>`);
    $('#rf', m.el).onsubmit = async e => { e.preventDefault(); try { await api('POST', `/api/admin/tickets/${t.id}/reassign`, { handler_id: e.target.h.value, note: e.target.note.value }); m.close(); route(); } catch (er) { toast(er.message, 'bad'); } };
  };
}
// "Last step" strip under the roadmap: everyone sees who did it; the doer (or admin) gets a Revert button
function revertBar(t) {
  const r = t.revert; if (!r) return '';
  return `<div class="revert-bar"><span class="muted small">${ic('undo')} Last step: <b>${esc(r.label)}</b> by ${esc(r.actor_name || '—')} · ${fmtDate(r.ended_on)}</span>
    ${r.can ? `<button class="btn sm right" data-revert>${ic('undo')} Revert to “${esc(r.stage_label)}”</button>` : ''}</div>`;
}
function revertDialog(t) {
  const r = t.revert;
  const m = modal(`<div class="card-h">${ic('undo', 'width=18')}<h3>Revert last step</h3></div><form class="card-b stack" id="rvf">
    <div class="small">This undoes <b>${esc(r.label)}</b> (${fmtDate(r.ended_on)}) and sends <b>${esc(t.site_id)}</b> back to
      <b>${esc(r.stage_label)}</b>, with its original due date. Both the step and the revert stay in the ticket history.</div>
    <div class="field"><label>Reason (required)</label><textarea class="input" name="note" required placeholder="e.g. Clicked the wrong button — landlord has not confirmed yet"></textarea></div>
    <div id="rverr"></div>
    <div class="row"><button type="button" class="btn right" data-close>Cancel</button><button class="btn danger">${ic('undo')} Revert</button></div></form>`);
  $('#rvf', m.el).onsubmit = async e => {
    e.preventDefault();
    const btn = $('button.danger', m.el); btn.disabled = true;
    try { await api('POST', `/api/tickets/${t.id}/revert`, { note: e.target.note.value }); m.close(); toast(`Reverted — ${t.site_id} is back at “${r.stage_label}”`, 'ok'); route(); }
    catch (er) { $('#rverr', m.el).innerHTML = `<div class="err">${esc(er.message)}</div>`; btn.disabled = false; }
  };
}
// ---------- Datasheet (form + PDF in the layout of the sample data sheet)
// a plain number (commas / "LKR" allowed); anything else such as "NA" or "137,500/- (Htll…)" is not a number
const numOrNull = v => { if (v == null || v === '') return null; if (typeof v === 'number') return v; const s = String(v).replace(/,|\s|LKR|Rs\.?/gi, ''); return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null; };
const dsDate = s => { if (!s || !/^\d{4}-\d{2}-\d{2}/.test(s)) return s || ''; const d = new Date(s.slice(0, 10) + 'T00:00:00'); return `${d.getDate()}-${d.toLocaleString('en-GB', { month: 'short' })}-${d.getFullYear()}`; };
const dsMoney = v => { const n = numOrNull(v); return n == null ? (v || '') : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
const dsPct = v => typeof v === 'number' ? (v * (Math.abs(v) <= 1 ? 100 : 1)).toFixed(2) + '%' : (v || '');
function leasePeriod(a, b) {   // e.g. 1-Dec-2026 -> 28-Feb-2035 = "08 years 03 months" (a part month counts as a month)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a || '') || !/^\d{4}-\d{2}-\d{2}$/.test(b || '') || b < a) return '';
  const s = new Date(a + 'T00:00:00'), e = new Date(b + 'T00:00:00'); e.setDate(e.getDate() + 1);
  let m = (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth()), d = e.getDate() - s.getDate();
  if (d < 0) { m--; d += 30; } if (d > 0) m++;
  const y = Math.floor(m / 12), mo = m % 12, p = n => String(n).padStart(2, '0');
  return `${p(y)} year${y === 1 ? '' : 's'} ${p(mo)} month${mo === 1 ? '' : 's'}`;
}
const incPct = (ex, pr) => { const a = numOrNull(ex), b = numOrNull(pr); return a && b != null ? ((b - a) / a * 100).toFixed(2) + '%' : ''; };
const DS_TYPE_DEFAULT = { RENEWAL: 0, OWNERSHIP: 1, NEW_SITE: 3 };
// Tower type = height (m) + structure, e.g. "60m GF_Tower"; Wallmount has no height
const TOWER_TYPES = ['GF_Tower', 'GF_Pole', 'RT_Tower', 'RT_Pole', 'Wallmount', 'COW', 'Tripod_Tower', 'Monopole', 'IBS'];
const NO_HEIGHT = ['Wallmount', 'IBS'];
function splitTower(s) {   // "60m GF_Tower" / "20 m RT pole" / "Roof top tower" -> { h, type, other }
  s = String(s || '').trim(); if (!s) return { h: '', type: '', other: '' };
  const hm = /(\d+(?:\.\d+)?)\s*(?:m(?![a-z])|meter|metre|mtr)/i.exec(s) || /^(\d+(?:\.\d+)?)(?![\d.])/.exec(s);
  const w = ' ' + s.toLowerCase().replace(/[^a-z0-9.]+/g, ' ').replace(/(\d)m /g, '$1 m ') + ' ', has = re => re.test(w);
  const pole = has(/ pole/), type = has(/wall ?mount| wall /) ? 'Wallmount' : has(/ cow |cell on wheel/) ? 'COW' : has(/ibs|in ?building/) ? 'IBS'
    : has(/tripod/) ? 'Tripod_Tower' : has(/mono ?pole/) ? 'Monopole'
    : has(/ rt |roof ?top| roof /) ? (pole ? 'RT_Pole' : 'RT_Tower') : has(/ gf |ground| gbt | bgt | ss /) ? (pole ? 'GF_Pole' : 'GF_Tower')
    : pole ? 'GF_Pole' : has(/ tower/) ? 'GF_Tower' : '';
  return { h: hm ? hm[1] : '', type: type || 'Other', other: type ? '' : (hm ? s.replace(hm[0], '').replace(/^[\s_-]+/, '') : s) || s };
}
const joinTower = (h, type, other) => { const t = type === 'Other' ? String(other || '').trim() : type; if (!t) return h ? `${h}m` : ''; return h && !NO_HEIGHT.includes(type) ? `${h}m ${t}` : t; };
function dsDefaults(t, ref) {
  const r = ref.renewal || {}, m = ref.master || {}, f = ref.finance || {}, ok = v => v != null && v !== '' && v !== 0;
  const isoOr = (...v) => v.find(x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)) || '';
  const prevMonth = (() => { const d = new Date(); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()} ${d.toLocaleString('en-GB', { month: 'short' })}`; })();
  return {
    approval_type: window.SAM.APPROVAL_TYPES[DS_TYPE_DEFAULT[t.pre_type] || 0],
    site_category: m.party ? (/hutch/i.test(m.party) ? 'Existing Hutch Site' : `${m.party} Sharing Site`) : (r.tower_owner || ''),
    applied_date: todayISO(), site_id: t.site_id, site_name: t.site_name,
    location_address: r.location_address || m.site_address || '', tower_type: r.tower_type || '', land_category: r.land_category || '',
    absolute_ownership: r.absolute_ownership || 'NA', owner_name: r.owner_name || m.land_owner || '', owner_id: r.owner_id != null ? String(r.owner_id) : '',
    owner_address: r.owner_address || '', owner_contact: [r.owner_contact, r.owner_contact2].filter(ok).map(String).join(' / '),
    // existing = the current agreement (master dates, last datasheet's proposed terms)
    ex_start: isoOr(m.agr_start, r.pr_start, r.ex_start), ex_end: isoOr(m.agr_end, r.pr_end, r.ex_end),
    ex_rent: r.pr_rent ?? r.ex_rent ?? '', ex_deposit: r.pr_deposit || r.ex_deposit || 'NA', ex_revision: dsPct(r.pr_revision ?? r.ex_revision ?? ''),
    ex_cycle: r.pr_cycle || r.ex_cycle || '', ex_method: r.pr_method || r.ex_method || '', ex_favor: r.pr_account || r.ex_account || '',
    pr_start: t.agr_start || '', pr_end: t.agr_end || '', pr_rent: t.monthly_rent ?? '', pr_deposit: 'NA', pr_revision: dsPct(r.pr_revision ?? ''),
    pr_cycle: r.pr_cycle || '', pr_method: 'Monthly', pr_first_payment: 'NA', pr_favor: r.pr_account || '',
    termination: r.termination || 'Own Towers : 03 months\nSharing sites : 01 months', gs_ds_la: r.gs_ds_la || 'NA', relocation: r.relocation || 'NA',
    revenue: f.net_total ?? '', sharing_income: f.sharing_income ?? 'NA', opex: f.opex ?? '', finance_as_of: f.as_of || prevMonth,
    notes: '', prepared_by: S.user.name, flow: t.flow || '',
  };
}
function datasheetForm(t, ref) {
  const d = Object.assign(dsDefaults(t, ref), t.datasheet || {});
  const tw = d.tower_kind != null ? { h: d.tower_h || '', type: d.tower_kind || '', other: d.tower_other || '' } : splitTower(d.tower_type);
  const inp = (k, type = 'text', extra = '') => `<input class="input" ${type === 'date' ? 'type="date"' : ''} name="ds_${k}" value="${esc(d[k] ?? '')}" ${extra}>`;
  const ta = (k, rows = 2) => `<textarea class="input" name="ds_${k}" rows="${rows}" style="min-height:0">${esc(d[k] ?? '')}</textarea>`;
  const row = (label, ex, pr) => `<tr><td class="small" style="font-weight:600">${label}</td><td>${ex}</td><td>${pr}</td></tr>`;
  const src = [ref.master ? 'master data' : null, ref.renewal ? (ref.renewal.from_ticket ? `the earlier datasheet of ${esc(ref.renewal.from_ticket)} (${fmtDate(ref.renewal.applied_date)})` : `Agreement Renewal Data Base (datasheet of ${fmtDate(ref.renewal.applied_date)})`) : null, ref.finance ? `Revenue & opex (${esc(ref.finance.as_of || '')})` : null].filter(Boolean);
  return `<div class="banner" style="margin:0 0 12px">${ic('sheet')}<div>${src.length ? 'Auto-filled from ' + src.join(', ') + '. Check and complete every field.' : 'No earlier records for this site — fill in the datasheet.'}</div></div>
  <div class="form-grid">
    <div class="field full"><label>Datasheet title (type of approval) *</label><select class="input" name="ds_approval_type">${window.SAM.APPROVAL_TYPES.map(a => `<option ${a === d.approval_type ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></div>
    <div class="field"><label>Site category (top right)</label>${inp('site_category', 'text', 'placeholder="e.g. Existing Hutch Site / Mobitel Sharing Site"')}</div>
    <div class="field"><label>Data sheet applied date</label>${inp('applied_date', 'date')}</div>
    <div class="field"><label>Draft prepared by *</label><select class="input" name="ds_flow"><option value="">Choose…</option><option value="LEGAL" ${d.flow === 'LEGAL' ? 'selected' : ''}>Draft done by Legal</option><option value="LL" ${d.flow === 'LL' ? 'selected' : ''}>Draft done by LL (Landlord)</option></select></div>
    <div class="field"><label>Site</label><div class="input" style="background:var(--bg2)">${esc(t.site_id)} · ${esc(t.site_name)}</div><input type="hidden" name="ds_site_id" value="${esc(t.site_id)}"><input type="hidden" name="ds_site_name" value="${esc(t.site_name)}"></div>
    <div class="field"><label>Site location address</label>${inp('location_address')}</div>
    <div class="field"><label>Tower height (m) & tower type</label><div class="row" style="gap:6px;flex-wrap:nowrap">
      <input class="input" type="number" min="0" step="0.5" name="ds_tower_h" value="${esc(tw.h)}" placeholder="Height (m)" style="max-width:120px" ${NO_HEIGHT.includes(tw.type) ? 'disabled' : ''}>
      <select class="input" name="ds_tower_kind"><option value="">Tower type…</option>${[...TOWER_TYPES, 'Other'].map(x => `<option value="${x}" ${x === tw.type ? 'selected' : ''}>${x === 'Wallmount' ? 'Wallmount (no height)' : x === 'Other' ? 'Other (type it)' : x}</option>`).join('')}</select>
      <input class="input" name="ds_tower_other" value="${esc(tw.other)}" placeholder="Type" style="${tw.type === 'Other' ? '' : 'display:none'}"></div>
      <div class="tiny muted" style="margin-top:4px">On the datasheet: <b id="ds_tower_view">${esc(joinTower(tw.h, tw.type, tw.other) || '—')}</b></div></div>
    <div class="field"><label>Land category</label>${inp('land_category')}</div><div class="field"><label>Absolute ownership</label>${inp('absolute_ownership')}</div>
    <div class="field"><label>Site owner's name</label>${inp('owner_name')}</div><div class="field"><label>Site owner's ID No. / BR No.</label>${inp('owner_id')}</div>
    <div class="field"><label>Site owner's address</label>${inp('owner_address')}</div><div class="field"><label>Site owner's contact</label>${inp('owner_contact')}</div>
  </div>
  <div class="tbl-wrap" style="margin:14px 0"><table class="tbl"><thead><tr><th style="width:24%"></th><th>Existing</th><th>Proposed</th></tr></thead><tbody>
    ${row('Commencement date', inp('ex_start', 'date'), inp('pr_start', 'date', 'required'))}
    ${row('Agreement expiry date', inp('ex_end', 'date'), inp('pr_end', 'date', 'required'))}
    ${row('Monthly rental (LKR)', inp('ex_rent'), `<div class="row" style="gap:6px">${inp('pr_rent')}<span class="chip info" id="ds_inc" title="Initial increase %"></span></div>`)}
    ${row('Lease period', '<span class="small" id="ds_lease_ex"></span>', '<span class="small" id="ds_lease_pr"></span>')}
    ${row('Security deposit (LKR)', inp('ex_deposit'), inp('pr_deposit'))}
    ${row('Rent revision rate', inp('ex_revision'), inp('pr_revision'))}
    ${row('Cycle', inp('ex_cycle'), inp('pr_cycle'))}
    ${row('Payment method / 1st / Adv Payment- WHT impact', inp('ex_method'), `<div class="row" style="gap:6px;align-items:flex-end"><div style="flex:1"><div class="tiny muted">Payment method</div>${inp('pr_method')}</div><div style="flex:1"><div class="tiny muted" style="font-weight:600">1st / Adv Payment- WHT impact</div>${inp('pr_first_payment', 'text', 'placeholder="e.g. NA / amount"')}</div></div>`)}
    ${row('Payment in favor of', ta('ex_favor'), ta('pr_favor'))}
  </tbody></table></div>
  <div class="form-grid">
    <div class="field"><label>Termination notice</label>${ta('termination')}</div>
    <div class="field"><label>GN / DS division / Local authority limits</label>${ta('gs_ds_la')}</div>
    <div class="field"><label>Relocation cost & time to recover</label>${inp('relocation')}</div>
    <div class="field"><label>Rev. & Cost — as per</label>${inp('finance_as_of', 'text', 'placeholder="e.g. 2026 Nov"')}</div>
    <div class="field"><label>Voice and data revenue (LKR)</label>${inp('revenue')}</div>
    <div class="field"><label>Sharing income</label>${inp('sharing_income')}</div>
    <div class="field"><label>Opex (LKR)</label>${inp('opex')}</div>
    <div class="field"><label>Prepared by</label>${inp('prepared_by')}</div>
    <div class="field full"><label>Special notes & recommendations</label>${ta('notes', 3)}</div>
  </div>
  <div class="row" style="margin-top:10px"><button type="button" class="btn" id="dspdf">${ic('down')} Download datasheet PDF</button><span class="small muted">Download, check and email it for management approval — then save below.</span></div>`;
}
function readDatasheet(f) {
  const o = {}; [...f.elements].forEach(el => { if (el.name && el.name.startsWith('ds_')) o[el.name.slice(3)] = el.value.trim(); });
  if ('tower_kind' in o) o.tower_type = joinTower(o.tower_h, o.tower_kind, o.tower_other);
  o.ex_lease = leasePeriod(o.ex_start, o.ex_end); o.pr_lease = leasePeriod(o.pr_start, o.pr_end); o.increase = incPct(o.ex_rent, o.pr_rent);
  return o;
}
function bindDatasheet(f) {
  const kind = f.elements.ds_tower_kind;
  if (kind) kind.addEventListener('change', () => {
    const noH = NO_HEIGHT.includes(kind.value); f.elements.ds_tower_h.disabled = noH; if (noH) f.elements.ds_tower_h.value = '';
    f.elements.ds_tower_other.style.display = kind.value === 'Other' ? '' : 'none'; if (kind.value === 'Other') f.elements.ds_tower_other.focus();
  });
  const upd = () => { const d = readDatasheet(f); if ($('#ds_tower_view')) $('#ds_tower_view').textContent = d.tower_type || '—'; $('#ds_inc').textContent = d.increase || '—'; $('#ds_lease_ex').textContent = d.ex_lease || '—'; $('#ds_lease_pr').textContent = d.pr_lease || '—'; };
  [...f.elements].forEach(el => { if (el.name && el.name.startsWith('ds_')) { el.addEventListener('input', upd); el.addEventListener('change', upd); } });
  upd();
  $('#dspdf').onclick = () => { try { datasheetPDF(readDatasheet(f)); } catch (er) { toast(er.message, 'bad'); } };
}
function datasheetPDF(d) {
  if (!d) throw new Error('No datasheet saved for this ticket.');
  if (!window.jspdf || !window.jspdf.jsPDF) throw new Error('PDF library did not load. Check your internet connection.');
  // signature boxes as tall as fits on one A4 page (long notes leave less room)
  for (const SIG of [58, 50, 42, 34, 26]) {
  const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' });
  const G = [217, 217, 217], B = [221, 235, 247];
  const L = (t, extra = {}) => Object.assign({ content: t, styles: { fontStyle: 'bold', fontSize: 7 } }, extra);
  const V = (t, extra = {}) => Object.assign({ content: t == null ? '' : String(t), styles: { halign: 'center' } }, extra);
  const C = (t, span, extra = {}) => V(t, Object.assign({ colSpan: span }, extra));
  const exL = d.ex_lease || leasePeriod(d.ex_start, d.ex_end), prL = d.pr_lease || leasePeriod(d.pr_start, d.pr_end);
  const body = [
    [C(d.approval_type, 5, { styles: { fontStyle: 'bold', fillColor: G, halign: 'center', fontSize: 7.5 } }), C(d.site_category, 1, { styles: { fontStyle: 'bold', fillColor: G, halign: 'center', fontSize: 9 } })],
    [L('Data Sheet\napplied date'), V(dsDate(d.applied_date)), L('Site Name &\nSite ID', { styles: { fontStyle: 'bold', halign: 'center', fontSize: 7 } }), C(d.site_id, 2, { styles: { fontStyle: 'bold', halign: 'center' } }), V(d.site_name, { styles: { fontStyle: 'bold', halign: 'center' } })],
    [L('Site Location\nAddress'), C(d.location_address, 2), L('Tower Type'), C(d.tower_type, 2)],
    [L('Land Category'), C(d.land_category, 2), L('Absolute Ownership'), C(d.absolute_ownership, 2)],
    [L("Site Owner's Name"), C(d.owner_name, 2, { styles: { halign: 'center', minCellHeight: 34, valign: 'middle' } }), L("Site Owner's ID No. / BR No."), C(d.owner_id, 2)],
    [L("Site Owner's Address"), C(d.owner_address, 2, { styles: { halign: 'center', minCellHeight: 30, valign: 'middle' } }), L("Site Owner's Contact"), C(d.owner_contact, 2)],
    [V('', { styles: { fillColor: B } }), C('Existing', 2, { styles: { fontStyle: 'bold', halign: 'center', fillColor: B } }), C('Proposed', 3, { styles: { fontStyle: 'bold', halign: 'center', fillColor: B } })],
    [L('Commencement date'), C(dsDate(d.ex_start), 2), C(dsDate(d.pr_start), 3)],
    [L('Agreement expiry\ndate'), C(dsDate(d.ex_end), 2), C(dsDate(d.pr_end), 3)],
    [L('Monthly Rental\n(LKR).\nInitial Increase %'), C(dsMoney(d.ex_rent), 2, { styles: { fontStyle: 'bold', halign: 'center', fontSize: 9, valign: 'middle' } }), C(dsMoney(d.pr_rent), 2, { styles: { fontStyle: 'bold', halign: 'center', fontSize: 9, valign: 'middle' } }), V(d.increase || incPct(d.ex_rent, d.pr_rent), { styles: { fontStyle: 'bold', halign: 'center', fontSize: 9, valign: 'middle' } })],
    [L('Lease Period'), C(exL, 2), C(prL, 3)],
    [L('Security Deposit -\nLKR'), C(d.ex_deposit, 2), C(d.pr_deposit, 3)],
    [L('Rent Revision Rate'), C(d.ex_revision, 2), C(d.pr_revision, 3)],
    [L('Cycle'), C(d.ex_cycle, 2), C(d.pr_cycle, 3)],
    [L('Payment Method /\n1st / Adv Payment-\nWHT impact'), C(d.ex_method, 2, { styles: { fontStyle: 'bold', halign: 'center' } }), C(d.pr_method, 2, { styles: { fontStyle: 'bold', halign: 'center' } }), V(`1st / Adv Payment-\nWHT impact:\n${d.pr_first_payment || 'NA'}`, { styles: { halign: 'center', fontSize: 6.5 } })],
    [L('Payment in Favor of'), C(d.ex_favor, 2, { styles: { halign: 'center', minCellHeight: 46, valign: 'middle' } }), C(d.pr_favor, 3, { styles: { halign: 'center', minCellHeight: 46, valign: 'middle' } })],
    [L('Termination Notice'), C(d.termination, 5, { styles: { fontStyle: 'bold', halign: 'center', fontSize: 6.5 } })],
    [L('GN Division:\nDS Division:\nLocal Authority limits :'), C(d.gs_ds_la, 2), L('Relocation cost &\nTime to Recover'), C(d.relocation, 2)],
    [L(`Rev. & Cost\n(As per ${d.finance_as_of || ''})`), V(`Voice and Data Revenue : LKR ${dsMoney(d.revenue)}`, { colSpan: 2, styles: { fontStyle: 'bold', fillColor: B, halign: 'center' } }), V(`Sharing Income: ${d.sharing_income === '' || d.sharing_income == null ? 'NA' : (numOrNull(d.sharing_income) != null ? 'LKR ' + dsMoney(d.sharing_income) : d.sharing_income)}`, { styles: { fontStyle: 'bold', halign: 'center' } }), V(`Opex : LKR ${dsMoney(d.opex)}`, { colSpan: 2, styles: { fontStyle: 'bold', fillColor: B, halign: 'center' } })],
    [L('Special Notes &\nRecommendations'), V(d.notes, { colSpan: 5, styles: { halign: 'left', minCellHeight: 60, valign: 'middle' } })],
    // signature rows: the name sits at the bottom of a tall cell, leaving room above it for an e-signature
    [L('Prepared by :', { styles: { fontStyle: 'bold', fontSize: 7, minCellHeight: SIG } }), C(`\n\n\n${d.prepared_by || ''}`, 2, { styles: { valign: 'bottom', halign: 'center', fontSize: 7 } }), L('Checked by\nDep. Manager - SAQ NW', { styles: { fontSize: 6.5, valign: 'bottom' } }), L('Senior Executive -\nTechno Eco. NW', { styles: { fontStyle: 'bold', fontSize: 6.5, valign: 'bottom' } }), V('')],
    [C('Checked & Recommended by', 6, { styles: { fontStyle: 'bold', fillColor: G, halign: 'center', fontSize: 7 } })],
    [L('Assistant Manager\nFinance Reporting', { styles: { fontSize: 6.5, minCellHeight: SIG, valign: 'bottom' } }), C('', 2), L('GM - Infrastructure,\nNetwork', { styles: { fontSize: 6.5, valign: 'bottom' } }), C('', 2)],
    [C('Approval', 6, { styles: { fontStyle: 'bold', fillColor: G, halign: 'center', fontSize: 7 } })],
    [C('Chief Technology & Information Officer', 3, { styles: { fontSize: 6.5, halign: 'center' } }), C('Head of Legal & Regulatory', 3, { styles: { fontSize: 6.5, halign: 'center' } })],
    [C('', 3, { styles: { minCellHeight: SIG } }), C('', 3)],
    [C('Chief Finance Officer', 3, { styles: { fontSize: 6.5, halign: 'center' } }), C('Chief Executive Officer', 3, { styles: { fontSize: 6.5, halign: 'center' } })],
    [C('', 3, { styles: { minCellHeight: SIG } }), C('', 3)],
  ];
  doc.autoTable({
    body, theme: 'grid', startY: 30, margin: { left: 40, right: 40, top: 30, bottom: 24 },
    styles: { font: 'helvetica', fontSize: 7.5, textColor: 20, lineColor: 0, lineWidth: 0.6, cellPadding: 3, valign: 'middle', overflow: 'linebreak' },
    columnStyles: { 0: { cellWidth: 88 }, 1: { cellWidth: 100 }, 2: { cellWidth: 70 }, 3: { cellWidth: 95 }, 4: { cellWidth: 82 }, 5: { cellWidth: 80 } },
  });
  if (doc.getNumberOfPages() > 1 && SIG > 26) continue;
  doc.save(`Data sheet ${d.site_id || ''} ${dsDate(d.applied_date)}.pdf`);
  return;
  }
}

function waitingOn(t) {
  const role = t.stage_role;
  if (role === 'LEGAL') return 'Waiting on the <b>Legal</b> team.';
  if (role === 'RUNNER') return 'Waiting on the <b>document runner (Yasiru)</b>.';
  if (role === 'SAQ_ANY') return t.stage === 'DRAFT_POOL' ? 'In the <b>SAQ draft pool</b> — any SAQ officer can pick it up.' : 'Any <b>SAQ team member</b> can complete this step.';
  if (t.stage.startsWith('VENDOR')) return `With vendor <b>Techno</b> — monitored by <b>${esc(t.handler_name || 'SAQ')}</b>.`;
  return `Waiting on <b>${esc(t.handler_name || 'the SAQ officer')}</b>. You have read-only access to this step.`;
}

// ---------- Aging
async function pgAging(pg) {
  const [{ users }, { tickets }] = await Promise.all([api('GET', '/api/aging'), api('GET', '/api/tickets?scope=open')]);
  const sorted = [...tickets].sort((a, b) => b.stage_age - a.stage_age);
  pg.innerHTML = head('Aging', 'Working days each ticket has been sitting with each person (weekends and Sri Lankan holidays excluded).') + `
  <div class="card" style="margin-bottom:16px"><div class="card-h">${ic('user', 'width=18')}<h3>Aging by person</h3><span class="small muted right">0–2 · 3–5 · 6–10 · 10+ working days</span></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Person</th><th>Open with them</th><th>Overdue</th><th>Avg age</th><th>Oldest</th><th style="min-width:220px">Aging buckets</th><th>Steps done</th><th>On-time</th></tr></thead><tbody>
    ${users.map(u => { const tot = u.open || 1; const b = u.buckets; return `<tr class="${u.id === S.user.id ? '' : ''}"><td><div class="row" style="gap:8px">${avatar(u.name, 28)}<div><b>${esc(u.name)}</b>${u.id === S.user.id ? ' <span class="chip brand">you</span>' : ''}<div class="tiny muted">${u.dept}${u.is_runner ? ' · Runner' : ''}${u.dept === 'LEGAL' ? ' · shared Legal queue' : ''}</div></div></div></td>
      <td><b>${u.open}</b></td><td>${u.overdue ? `<span class="chip bad">${u.overdue}</span>` : '<span class="chip ok">0</span>'}</td><td>${u.avg_age} wd</td><td class="small">${u.oldest ? `${esc(u.oldest)} · ${u.max_age} wd` : '—'}</td>
      <td>${u.open ? `<div style="display:flex;height:10px;border-radius:99px;overflow:hidden;background:var(--bg2)"><i style="width:${b.b0 / tot * 100}%;background:var(--ok)"></i><i style="width:${b.b1 / tot * 100}%;background:#eab308"></i><i style="width:${b.b2 / tot * 100}%;background:var(--warn)"></i><i style="width:${b.b3 / tot * 100}%;background:var(--bad)"></i></div><div class="tiny muted" style="margin-top:3px">${b.b0} · ${b.b1} · ${b.b2} · ${b.b3}</div>` : '<span class="faint small">—</span>'}</td>
      <td>${u.steps_done}</td><td>${u.on_time_pct == null ? '—' : `<span class="chip ${u.on_time_pct >= 80 ? 'ok' : u.on_time_pct >= 50 ? 'warn' : 'bad'}">${u.on_time_pct}%</span>`}</td></tr>`; }).join('') || '<tr><td colspan="8" class="empty">No users yet.</td></tr>'}
  </tbody></table></div></div>
  <div class="card"><div class="card-h">${ic('fire', 'width=18')}<h3>Open tickets — longest in current stage</h3></div>${ticketTable(sorted, { empty: 'No open tickets.' })}</div>`;
  bindRows(pg);
}

// ---------- Master
async function pgMaster(pg) {
  const d = await api('GET', '/api/master?reload=1');
  const all = d.rows, today = d.today;
  const daysTo = s => s ? Math.round((new Date(s) - new Date(today)) / 864e5) : null;
  const F = { q: '', cat: 'Main', status: '', exp: '', page: 0 };
  const PER = 100;
  const statuses = [...new Set(all.map(r => r.site_status).filter(Boolean))].sort();
  const main = all.filter(r => r.category === 'Main');
  const stats = {
    main: main.filter(r => r.agreement_id).length, sites: main.length, sub: all.filter(r => r.category === 'Sub').length,
    noAgr: main.filter(r => !r.agr_end).length,
    soon: main.filter(r => { const x = daysTo(r.agr_end); return x != null && x >= 0 && x <= 180; }).length,
    expired: main.filter(r => { const x = daysTo(r.agr_end); return x != null && x < 0; }).length,
  };
  const filtered = () => {
    const q = F.q.toLowerCase();
    return all.filter(r => (F.cat === 'All' || r.category === F.cat) && (!F.status || r.site_status === F.status) &&
      (!F.exp || (() => { const x = daysTo(r.agr_end); return F.exp === 'none' ? x == null : F.exp === 'expired' ? x != null && x < 0 : x != null && x >= 0 && x <= +F.exp; })()) &&
      (!q || [r.agreement_id, r.site_id, r.site_name, r.party, r.site_address, r.land_owner].some(v => String(v || '').toLowerCase().includes(q))))
      .sort((a, b) => String(a.site_id).localeCompare(String(b.site_id)));
  };
  const endChip = r => { const x = daysTo(r.agr_end); if (x == null) return '<span class="faint small">—</span>'; return `${fmtDate(r.agr_end)}${x < 0 ? ' <span class="chip bad">expired</span>' : x <= 180 ? ` <span class="chip warn">${x}d</span>` : ''}`; };
  const drawTable = () => {
    const rows = filtered(), pages = Math.max(1, Math.ceil(rows.length / PER)); F.page = Math.min(F.page, pages - 1);
    const slice = rows.slice(F.page * PER, F.page * PER + PER);
    $('#mbox').innerHTML = rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Agreement ID</th><th>Site ID</th><th>Site Name</th><th>${F.cat === 'Sub' ? 'Other Party' : 'Tower Owner'}</th><th>Land Owner</th><th>Site Address</th><th>Site Status</th><th>Category</th><th>Agreement Start</th><th>Agreement End</th><th>Start Q</th><th>End Q</th><th>Type</th><th></th></tr></thead><tbody>
      ${slice.map(r => `<tr><td class="mono small">${esc(r.agreement_id || '—')}</td><td class="mono"><b>${esc(r.site_id)}</b></td><td>${esc(r.site_name || '')}</td><td class="small">${esc(r.party || '')}</td><td class="small">${esc(r.land_owner || '')}</td><td class="small" style="max-width:260px">${esc(r.site_address || '')}</td>
        <td class="small">${esc(r.site_status || '')}</td><td class="small">${esc(r.category)}</td><td class="small">${fmtDate(r.agr_start)}</td><td class="small">${endChip(r)}</td><td class="small">${esc(r.start_quarter || '')}</td><td class="small">${esc(r.end_quarter || '')}</td><td class="small">${esc(r.type || '')}</td>
        <td>${r.open_ticket ? `<a class="chip vendor" href="#/t/${r.open_ticket.id}">${esc(r.open_ticket.ref)}</a>` : r.category === 'Main' && isSAQ() ? `<button class="btn sm" data-renew="${esc(r.site_id)}" data-name="${esc(r.site_name || '')}" title="Open an agreement renewal case">${ic('undo')} Renew</button>` : ''}${r.source === 'process' ? ` <span class="chip ok" title="Updated by ${esc(r.last_ref || 'a ticket')}">${esc(r.last_ref || 'updated')}</span>` : ''}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="row" style="padding:12px 16px;border-top:1px solid var(--line)"><span class="small muted">${rows.length.toLocaleString()} rows · page ${F.page + 1} of ${pages}</span>
      <button class="btn sm right" id="pprev" ${F.page ? '' : 'disabled'}>‹ Prev</button><button class="btn sm" id="pnext" ${F.page < pages - 1 ? '' : 'disabled'}>Next ›</button></div>`
      : `<div class="empty">${ic('sheet')}<div>${all.length ? 'No rows match these filters.' : 'The master data is empty. ' + (d.can_import ? 'Use “Import Excel” to load the Agreement list.' : 'Ask the administrator to import the Agreement list.')}</div></div>`;
    if ($('#pprev')) { $('#pprev').onclick = () => { F.page--; drawTable(); }; $('#pnext').onclick = () => { F.page++; drawTable(); }; }
    $$('[data-renew]', pg).forEach(b => b.onclick = () => { S.prefill = { type: 'RENEWAL', site_id: b.dataset.renew, site_name: b.dataset.name }; location.hash = '#/new'; });
  };
  pg.innerHTML = head('Master data — Agreement list', 'The main site & agreement list used by every process. Typing a Site ID or Site Name on a new request fills in these details; completed tickets write their new agreement dates back here.',
    `${d.can_download ? `<button class="btn primary" id="dlx">${ic('down')} Export Excel</button>` : '<span class="chip">Export: SAQ only</span>'}${d.can_import ? `<button class="btn" id="imp">${ic('sheet')} Import Excel</button><button class="btn" id="impr">${ic('sheet')} Import Renewal Data Base</button>` : ''}`) + `
    <div class="banner" id="rdbstat" style="margin:0 0 14px">${ic('sheet')}<div>Agreement Renewal Data Base: loading…</div></div>
    <div class="kpis">
      ${kpi('Main agreements', stats.main.toLocaleString(), 'sheet', 'brand', `${stats.sites.toLocaleString()} sites · ${stats.noAgr} without agreement`)}
      ${kpi('Sub agreements', stats.sub.toLocaleString(), 'list', 'info', 'Other parties on shared sites')}
      ${kpi('Ending in 180 days', stats.soon, 'radar', 'warn', 'Main agreements', '')}
      ${kpi('Expired', stats.expired.toLocaleString(), 'alert', 'bad', 'Main agreements past end date')}
    </div>
    <div class="card"><div class="card-h" style="flex-wrap:wrap;gap:8px">
      <div class="search">${ic('search')}<input class="input" id="mq" placeholder="Search Site ID, name, agreement ID, owner, address…"></div>
      <div class="seg" id="mcat">${['Main', 'Sub', 'All'].map(c => `<button data-c="${c}" class="${c === F.cat ? 'on' : ''}">${c}</button>`).join('')}</div>
      <select class="input" id="mst" style="width:auto"><option value="">All statuses</option>${statuses.map(s => `<option>${esc(s)}</option>`).join('')}</select>
      <select class="input" id="mexp" style="width:auto"><option value="">Any end date</option><option value="90">Ends ≤ 90 days</option><option value="180">Ends ≤ 180 days</option><option value="365">Ends ≤ 1 year</option><option value="expired">Expired</option><option value="none">No agreement</option></select>
    </div><div id="mbox"></div></div>`;
  drawTable();
  $('#mq').oninput = e => { F.q = e.target.value.trim(); F.page = 0; drawTable(); };
  $$('#mcat button').forEach(b => b.onclick = () => { F.cat = b.dataset.c; F.page = 0; $$('#mcat button').forEach(x => x.classList.toggle('on', x === b)); drawTable(); });
  $('#mst').onchange = e => { F.status = e.target.value; F.page = 0; drawTable(); };
  $('#mexp').onchange = e => { F.exp = e.target.value; F.page = 0; drawTable(); };
  if ($('#dlx')) $('#dlx').onclick = () => download(window.SAM.downloadMaster);
  if ($('#imp')) $('#imp').onclick = importDialog;
  if ($('#impr')) $('#impr').onclick = importRenewalDialog;
  api('GET', '/api/renewal-stats').then(s => {
    $('#rdbstat').innerHTML = `${ic('sheet')}<div>Datasheet auto-fill — <b>Agreement Renewal Data Base:</b> ${s.renewal.toLocaleString()} sites · <b>Revenue & opex:</b> ${s.finance.toLocaleString()} sites${s.as_of ? ` (as per ${esc(s.as_of)})` : ''}.${!s.renewal && !s.finance ? (d.can_import ? ' Use “Import Renewal Data Base” to load it.' : ' Ask the administrator to import it.') : ''}</div>`;
  }).catch(() => { $('#rdbstat').remove(); });
}
function importRenewalDialog() {
  const pm = (() => { const x = new Date(); x.setMonth(x.getMonth() - 1); return `${x.getFullYear()} ${x.toLocaleString('en-GB', { month: 'short' })}`; })();
  const m = modal(`<div class="card-h">${ic('sheet', 'width=18')}<h3>Import Agreement Renewal Data Base</h3></div><div class="card-b stack">
    <div class="small">Choose the <b>Agreement Renewal Data Base</b> workbook (.xlsm / .xlsx). Only the <b>New DB</b> sheet (latest datasheet per site) and the <b>Revenue and opex</b> sheet are read; all other sheets are ignored.<br>
      To update only the revenue figures, choose a separate Excel file with the columns <b>Site ID</b>, <b>Revenue</b> (or Net Total), <b>Sharing income</b> and <b>Opex</b>. A file replaces only what it contains.</div>
    <input class="input" type="file" id="rimpf" accept=".xlsm,.xlsx,.xls,.csv">
    <div class="field"><label>Revenue & opex figures are as per</label><input class="input" id="rasof" value="${pm}"></div>
    <div id="rimpinfo"></div>
    <div class="row"><button type="button" class="btn right" data-close>Cancel</button><button class="btn danger" id="rimpgo" disabled>Replace renewal data</button></div></div>`);
  let parsed = null;
  $('#rimpf', m.el).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    $('#rimpgo', m.el).disabled = true; parsed = null;
    $('#rimpinfo', m.el).innerHTML = `<div class="banner" style="margin:0">${ic('clock')}<div>Reading <b>${esc(f.name)}</b> (${(f.size / 1048576).toFixed(1)} MB)… a large workbook can take up to a minute — keep this window open.</div></div>`;
    await new Promise(r => setTimeout(r, 60));   // let the message paint before the browser gets busy
    try {
      parsed = window.SAM.parseRenewalWorkbook(await f.arrayBuffer());
      const what = [parsed.rows.length ? 'the renewal data base' : null, parsed.finance.length ? 'the revenue & opex figures' : null].filter(Boolean).join(' and ');
      $('#rimpinfo', m.el).innerHTML = `<div class="banner" style="margin:0">${ic('check')}<div><b>${parsed.rows.length.toLocaleString()}</b> sites with an earlier datasheet (New DB) and <b>${parsed.finance.length.toLocaleString()}</b> sites with revenue & opex found.</div></div>
        <div class="banner warn" style="margin:10px 0 0">${ic('alert')}<div>This replaces ${what}. Click <b>Replace renewal data</b> to save it.</div></div>`;
      $('#rimpgo', m.el).disabled = false;
    } catch (er) { $('#rimpinfo', m.el).innerHTML = `<div class="err">${esc(er.message)}</div>`; }
  };
  $('#rimpgo', m.el).onclick = async () => {
    const b = $('#rimpgo', m.el); b.disabled = true;
    try {
      await window.SAM.importRenewal(parsed.rows, parsed.finance, $('#rasof', m.el).value.trim(), (i, n) => { b.textContent = `Importing… ${Math.round(i / n * 100)}%`; });
      m.close(); toast('Agreement Renewal Data Base imported', 'ok'); route();
    } catch (er) { $('#rimpinfo', m.el).innerHTML = `<div class="err">${esc(er.message)}</div>`; b.disabled = false; b.textContent = 'Replace renewal data'; }
  };
}
function importDialog() {
  const m = modal(`<div class="card-h">${ic('sheet', 'width=18')}<h3>Import master data (Excel)</h3></div><div class="card-b stack">
    <div class="small">Choose the <b>Master data (Agreement list)</b> workbook. Sheets <b>Main</b> and <b>Sub</b> are read using their headers (Agreement ID, Site ID, Site Name, Tower Owner / Other Party, Land Owner, Site Address, Site Status, Category, Agreement Start/End Date, Start/End Quarter, Type).</div>
    <input class="input" type="file" id="impf" accept=".xlsx,.xls">
    <div id="impinfo"></div>
    <div class="row"><button type="button" class="btn right" data-close>Cancel</button><button class="btn danger" id="impgo" disabled>Replace master data</button></div></div>`);
  let parsed = null;
  $('#impf', m.el).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    $('#impinfo', m.el).innerHTML = '<div class="skeleton"></div>';
    try {
      parsed = window.SAM.parseMasterWorkbook(await f.arrayBuffer());
      $('#impinfo', m.el).innerHTML = `<div class="banner" style="margin:0">${ic('check')}<div><b>${parsed.rows.length.toLocaleString()}</b> rows found — Main ${parsed.main.toLocaleString()}, Sub ${parsed.sub.toLocaleString()}${parsed.skipped ? `, ${parsed.skipped} rows without a Site ID skipped` : ''}.<br>
        Sheets: ${parsed.sheets.map(s => `${esc(s.name)} (${s.rows})`).join(', ')}</div></div>
        <div class="banner warn" style="margin:10px 0 0">${ic('alert')}<div>This <b>replaces all ${window.SAM.master.length.toLocaleString()} current master rows</b>. Export the current data first if you may need it.</div></div>`;
      $('#impgo', m.el).disabled = false;
    } catch (er) { $('#impinfo', m.el).innerHTML = `<div class="err">${esc(er.message)}</div>`; }
  };
  $('#impgo', m.el).onclick = async () => {
    const b = $('#impgo', m.el); b.disabled = true;
    try {
      const r = await window.SAM.importMaster(parsed.rows, (done, total) => { b.textContent = `Importing… ${Math.round(done / total * 100)}%`; });
      m.close(); toast(`Master data imported: ${r.inserted.toLocaleString()} rows`, 'ok'); route();
    } catch (er) { $('#impinfo', m.el).innerHTML = `<div class="err">${esc(er.message)}</div>`; b.disabled = false; b.textContent = 'Replace master data'; }
  };
}

// ---------- Process map
async function pgProcess(pg) {
  const { tickets } = await api('GET', '/api/tickets?scope=open');
  const cnt = k => tickets.filter(t => t.stage === k).length;
  const st = S.meta.stages;
  const who = { LEGAL: ['Legal', 'var(--legal)'], HANDLER: ['SAQ officer', 'var(--brand)'], RUNNER: ['Yasiru (runner)', 'var(--accent)'], SAQ_ANY: ['Any SAQ member', 'var(--info)'] };
  const node = (k, extra = '') => { const s = st[k], w = k.startsWith('VENDOR') ? ['Vendor · Techno', 'var(--vendor)'] : who[s.role] || ['', 'var(--muted)']; const n = cnt(k);
    return `<div class="node" ${extra}><span class="cnt ${n ? '' : 'z'}">${n}</span><div class="who" style="color:${w[1]}">${w[0]}</div><b>${esc(s.label)}</b><span class="tiny muted">TAT ${s.tat} wd</span></div>`; };
  const mg = `<div class="node"><div class="who" style="color:var(--brand)">SAQ officer</div><b>Management sheet to Legal</b><span class="tiny muted">within 24 h</span></div>`;
  pg.innerHTML = head('Process map', 'Live view of the block diagram — the badge on each step is the number of open tickets sitting there right now.', `<button class="btn" id="img">${ic('doc')} Original diagram</button>`) + `
  <div class="small muted" style="font-weight:700;margin:0 0 8px">Before the agreement — existing sites</div>
  <div class="card" style="margin-bottom:16px"><div class="card-b pmap">
    <div class="lane"><div class="lane-l">Renewal / New site · LL accepts<div class="tiny muted" style="font-weight:500">Renewal: Chamika & Pumuditha · New site: Tharaka & Pumuditha</div></div>${node('RN_CONTACT_LL')}${node('RN_COLLECT_DOC')}${node('PRE_DATASHEET')}${node('PRE_APPROVAL')}<div class="node" style="border-style:dashed;border-color:var(--brand)"><b style="color:var(--brand)">Approved → management sheet to Legal</b><span class="tiny muted">agreement process starts</span></div></div>
    <div class="lane"><div class="lane-l">Renewal / New site · LL rejects</div><div class="node" style="border-style:dashed;border-color:var(--bad)"><b style="color:var(--bad)">LL rejects the offer</b></div>${node('RN_NEGOTIATE')}${node('RN_FINALIZE')}<div class="node" style="border-style:dashed"><b>→ joins at “Collect documents”</b></div></div>
    <div class="lane"><div class="lane-l">Ownership change</div><div class="node" style="border-style:dashed"><b>LL sends termination notice</b><span class="tiny muted">case opened</span></div>${node('OC_PROCEED')}${node('OC_COLLECT_DOC')}${node('PRE_DATASHEET')}${node('PRE_APPROVAL')}<div class="node" style="border-style:dashed;border-color:var(--brand)"><b style="color:var(--brand)">Approved → management sheet to Legal</b></div></div>
    <div class="lane"><div class="lane-l">Ownership · rent revision</div><div class="node" style="border-style:dashed;border-color:var(--bad)"><b style="color:var(--bad)">New LL demands rent revision</b></div>${node('OC_NEGOTIATE')}<div class="node" style="border-style:dashed"><b>→ joins at “Create datasheet”</b></div></div>
    <div class="lane"><div class="lane-l">Not approved</div><div class="node" style="border-style:dashed;border-color:var(--bad)"><b style="color:var(--bad)">Management did not approve</b></div><div class="node" style="border-style:dashed"><b>→ redo from the start</b><span class="tiny muted">contact LL / termination notice</span></div></div>
  </div></div>
  <div class="small muted" style="font-weight:700;margin:0 0 8px">Agreement process</div>
  <div class="card"><div class="card-b pmap">
    <div class="lane"><div class="lane-l">1 · Draft done by LL</div>${mg}${['LL_DRAFT_TO_LEGAL', 'LEGAL_REVIEW', 'PASS_TO_LL', 'LL_PRINT_REVIEW'].map(k => node(k)).join('')}<div class="node" style="border-style:dashed"><b>→ joins at “Collect printed agreement”</b></div></div>
    <div class="lane"><div class="lane-l">2 · Draft done by Legal</div>${mg}${['LEGAL_DRAFT', 'DRAFT_POOL', 'LL_CONFIRM', 'PRINT_REQUEST'].map(k => node(k)).join('')}<div class="node" style="border-style:dashed;border-color:var(--bad)"><b style="color:var(--bad)">LL rejected draft</b><span class="tiny muted">→ back to Legal draft</span></div></div>
    <div class="lane"><div class="lane-l">Common · via Vendor</div>${['COLLECT_PRINTED', 'VENDOR_HANDOVER', 'VENDOR_SIGNING', 'COLLECT_SIGNED', 'LEGAL_HANDOVER'].map(k => node(k)).join('')}<div class="node" style="border-style:dashed"><b>→ Legal: stamp duty, signature & registration</b></div></div>
    <div class="lane"><div class="lane-l">Common · direct</div>${node('COLLECT_PRINTED')}${node('DIRECT_SIGN')}${node('LEGAL_HANDOVER')}<div class="node" style="border-style:dashed"><b>→ Legal: stamp duty, signature & registration</b></div></div>
    <div class="lane"><div class="lane-l">After handover to Legal</div>${['LG_STAMP_SIGN', 'LG_REGISTRATION', 'LG_REG_HANDOVER', 'SAQ_LL_COPY'].map(k => node(k)).join('')}<div class="node" style="border-color:var(--ok)"><b style="color:var(--ok)">Complete — master data updated</b><span class="tiny muted">new agreement dates</span></div></div>
  </div></div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><div class="card-h"><h3>Rules built into the system</h3></div><div class="card-b small" style="line-height:1.7">
      • All TATs are <b>working days</b>. Saturdays, Sundays and Sri Lankan public holidays (Poya days included) are skipped.<br>
      • Ticket details (site ID, name, agreement dates) are <b>locked</b> once submitted.<br>
      • Legal starts the Legal-draft ticket by submitting the <b>draft submitted date</b>; the ticket then drops into the <b>SAQ draft pool</b>.<br>
      • The SAQ officer who picks it from the pool <b>handles it to the end</b>.<br>
      • Print request, collecting printed copies and collecting signed copies are <b>runner-only</b> (Yasiru).<br>
      • Signing directly with the LL can be done by <b>any SAQ team member</b>.<br>
      • Legal is <b>read-only</b> except for its own draft / review steps.<br>
      • <b>Renewal / ownership change</b> cases are handled to the end by the SAQ officer who opens them; documents are collected by the <b>DOC runner</b>.<br>
      • The <b>datasheet</b> step records the agreement dates and rent, then sends the management sheet to Legal the same day. After Legal's draft, the ticket goes straight back to that officer (no pool).<br>
      • The person who did the last step (or the admin) can <b>revert</b> it, with a reason.</div></div>
    <div class="card"><div class="card-h"><h3>Working-day calculator</h3></div><div class="card-b"><div class="form-grid"><div class="field"><label>Start date</label><input class="input" type="date" id="cf" value="${todayISO()}"></div><div class="field"><label>Working days</label><input class="input" type="number" id="cn" value="10" min="0" max="365"></div></div><div class="banner" id="cr" style="margin:14px 0 0">…</div><div id="mini" style="margin-top:14px"></div></div></div>
  </div>`;
  $('#img').onclick = showFlowImage;
  const calc = async () => { const r = await api('GET', `/api/workdays?from=${$('#cf').value}&n=${$('#cn').value || 0}`); $('#cr').innerHTML = `${ic('cal')}<div>Due on <b>${fmtDate(r.due)}</b> (${new Date(r.due + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long' })})</div>`; miniCal($('#mini'), $('#cf').value, r.due); };
  $('#cf').onchange = calc; $('#cn').oninput = calc; calc();
}
function miniCal(el, from, to) {
  const hol = new Map(S.meta.holidays.map(h => [h.date, h.name]));
  const d0 = new Date(from + 'T00:00:00'); const y = d0.getFullYear(), m = d0.getMonth();
  const first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate(); const off = (first.getDay() + 6) % 7;
  const iso = d => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  let h = `<div class="small" style="font-weight:700;margin-bottom:6px">${first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</div><div class="cal">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<div class="h">${x}</div>`).join('')}${'<div></div>'.repeat(off)}`;
  for (let d = 1; d <= days; d++) { const s = iso(d), dow = (off + d - 1) % 7; h += `<div class="c ${dow > 4 ? 'we' : ''} ${hol.has(s) ? 'ho' : ''} ${s === to ? 'td' : ''} ${s === from ? 'td' : ''}" title="${esc(hol.get(s) || '')}">${d}</div>`; }
  el.innerHTML = h + `</div><div class="tiny muted" style="margin-top:6px"><span style="color:var(--bad)">■</span> public holiday · grey = weekend · outlined = start / due</div>`;
}

// ---------- Insights (admin)
async function pgInsights(pg) {
  if (!isAdmin()) { pg.innerHTML = `<div class="err">Insights are available to the administrator only.</div>`; return; }
  const d = await api('GET', '/api/insights');
  const k = d.kpi;
  pg.innerHTML = head('Insights', 'Process performance across every ticket — admin only.', `<button class="btn" id="dlx">${ic('down')} Full export (Excel)</button>`) + `
  <div class="kpis">
    ${kpi('Total tickets', k.total, 'list', 'info', `${k.legal_flow} Legal-draft · ${k.ll_flow} LL-draft · ${k.renewals} renewal · ${k.ownership} ownership`)}
    ${kpi('Open', k.open, 'clock', 'brand', `${k.overdue} overdue`)}
    ${kpi('Completed', k.completed, 'check', 'ok', `${k.vendor_route} via vendor · ${k.direct_route} direct`)}
    ${kpi('Avg cycle time', k.avg_cycle ?? '—', 'chart', 'accent', k.best_cycle != null ? `working days · best ${k.best_cycle}` : 'working days')}
    ${kpi('Steps on time', k.on_time != null ? k.on_time + '%' : '—', 'task', k.on_time >= 80 ? 'ok' : 'warn', 'Of all finished steps')}
    ${kpi('LL rejections', k.rejections, 'alert', 'bad', 'Drafts sent back')}
  </div>
  <div class="grid g2">
    <div class="card"><div class="card-h"><h3>Average time per stage vs TAT</h3><span class="small muted right">working days</span></div><div class="card-b" style="height:340px"><canvas id="c1" role="img" aria-label="Average working days per stage compared to TAT"></canvas></div></div>
    <div class="card"><div class="card-h"><h3>Tickets opened vs completed</h3><span class="small muted right">by month</span></div><div class="card-b" style="height:340px"><canvas id="c2" role="img" aria-label="Tickets opened and completed by month"></canvas></div></div>
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><div class="card-h"><h3>Stage scorecard</h3></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Stage</th><th>TAT</th><th>Done</th><th>Avg</th><th>Max</th><th>On time</th><th>Open now</th></tr></thead><tbody>
      ${d.stages.map(s => `<tr><td class="small"><b>${esc(s.label)}</b></td><td>${s.tat}</td><td>${s.done}</td><td>${s.avg ?? '—'}</td><td>${s.max ?? '—'}</td><td>${s.on_time == null ? '—' : `<span class="chip ${s.on_time >= 80 ? 'ok' : s.on_time >= 50 ? 'warn' : 'bad'}">${s.on_time}%</span>`}</td><td>${s.open || ''}</td></tr>`).join('')}
    </tbody></table></div></div>
    <div class="stack">
      <div class="card"><div class="card-h"><h3>People</h3></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Person</th><th>Open</th><th>Overdue</th><th>Avg step</th><th>On time</th></tr></thead><tbody>
        ${d.people.map(u => `<tr><td><div class="row" style="gap:8px">${avatar(u.name, 24)}<span class="small"><b>${esc(u.name)}</b> <span class="muted">${u.dept}</span></span></div></td><td>${u.open}</td><td>${u.overdue || ''}</td><td>${u.avg_step ?? '—'}</td><td>${u.on_time_pct == null ? '—' : u.on_time_pct + '%'}</td></tr>`).join('') || '<tr><td colspan=5 class="empty">No users yet</td></tr>'}
      </tbody></table></div></div>
      <div class="card"><div class="card-h"><h3>Oldest open tickets</h3></div>${ticketTable(d.oldest, { empty: 'No open tickets.' })}</div>
    </div>
  </div>`;
  bindRows(pg);
  $('#dlx').onclick = () => download(window.SAM.downloadFull);
  const draw = () => {
    S.chartRefs.forEach(c => c.destroy()); S.chartRefs = [];
    if (!window.Chart) return;
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    Chart.defaults.color = v('--muted'); Chart.defaults.borderColor = v('--line'); Chart.defaults.font.family = 'Inter';
    const st = d.stages.filter(s => s.done);
    S.chartRefs.push(new Chart($('#c1'), { type: 'bar', data: { labels: st.map(s => s.label), datasets: [
      { label: 'Average', data: st.map(s => s.avg), backgroundColor: st.map(s => s.avg > s.tat ? v('--bad') : v('--brand')), borderRadius: 6 },
      { label: 'TAT', data: st.map(s => s.tat), backgroundColor: v('--line2'), borderRadius: 6 }] },
      options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, scales: { x: { beginAtZero: true, grid: { color: v('--line') } }, y: { grid: { display: false }, ticks: { autoSkip: false, font: { size: 11 } } } } } }));
    S.chartRefs.push(new Chart($('#c2'), { type: 'bar', data: { labels: d.months.map(m => m.month), datasets: [
      { label: 'Opened', data: d.months.map(m => m.created), backgroundColor: v('--accent'), borderRadius: 6 },
      { label: 'Completed', data: d.months.map(m => m.completed), backgroundColor: v('--ok'), borderRadius: 6 }] },
      options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: v('--line') } }, x: { grid: { display: false } } } } }));
  };
  S.rerenderCharts = draw; draw();
}

// ---------- Admin
async function pgAdmin(pg) {
  if (!isAdmin()) { pg.innerHTML = `<div class="err">Admin only.</div>`; return; }
  const [{ users }] = await Promise.all([api('GET', '/api/admin/users')]);
  S.meta = await api('GET', '/api/meta');
  const st = S.meta.stages;
  pg.innerHTML = head('Admin settings', 'Access flags, Sri Lankan holiday calendar and stage TATs.') + `
  <div class="card" style="margin-bottom:16px"><div class="card-h">${ic('user', 'width=18')}<h3>Users</h3><span class="small muted right">Users edit their own details. Admin controls access only.</span></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Name</th><th>Email</th><th>Department</th><th title="Can do print/collect steps">Runner (Yasiru)</th><th>Active</th><th></th></tr></thead><tbody>
    ${users.map(u => `<tr data-u="${u.id}"><td><div class="row" style="gap:8px">${avatar(u.name, 26)}<b class="small">${esc(u.name)}</b></div></td><td class="small">${esc(u.email)}</td>
      <td>${u.dept === 'ADMIN' ? '<span class="chip accent">Admin</span>' : `<select class="input" style="padding:5px 8px;width:auto" data-k="dept"><option ${u.dept === 'SAQ' ? 'selected' : ''}>SAQ</option><option ${u.dept === 'LEGAL' ? 'selected' : ''}>LEGAL</option></select>`}</td>
      <td>${u.dept === 'SAQ' ? `<label class="switch"><input type="checkbox" data-k="is_runner" ${u.is_runner ? 'checked' : ''}><span></span></label>` : ''}</td>
      <td>${u.dept === 'ADMIN' ? '' : `<label class="switch"><input type="checkbox" data-k="active" ${u.active ? 'checked' : ''}><span></span></label>`}</td>
      <td>${u.dept === 'ADMIN' ? '' : `<button class="btn sm" data-reset>Reset password</button>`}</td></tr>`).join('')}
  </tbody></table></div></div>
  <div class="grid g2">
    <div class="card"><div class="card-h">${ic('clock', 'width=18')}<h3>Stage TATs (working days)</h3></div><form class="card-b" id="tatf"><div class="form-grid">
      ${Object.entries(st).filter(([k]) => k !== 'COMPLETED').map(([k, s]) => `<div class="field"><label>${esc(s.label)}</label><input class="input" type="number" min="1" max="60" name="${k}" value="${s.tat}"></div>`).join('')}
      </div><div class="row" style="margin-top:14px"><span class="tiny muted">New TATs apply to stages that start after saving.</span><button class="btn primary right">Save TATs</button></div></form></div>
    <div class="card"><div class="card-h">${ic('cal', 'width=18')}<h3>Sri Lankan public holidays</h3><span class="chip right">${S.meta.holidays.length}</span></div><div class="card-b">
      <form id="holf" class="row wrap" style="margin-bottom:12px"><input class="input" type="date" name="date" required style="width:auto"><input class="input grow" name="name" placeholder="Holiday name (e.g. Special Bank Holiday)" required><button class="btn primary">Add</button></form>
      <div style="max-height:520px;overflow:auto"><table class="tbl"><tbody>${S.meta.holidays.map(h => `<tr><td class="small mono">${h.date}</td><td class="small">${esc(h.name)}</td><td><button class="btn ghost sm" data-del="${h.date}" title="Remove">✕</button></td></tr>`).join('')}</tbody></table></div>
    </div></div>
  </div>`;
  $$('tr[data-u]', pg).forEach(tr => {
    const id = tr.dataset.u;
    $$('[data-k]', tr).forEach(inp => inp.onchange = async () => {
      try { await api('PUT', `/api/admin/users/${id}`, { [inp.dataset.k]: inp.type === 'checkbox' ? inp.checked : inp.value }); toast('Saved', 'ok'); S.meta = await api('GET', '/api/meta'); }
      catch (e) { toast(e.message, 'bad'); }
    });
    const rb = $('[data-reset]', tr);
    if (rb) rb.onclick = () => {
      const m = modal(`<div class="card-h"><h3>Reset password</h3></div><form class="card-b stack" id="rpf"><div class="field"><label>New temporary password</label><input class="input" name="p" type="text" minlength="4" required></div><div class="row"><button type="button" class="btn right" data-close>Cancel</button><button class="btn primary">Reset</button></div></form>`);
      $('#rpf', m.el).onsubmit = async e => { e.preventDefault(); try { await api('PUT', `/api/admin/users/${id}`, { reset_password: e.target.p.value }); m.close(); toast('Password reset', 'ok'); } catch (er) { toast(er.message, 'bad'); } };
    };
  });
  $('#tatf').onsubmit = async e => { e.preventDefault(); await api('PUT', '/api/admin/tat', Object.fromEntries(new FormData(e.target))); S.meta = await api('GET', '/api/meta'); toast('TATs saved', 'ok'); };
  $('#holf').onsubmit = async e => { e.preventDefault(); try { await api('POST', '/api/admin/holidays', Object.fromEntries(new FormData(e.target))); toast('Holiday added', 'ok'); route(); } catch (er) { toast(er.message, 'bad'); } };
  $$('[data-del]', pg).forEach(b => b.onclick = async () => { if (!confirm(`Remove holiday ${b.dataset.del}?`)) return; await api('DELETE', `/api/admin/holidays/${b.dataset.del}`); route(); });
}

// ---------- Profile
async function pgProfile(pg) {
  const u = S.user;
  pg.innerHTML = head('My profile', 'You can update only your own details. Nobody else can change them.') + `
  <div class="grid g2"><div class="card"><div class="card-h">${avatar(u.name)}<div><h3>${esc(u.name)}</h3><div class="small muted">${esc(u.email)}</div></div></div><form class="card-b stack" id="pf">
    <div class="form-grid"><div class="field"><label>Full name</label><input class="input" name="name" value="${esc(u.name)}" required></div>
    <div class="field"><label>Designation</label><input class="input" name="designation" value="${esc(u.designation || '')}"></div>
    <div class="field"><label>Phone</label><input class="input" name="phone" value="${esc(u.phone || '')}"></div>
    <div class="field"><label>Department</label><input class="input" value="${esc(u.dept)}${u.is_runner ? ' · Runner' : ''}" disabled></div></div>
    <div class="muted small" style="font-weight:700;margin-top:6px">Change password (optional)</div>
    <div class="form-grid"><div class="field"><label>Current password</label><input class="input" type="password" name="current_password" autocomplete="current-password"></div><div class="field"><label>New password</label><input class="input" type="password" name="new_password" autocomplete="new-password" minlength="4"></div></div>
    <div id="perr"></div><div class="row"><button class="btn primary right">Save changes</button></div></form></div>
    <div class="card"><div class="card-h"><h3>Your access</h3></div><div class="card-b small" style="line-height:1.8">${u.dept === 'ADMIN' ? 'Administrator — full access, insights, user access flags, holidays and TAT settings. Can act on any step.' : u.dept === 'SAQ' ? `SAQ officer — submit management sheets, pick drafts from the pool, handle your tickets to the end, monitor the vendor, download the master sheet.${u.is_runner ? '<br><b>Runner:</b> you handle print requests, collecting printed and signed agreements.' : ''}` : 'Legal — create drafts (submit draft date) and review LL drafts. Everything else is read-only.'}</div></div></div>`;
  $('#pf').onsubmit = async e => {
    e.preventDefault();
    try { const r = await api('PUT', '/api/me', Object.fromEntries(new FormData(e.target))); S.user = r.user; toast('Profile updated', 'ok'); renderShell(); route(); }
    catch (er) { $('#perr').innerHTML = `<div class="err">${esc(er.message)}</div>`; }
  };
}

// ---------------------------------------------------------------- BOOT
async function boot() {
  const me = await api('GET', '/api/me');
  if (!me.user) return renderAuth();
  S.user = me.user;
  S.meta = await api('GET', '/api/meta');
  renderShell();
  if (!location.hash || location.hash === '#/') location.hash = '#/dashboard'; else route();
  if (!S.subscribed) { S.subscribed = true; window.SAM.backend.subscribe(onRemoteChange); }
}
// another user (or tab) changed something: reload data, refresh the page unless the user is typing
let rcTimer = null;
function onRemoteChange() {
  clearTimeout(rcTimer);
  rcTimer = setTimeout(async () => {
    if (!S.user) return;
    try { await window.SAM.refresh(); S.meta = await api('GET', '/api/meta'); } catch (e) { return; }
    const a = document.activeElement;
    const typing = a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) || $('#modal-root').innerHTML;
    if (typing) refreshCounts(); else route();
  }, 400);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { $$('.theme-ic').forEach(el => el.innerHTML = ic(curTheme() === 'dark' ? 'sun' : 'moon')); S.rerenderCharts && S.rerenderCharts(); });
boot().catch(() => renderAuth());
})();
