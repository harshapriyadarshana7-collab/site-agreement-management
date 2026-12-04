/* Site Agreement Management - workflow engine, working-day calendar and the in-browser "API".
   All reads are computed here from a snapshot of the database; all writes go to the backend
   (assets/api-supabase.js = live, assets/api-demo.js = browser-only demo). */
window.SAM = window.SAM || {};
(function (M) {
  'use strict';

  // ------------------------------------------------------------------ workflow (from the block diagram)
  // role: LEGAL = Legal dept, HANDLER = SAQ officer owning the ticket, RUNNER = Yasiru, SAQ_ANY = any SAQ member
  const STAGES = {
    LEGAL_DRAFT: { label: 'Legal to create draft agreement', role: 'LEGAL', tat: 3, hint: 'Legal prepares the draft from the management sheet and submits the draft date.' },
    DRAFT_POOL: { label: 'Agreement received - SAQ pool', role: 'SAQ_ANY', tat: 1, hint: 'Draft is in the SAQ pool. The SAQ officer who picks it handles it until the end.' },
    LL_CONFIRM: { label: 'Draft confirmation with Landlord', role: 'HANDLER', tat: 10, hint: 'Confirm the draft with the landlord. If the landlord rejects, it goes back to Legal.' },
    LL_DRAFT_TO_LEGAL: { label: 'Get LL draft & pass to Legal', role: 'HANDLER', tat: 1, hint: 'SAQ gets the draft from the landlord and passes it to Legal.' },
    LEGAL_REVIEW: { label: 'Legal to review LL draft', role: 'LEGAL', tat: 3, hint: "Legal reviews the landlord's draft and submits the review date." },
    PASS_TO_LL: { label: 'SAQ to pass reviewed draft to LL', role: 'HANDLER', tat: 1, hint: 'Send the Legal-reviewed draft back to the landlord.' },
    LL_PRINT_REVIEW: { label: 'LL will print and review', role: 'HANDLER', tat: 5, hint: 'Landlord prints and reviews. Follow up until the printed copy is ready.' },
    PRINT_REQUEST: { label: 'Request Legal to print', role: 'RUNNER', tat: 1, hint: 'Only the document runner (Yasiru) requests Legal to print the agreement.' },
    COLLECT_PRINTED: { label: 'Collect printed agreement', role: 'RUNNER', tat: 2, hint: 'Runner collects the printed agreement, then chooses the signing route.' },
    VENDOR_HANDOVER: { label: 'Hand over to Vendor (Techno)', role: 'HANDLER', tat: 2, hint: 'Hand the printed agreement to the vendor Techno for landlord signature.' },
    VENDOR_SIGNING: { label: 'LL signing via Vendor (Techno)', role: 'HANDLER', tat: 14, hint: "Vendor gets the landlord's signature within 14 days. SAQ monitors the vendor." },
    COLLECT_SIGNED: { label: 'Collect signed agreement', role: 'RUNNER', tat: 1, hint: 'Runner (Yasiru) collects the signed agreement within 24 hours.' },
    DIRECT_SIGN: { label: 'Sign contract directly with LL', role: 'SAQ_ANY', tat: 14, hint: "Any SAQ team member can get the landlord's signature directly." },
    LEGAL_HANDOVER: { label: 'Hand over to Legal', role: 'HANDLER', tat: 2, hint: 'Hand the signed agreement over to Legal. This completes the ticket.' },
    COMPLETED: { label: 'Completed', role: null, tat: 0, hint: 'Recorded in the master sheet.' },
  };
  // stage -> [action, label, next stage, button style, needs a note]
  const ACTIONS = {
    LEGAL_DRAFT: [['submit_draft', 'Submit draft (draft submitted date)', 'DRAFT_POOL', 'primary', false]],
    DRAFT_POOL: [['claim', 'Pick from pool & handle', 'LL_CONFIRM', 'primary', false]],
    LL_CONFIRM: [['ll_accept', 'Landlord confirmed the draft', 'PRINT_REQUEST', 'primary', false],
      ['ll_reject', 'Landlord rejected - back to Legal', 'LEGAL_DRAFT', 'danger', true]],
    LL_DRAFT_TO_LEGAL: [['passed_legal', 'Draft passed to Legal', 'LEGAL_REVIEW', 'primary', false]],
    LEGAL_REVIEW: [['review_done', 'Submit review (review completed date)', 'PASS_TO_LL', 'primary', false]],
    PASS_TO_LL: [['passed_ll', 'Reviewed draft passed to LL', 'LL_PRINT_REVIEW', 'primary', false]],
    LL_PRINT_REVIEW: [['ll_printed', 'LL printed & reviewed', 'COLLECT_PRINTED', 'primary', false],
      ['ll_reject2', 'LL rejected - back to Legal review', 'LL_DRAFT_TO_LEGAL', 'danger', true]],
    PRINT_REQUEST: [['print_requested', 'Print requested from Legal', 'COLLECT_PRINTED', 'primary', false]],
    COLLECT_PRINTED: [['to_vendor', 'Collected - send via Vendor (Techno)', 'VENDOR_HANDOVER', 'primary', false],
      ['direct', 'Collected - sign directly with LL', 'DIRECT_SIGN', 'secondary', false]],
    VENDOR_HANDOVER: [['vendor_handed', 'Handed over to Techno', 'VENDOR_SIGNING', 'primary', false]],
    VENDOR_SIGNING: [['vendor_signed', 'Signed by LL (vendor returned)', 'COLLECT_SIGNED', 'primary', false]],
    COLLECT_SIGNED: [['signed_collected', 'Signed agreement collected', 'LEGAL_HANDOVER', 'primary', false]],
    DIRECT_SIGN: [['direct_signed', 'Signed directly by LL', 'LEGAL_HANDOVER', 'primary', false]],
    LEGAL_HANDOVER: [['legal_handed', 'Handed over to Legal - complete', 'COMPLETED', 'success', false]],
  };
  const FLOWS = { LEGAL: 'Draft done by Legal', LL: 'Draft done by LL (Landlord)' };
  const PATHS = {
    LEGAL: ['MGMT_SHEET', 'LEGAL_DRAFT', 'DRAFT_POOL', 'LL_CONFIRM', 'PRINT_REQUEST', 'COLLECT_PRINTED', 'SIGNING', 'LEGAL_HANDOVER', 'COMPLETED'],
    LL: ['MGMT_SHEET', 'LL_DRAFT_TO_LEGAL', 'LEGAL_REVIEW', 'PASS_TO_LL', 'LL_PRINT_REVIEW', 'COLLECT_PRINTED', 'SIGNING', 'LEGAL_HANDOVER', 'COMPLETED'],
  };
  const ADMIN_EMAIL = 'harshap@hutchison.lk';
  const MGMT_LABEL = 'Management sheet sent to Legal';

  // ------------------------------------------------------------------ working-day calendar (dates are 'YYYY-MM-DD')
  const todayISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
  const D = s => new Date(s + 'T00:00:00Z');
  const iso = d => d.toISOString().slice(0, 10);
  const plus = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  let HOL = new Set();
  const isWd = s => { const w = D(s).getUTCDay(); return w !== 0 && w !== 6 && !HOL.has(s); };
  const addWd = (s, n) => { let x = s, c = 0; while (c < n) { x = plus(x, 1); if (isWd(x)) c++; } return x; };
  const wdBetween = (a, b) => { if (!a || !b || b <= a) return 0; let c = 0, x = a; while (x < b) { x = plus(x, 1); if (isWd(x)) c++; } return c; };
  const calDays = (a, b) => Math.round((D(b) - D(a)) / 864e5);
  const validDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(D(s));

  // ------------------------------------------------------------------ snapshot + helpers
  M.db = { profiles: [], tickets: [], runs: [], events: [], holidays: [], settings: {} };
  M.me = null;
  const db = () => M.db;
  const tatFor = st => { const v = db().settings['tat_' + st]; return v ? +v : STAGES[st].tat; };
  const isAdmin = u => u && u.dept === 'ADMIN';
  const isSAQ = u => u && (u.dept === 'SAQ' || isAdmin(u));
  const userName = id => { if (!id) return null; const p = db().profiles.find(x => x.id === id); return p ? p.name : 'Unknown'; };
  const anyRunner = () => db().profiles.some(p => p.is_runner && p.active);
  const runsOf = id => db().runs.filter(r => r.ticket_id === id).sort((a, b) => a.id - b.id);
  const openRun = id => { const r = runsOf(id).filter(x => !x.ended_on); return r[r.length - 1]; };

  function canAct(u, t, stage) {
    if (!u || t.status !== 'OPEN' || stage !== t.stage) return false;
    if (isAdmin(u)) return true;
    const role = STAGES[stage].role;
    if (role === 'LEGAL') return u.dept === 'LEGAL';
    if (role === 'SAQ_ANY') return u.dept === 'SAQ';
    if (role === 'HANDLER') return u.dept === 'SAQ' && t.handler_id === u.id;
    if (role === 'RUNNER') { if (u.dept !== 'SAQ') return false; return anyRunner() ? !!u.is_runner : t.handler_id === u.id; }
    return false;
  }

  function ticketDict(t, detail) {
    const today = todayISO();
    const run = t.status === 'OPEN' ? openRun(t.id) : null;
    const end = t.completed_on || today;
    const d = Object.assign({}, t, {
      flow_label: FLOWS[t.flow], created_by_name: userName(t.created_by), handler_name: userName(t.handler_id),
      stage_label: STAGES[t.stage].label, stage_role: STAGES[t.stage].role,
      total_age: wdBetween(t.received_on, end), calendar_age: calDays(t.received_on, end),
    });
    if (run) {
      d.stage_started_on = run.started_on; d.stage_due_on = run.due_on; d.stage_tat = run.tat;
      d.stage_age = wdBetween(run.started_on, today); d.overdue = today > run.due_on;
      d.days_left = run.due_on >= today ? wdBetween(today, run.due_on) : -wdBetween(run.due_on, today);
      d.owner_id = run.owner_id;
    }
    if (detail) {
      d.runs = runsOf(t.id).map(r => Object.assign({}, r, {
        label: STAGES[r.stage] ? STAGES[r.stage].label : MGMT_LABEL, actor_name: userName(r.actor_id),
        live_elapsed: r.ended_on ? r.elapsed : wdBetween(r.started_on, today),
      }));
      d.events = db().events.filter(e => e.ticket_id === t.id).sort((a, b) => b.id - a.id).map(e => Object.assign({}, e, { user_name: userName(e.user_id) }));
      d.actions = t.status === 'OPEN' && canAct(M.me, t, t.stage) ? (ACTIONS[t.stage] || []).map(a => ({ key: a[0], label: a[1], next: a[2], style: a[3], needs_note: a[4] })) : [];
      // the most recent completed step, which its doer (or the admin) may revert
      const last = runsOf(t.id).filter(r => r.ended_on && r.outcome && r.stage !== 'MGMT_SHEET').pop();
      if (last) {
        const act = (ACTIONS[last.stage] || []).find(a => a[0] === last.outcome);
        d.revert = {
          run_id: last.id, stage: last.stage, stage_label: STAGES[last.stage].label, ended_on: last.ended_on,
          label: last.outcome === 'submit_draft' && t.stage === 'LL_CONFIRM' ? 'Revised draft submitted' : (act ? act[1] : last.outcome),
          actor_name: userName(last.actor_id), can: !!M.me && (isAdmin(M.me) || last.actor_id === M.me.id),
        };
      }
      d.stage_hint = STAGES[t.stage].hint;
      d.path = PATHS[t.flow];
    }
    return d;
  }

  function agingRows() {
    const open = db().tickets.filter(t => t.status === 'OPEN').map(t => [t, ticketDict(t)]);
    return db().profiles.filter(p => p.active && p.dept !== 'ADMIN').sort((a, b) => (a.dept + a.name).localeCompare(b.dept + b.name)).map(us => {
      const pending = us.dept === 'LEGAL' ? open.filter(([t]) => STAGES[t.stage].role === 'LEGAL').map(x => x[1])
        : open.filter(([t]) => t.handler_id === us.id || (us.is_runner && STAGES[t.stage].role === 'RUNNER')).map(x => x[1]);
      const ages = pending.map(d => d.stage_age);
      const b = { b0: 0, b1: 0, b2: 0, b3: 0 };
      ages.forEach(a => b[a <= 2 ? 'b0' : a <= 5 ? 'b1' : a <= 10 ? 'b2' : 'b3']++);
      const done = db().runs.filter(r => r.actor_id === us.id && r.ended_on && r.stage !== 'MGMT_SHEET');
      const ok = done.filter(r => r.on_time).length;
      const oldest = pending.slice().sort((x, y) => y.stage_age - x.stage_age)[0];
      return {
        id: us.id, name: us.name, dept: us.dept, is_runner: !!us.is_runner, open: pending.length,
        overdue: pending.filter(d => d.overdue).length, avg_age: ages.length ? Math.round(ages.reduce((s, a) => s + a, 0) / ages.length * 10) / 10 : 0,
        max_age: ages.length ? Math.max(...ages) : 0, oldest: oldest ? oldest.ref : null, buckets: b, steps_done: done.length,
        on_time_pct: done.length ? Math.round(100 * ok / done.length) : null,
        avg_step: done.length ? Math.round(done.reduce((s, r) => s + (r.elapsed || 0), 0) / done.length * 10) / 10 : null,
      };
    });
  }

  function masterRows() {
    return db().tickets.filter(t => t.status === 'COMPLETED').sort((a, b) => (b.completed_on || '').localeCompare(a.completed_on || '')).map(t => {
      const rmap = {}; runsOf(t.id).forEach(r => { rmap[r.stage] = r.ended_on; });
      return {
        id: t.id, ref: t.ref, site_id: t.site_id, site_name: t.site_name, flow: FLOWS[t.flow], agr_start: t.agr_start, agr_end: t.agr_end,
        received_on: t.received_on, draft_on: rmap.LEGAL_DRAFT || rmap.LEGAL_REVIEW || null,
        sign_route: t.sign_route === 'VENDOR' ? 'Vendor (Techno)' : t.sign_route === 'DIRECT' ? 'Direct with LL' : '',
        handler: userName(t.handler_id), requested_by: userName(t.created_by), revisions: t.revisions,
        completed_on: t.completed_on, working_days: wdBetween(t.received_on, t.completed_on),
      };
    });
  }

  // ------------------------------------------------------------------ Excel (SheetJS)
  function saveXlsx(sheets, name) {
    if (!window.XLSX) throw new Error('Excel library did not load. Check your internet connection.');
    const wb = XLSX.utils.book_new();
    sheets.forEach(([title, rows, widths]) => {
      const ws = XLSX.utils.aoa_to_sheet(rows);
      if (widths) ws['!cols'] = widths.map(w => ({ wch: w }));
      XLSX.utils.book_append_sheet(wb, ws, title);
    });
    XLSX.writeFile(wb, name);
  }
  M.downloadMaster = function () {
    if (!isSAQ(M.me)) throw new Error('Only SAQ team members can download the master sheet.');
    const head = ['Ticket Ref', 'Site ID', 'Site Name', 'Process', 'Agreement Start', 'Agreement End', 'Mgmt Sheet / Draft Received',
      'Draft / Review Date', 'Signing Route', 'SAQ Handler', 'Requested By', 'LL Rejections', 'Completed On', 'Total Working Days'];
    const rows = masterRows().map(r => [r.ref, r.site_id, r.site_name, r.flow, r.agr_start, r.agr_end, r.received_on, r.draft_on || '',
      r.sign_route, r.handler || '', r.requested_by || '', r.revisions, r.completed_on, r.working_days]);
    saveXlsx([['Agreement Master', [['Site Agreement Management - Agreement Master Sheet'], [`Generated ${todayISO()} (Asia/Colombo) by ${M.me.name}`], [], head, ...rows],
      [16, 12, 28, 24, 15, 15, 18, 16, 18, 22, 22, 12, 15, 14]]], `Agreement_Master_${todayISO()}.xlsx`);
  };
  M.downloadFull = function () {
    if (!isAdmin(M.me)) throw new Error('Admin only.');
    const t = db().tickets.slice().sort((a, b) => a.id - b.id).map(x => { const d = ticketDict(x); return [d.ref, d.flow_label, d.site_id, d.site_name, d.agr_start, d.agr_end, d.received_on, d.stage_label, d.status, d.handler_name || '', d.created_by_name || '', d.revisions, d.total_age, d.completed_on || '']; });
    const r = db().runs.slice().sort((a, b) => a.id - b.id).map(x => { const tk = db().tickets.find(y => y.id === x.ticket_id) || {}; return [tk.ref, STAGES[x.stage] ? STAGES[x.stage].label : MGMT_LABEL, x.started_on, x.due_on, x.tat, x.ended_on || '', x.elapsed == null ? '' : x.elapsed, x.on_time == null ? '' : (x.on_time ? 'Yes' : 'No'), userName(x.actor_id) || '', x.outcome || '']; });
    saveXlsx([
      ['Tickets', [['Ref', 'Process', 'Site ID', 'Site Name', 'Agr Start', 'Agr End', 'Received', 'Stage', 'Status', 'Handler', 'Requested By', 'LL Rejections', 'Working-day age', 'Completed On'], ...t], Array(14).fill(18)],
      ['Stage Log', [['Ref', 'Stage', 'Started', 'Due', 'TAT (wd)', 'Ended', 'Elapsed (wd)', 'On time', 'Done by', 'Outcome'], ...r], Array(10).fill(18)],
    ], `SAM_Full_Export_${todayISO()}.xlsx`);
  };

  // ------------------------------------------------------------------ data refresh
  M.refresh = async function () {
    M.db = await M.backend.fetchAll();
    HOL = new Set(M.db.holidays.map(h => h.date));
    if (M.me) M.me = M.db.profiles.find(p => p.id === M.me.id) || M.me;
  };
  const pub = u => u && ({ id: u.id, email: u.email, name: u.name, dept: u.dept, is_runner: !!u.is_runner, phone: u.phone || '', designation: u.designation || '', active: !!u.active });
  const err = (m, status) => { const e = new Error(m); e.status = status; throw e; };
  const need = () => { if (!M.me) err('Please sign in.', 401); };
  const needAdmin = () => { need(); if (!isAdmin(M.me)) err('Admin only.', 403); };

  // ------------------------------------------------------------------ the in-browser API (same endpoints the old server had)
  M.request = async function (method, url, body) {
    const u = new URL(url, location.origin);
    const p = u.pathname.replace(/^\/api\//, '').split('/');
    const q = k => u.searchParams.get(k);
    body = body || {};
    const B = M.backend;
    const R = method + ' ' + p.map(s => /^\d+$/.test(s) ? ':id' : s).join('/');

    switch (true) {
      case R === 'GET me':
        if (!M.me) { M.me = await B.session(); if (M.me) await M.refresh(); }
        if (M.me && !M.me.active) { await B.logout(); M.me = null; }
        return { user: pub(M.me) };
      case R === 'POST login': {
        const email = String(body.email || '').trim().toLowerCase();
        M.me = await B.login(email, body.password || '');
        if (!M.me.active) { await B.logout(); M.me = null; err('This account is disabled. Contact the administrator.'); }
        await M.refresh();
        return { user: pub(M.me) };
      }
      case R === 'POST signup': {
        const name = String(body.name || '').trim(), email = String(body.email || '').trim().toLowerCase(), dept = String(body.dept || '').toUpperCase();
        if (name.length < 2) err('Please enter your full name.');
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) err('Please enter a valid email address.');
        if (!['SAQ', 'LEGAL'].includes(dept)) err('Select your department (SAQ or Legal).');
        if (String(body.password || '').length < 4) err('Password must be at least 4 characters.');
        M.me = await B.signup({ name, email, dept, password: body.password });
        await M.refresh();
        return { user: pub(M.me) };
      }
      case R === 'POST logout': await B.logout(); M.me = null; return { ok: true };
      case R === 'PUT me': {
        need();
        const name = String(body.name || M.me.name).trim();
        if (name.length < 2) err('Name is too short.');
        if (body.new_password) {
          if (String(body.new_password).length < 4) err('New password must be at least 4 characters.');
          await B.changePassword(M.me.email, body.current_password || '', body.new_password);
        }
        await B.call('update_profile', { name, phone: String(body.phone || '').slice(0, 30), designation: String(body.designation || '').slice(0, 80) });
        await M.refresh();
        return { user: pub(M.me) };
      }
      case R === 'GET meta': {
        need();
        const stages = {}; Object.keys(STAGES).forEach(k => { stages[k] = Object.assign({}, STAGES[k], { tat: k === 'COMPLETED' ? 0 : tatFor(k) }); });
        return { stages, flows: FLOWS, holidays: db().holidays.slice().sort((a, b) => a.date.localeCompare(b.date)), today: todayISO(), runner_configured: anyRunner(), mode: B.mode };
      }
      case R === 'GET workdays': {
        need();
        const from = validDate(q('from')) ? q('from') : todayISO();
        const n = Math.max(0, Math.min(365, parseInt(q('n') || '1', 10) || 0));
        return { due: addWd(from, n) };
      }
      case R === 'GET dashboard': return dashboard();
      case R === 'GET tickets': return listTickets(q('scope') || 'all', (q('q') || '').trim().toUpperCase());
      case R === 'GET tickets/:id': {
        need();
        const t = db().tickets.find(x => x.id === +p[1]); if (!t) err('Ticket not found.', 404);
        return { ticket: ticketDict(t, true) };
      }
      case R === 'POST tickets': {
        need();
        if (!isSAQ(M.me)) err('Only SAQ officers can submit management sheets.', 403);
        const f = {
          flow: String(body.flow || '').toUpperCase(), site_id: String(body.site_id || '').trim().toUpperCase(), site_name: String(body.site_name || '').trim(),
          agr_start: body.agr_start, agr_end: body.agr_end, received_on: body.received_on || todayISO(), remarks: String(body.remarks || '').trim().slice(0, 1000),
        };
        if (!FLOWS[f.flow]) err('Select the request type.');
        if (!f.site_id || !f.site_name) err('Site ID and Site Name are required.');
        if (!validDate(f.agr_start) || !validDate(f.agr_end)) err('Agreement start and end dates are required.');
        if (f.agr_end <= f.agr_start) err('Agreement end date must be after the start date.');
        if (!validDate(f.received_on) || f.received_on > todayISO()) err('Received date cannot be in the future.');
        const dup = db().tickets.find(t => t.site_id === f.site_id && t.status === 'OPEN');
        if (dup) err(`Site ${f.site_id} already has an open ticket (${dup.ref}).`, 409);
        const id = await B.call('create_ticket', f);
        await M.refresh();
        return { ticket: ticketDict(db().tickets.find(x => x.id === +id), true) };
      }
      case R === 'POST tickets/:id/action': {
        need();
        await B.call('ticket_action', { id: +p[1], action: body.action, date: body.date || todayISO(), note: String(body.note || '').trim().slice(0, 2000) });
        await M.refresh();
        return { ticket: ticketDict(db().tickets.find(x => x.id === +p[1]), true) };
      }
      case R === 'POST tickets/:id/revert': {
        need();
        const note = String(body.note || '').trim(); if (!note) err('Please give a reason for the revert.');
        await B.call('revert_last', { id: +p[1], note: note.slice(0, 2000) });
        await M.refresh();
        return { ticket: ticketDict(db().tickets.find(x => x.id === +p[1]), true) };
      }
      case R === 'POST tickets/:id/comment': {
        need();
        const note = String(body.note || '').trim(); if (!note) err('Comment is empty.');
        await B.call('add_comment', { id: +p[1], note: note.slice(0, 2000) });
        await M.refresh();
        return { ticket: ticketDict(db().tickets.find(x => x.id === +p[1]), true) };
      }
      case R === 'GET aging': need(); return { users: agingRows() };
      case R === 'GET notifications': return notifications();
      case R === 'GET master': need(); return { rows: masterRows(), can_download: isSAQ(M.me) };
      case R === 'GET insights': return insights();
      case R === 'GET admin/users': needAdmin(); return { users: db().profiles.slice().sort((a, b) => (a.dept + a.name).localeCompare(b.dept + b.name)).map(x => Object.assign(pub(x), { created_at: x.created_at })) };
      default:
        if (method === 'PUT' && p[0] === 'admin' && p[1] === 'users') {
          needAdmin();
          if (body.reset_password !== undefined) {
            if (String(body.reset_password).length < 4) err('Password must be at least 4 characters.');
            await B.call('admin_reset_password', { id: p[2], password: body.reset_password });
          } else {
            await B.call('admin_update_user', { id: p[2], dept: body.dept ?? null, is_runner: body.is_runner ?? null, active: body.active ?? null });
          }
          await M.refresh();
          return { ok: true };
        }
        if (method === 'POST' && p[0] === 'admin' && p[1] === 'tickets' && p[3] === 'reassign') {
          needAdmin();
          await B.call('admin_reassign', { id: +p[2], handler_id: body.handler_id, note: String(body.note || '').slice(0, 500) });
          await M.refresh();
          return { ok: true };
        }
        if (p[0] === 'admin' && p[1] === 'holidays') {
          needAdmin();
          if (method === 'POST') {
            if (!validDate(body.date) || !String(body.name || '').trim()) err('Date and name are required.');
            await B.call('admin_add_holiday', { date: body.date, name: String(body.name).trim().slice(0, 100) });
          } else await B.call('admin_delete_holiday', { date: p[2] });
          await M.refresh();
          return { ok: true };
        }
        if (method === 'PUT' && p[0] === 'admin' && p[1] === 'tat') {
          needAdmin();
          const tats = {};
          Object.keys(body).forEach(k => { const n = parseInt(body[k], 10); if (STAGES[k] && k !== 'COMPLETED' && n > 0 && n <= 60) tats[k] = n; });
          await B.call('admin_set_tat', { tats });
          await M.refresh();
          return { ok: true };
        }
        err('Not found: ' + method + ' ' + url, 404);
    }
  };

  function listTickets(scope, qs) {
    need();
    const u = M.me;
    const out = db().tickets.slice().sort((a, b) => b.id - a.id).filter(t => {
      if (scope === 'mine' && !(t.handler_id === u.id || t.created_by === u.id)) return false;
      if (scope === 'pool' && t.stage !== 'DRAFT_POOL') return false;
      if (scope === 'action' && !(t.status === 'OPEN' && canAct(u, t, t.stage))) return false;
      if (scope === 'open' && t.status !== 'OPEN') return false;
      if (scope === 'vendor' && !['VENDOR_HANDOVER', 'VENDOR_SIGNING'].includes(t.stage)) return false;
      if (scope === 'completed' && t.status !== 'COMPLETED') return false;
      if (qs && !(t.site_id + t.site_name + t.ref).toUpperCase().includes(qs)) return false;
      return true;
    }).map(t => Object.assign(ticketDict(t), { can_act: t.status === 'OPEN' && canAct(u, t, t.stage) }));
    return { tickets: out };
  }

  function dashboard() {
    need();
    const u = M.me, rows = db().tickets, today = todayISO();
    const open = rows.filter(t => t.status === 'OPEN').map(t => ticketDict(t));
    const mine = open.filter(d => d.handler_id === u.id || d.created_by === u.id);
    const action = rows.filter(t => t.status === 'OPEN' && canAct(u, t, t.stage)).map(t => ticketDict(t));
    const by_stage = {}; open.forEach(d => { by_stage[d.stage] = (by_stage[d.stage] || 0) + 1; });
    const expiring = rows.filter(t => t.status === 'COMPLETED').map(t => ({ id: t.id, ref: t.ref, site_id: t.site_id, site_name: t.site_name, agr_end: t.agr_end, days: calDays(today, t.agr_end) }))
      .filter(x => x.days <= 180).sort((a, b) => a.days - b.days);
    return {
      counts: {
        open: open.length, mine: mine.length, action: action.length, pool: open.filter(d => d.stage === 'DRAFT_POOL').length,
        overdue: open.filter(d => d.overdue).length, my_overdue: action.filter(d => d.overdue).length,
        vendor: open.filter(d => ['VENDOR_HANDOVER', 'VENDOR_SIGNING'].includes(d.stage)).length,
        completed: rows.filter(t => t.status === 'COMPLETED').length,
        done_month: rows.filter(t => t.completed_on && t.completed_on.slice(0, 7) === today.slice(0, 7)).length,
      },
      action: action.sort((a, b) => (a.days_left || 0) - (b.days_left || 0)).slice(0, 12),
      mine: mine.sort((a, b) => (b.stage_age || 0) - (a.stage_age || 0)).slice(0, 12),
      by_stage, expiring: expiring.slice(0, 8),
      holidays: db().holidays.filter(h => h.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4),
      is_working_day: isWd(today),
    };
  }

  function notifications() {
    need();
    const u = M.me, tk = {}; db().tickets.forEach(t => { tk[t.id] = t; });
    const legalStages = ['LEGAL_DRAFT', 'LEGAL_REVIEW', 'LL_CONFIRM', 'LL_PRINT_REVIEW', 'LEGAL_HANDOVER'];
    const items = db().events.filter(e => {
      const t = tk[e.ticket_id]; if (!t) return false;
      if (isAdmin(u)) return true;
      if (u.dept === 'LEGAL') return ['LEGAL_DRAFT', 'LEGAL_REVIEW'].includes(t.stage) || e.user_id === u.id || legalStages.includes(e.stage);
      return t.handler_id === u.id || t.created_by === u.id || t.stage === 'DRAFT_POOL';
    }).sort((a, b) => b.id - a.id).slice(0, 25).map(e => Object.assign({}, e, { ref: tk[e.ticket_id].ref, site_id: tk[e.ticket_id].site_id, user_name: userName(e.user_id) }));
    return { items };
  }

  function insights() {
    needAdmin();
    const tickets = db().tickets, runs = db().runs;
    const stages = ['MGMT_SHEET', ...Object.keys(STAGES).filter(s => s !== 'COMPLETED')].map(k => {
      const done = runs.filter(r => r.stage === k && r.ended_on), el = done.map(r => r.elapsed || 0);
      return {
        stage: k, label: STAGES[k] ? STAGES[k].label : 'Mgmt sheet sent to Legal', tat: STAGES[k] ? tatFor(k) : 1, done: done.length,
        avg: el.length ? Math.round(el.reduce((s, a) => s + a, 0) / el.length * 10) / 10 : null,
        on_time: done.length ? Math.round(100 * done.filter(r => r.on_time).length / done.length) : null,
        max: el.length ? Math.max(...el) : null, open: runs.filter(r => r.stage === k && !r.ended_on).length,
      };
    });
    const months = {};
    tickets.forEach(t => {
      const m = t.received_on.slice(0, 7); (months[m] = months[m] || { created: 0, completed: 0 }).created++;
      if (t.completed_on) { const c = t.completed_on.slice(0, 7); (months[c] = months[c] || { created: 0, completed: 0 }).completed++; }
    });
    const done = tickets.filter(t => t.status === 'COMPLETED'), cycle = done.map(t => wdBetween(t.received_on, t.completed_on));
    const fin = runs.filter(r => r.ended_on), open = tickets.filter(t => t.status === 'OPEN').map(t => ticketDict(t));
    return {
      kpi: {
        total: tickets.length, open: open.length, completed: done.length, overdue: open.filter(d => d.overdue).length,
        avg_cycle: cycle.length ? Math.round(cycle.reduce((s, a) => s + a, 0) / cycle.length * 10) / 10 : null,
        best_cycle: cycle.length ? Math.min(...cycle) : null,
        on_time: fin.length ? Math.round(100 * fin.filter(r => r.on_time).length / fin.length) : null,
        rejections: tickets.reduce((s, t) => s + (t.revisions || 0), 0),
        legal_flow: tickets.filter(t => t.flow === 'LEGAL').length, ll_flow: tickets.filter(t => t.flow === 'LL').length,
        vendor_route: tickets.filter(t => t.sign_route === 'VENDOR').length, direct_route: tickets.filter(t => t.sign_route === 'DIRECT').length,
      },
      stages, months: Object.keys(months).sort().slice(-12).map(k => Object.assign({ month: k }, months[k])),
      people: agingRows(), oldest: open.sort((a, b) => b.total_age - a.total_age).slice(0, 8),
    };
  }

  Object.assign(M, { STAGES, ACTIONS, FLOWS, ADMIN_EMAIL, todayISO, addWd, wdBetween, isWd, tatFor, canAct, validDate, isAdmin, setHolidays: list => { HOL = new Set(list); } });
})(window.SAM);
