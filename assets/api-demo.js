/* Site Agreement Management - DEMO backend (data stays in this browser only).
   Used when assets/config.js has no Supabase keys. Mirrors the rules in supabase/schema.sql. */
window.SAM = window.SAM || {};
(function (M) {
  'use strict';
  if (M.backend) return;
  const KEY = 'sam-demo-db-v1', SKEY = 'sam-demo-session';
  const HOLIDAYS = [
    ['2026-01-03', 'Duruthu Full Moon Poya Day'], ['2026-01-15', 'Tamil Thai Pongal Day'], ['2026-02-01', 'Navam Full Moon Poya Day'],
    ['2026-02-04', 'National Day'], ['2026-02-15', 'Mahasivarathri Day'], ['2026-03-02', 'Madin Full Moon Poya Day'],
    ['2026-03-21', 'Id-Ul-Fitr (Ramazan Festival Day)'], ['2026-04-01', 'Bak Full Moon Poya Day'], ['2026-04-03', 'Good Friday'],
    ['2026-04-13', "Sinhala and Tamil New Year's Eve"], ['2026-04-14', "Sinhala and Tamil New Year's Day"],
    ['2026-05-01', 'Adhi Vesak Full Moon Poya Day / May Day'], ['2026-05-28', 'Id-Ul-Alha (Hadji Festival Day)'],
    ['2026-05-30', 'Vesak Full Moon Poya Day'], ['2026-05-31', 'Day after Vesak Full Moon Poya Day'], ['2026-06-29', 'Poson Full Moon Poya Day'],
    ['2026-07-29', 'Esala Full Moon Poya Day'], ['2026-08-26', 'Milad-Un-Nabi'], ['2026-08-27', 'Nikini Full Moon Poya Day'],
    ['2026-09-26', 'Binara Full Moon Poya Day'], ['2026-10-25', 'Vap Full Moon Poya Day'], ['2026-11-08', 'Deepavali'],
    ['2026-11-24', 'Il Full Moon Poya Day'], ['2026-12-23', 'Unduvap Full Moon Poya Day'], ['2026-12-25', 'Christmas Day'],
    ['2027-01-15', 'Tamil Thai Pongal Day'], ['2027-01-22', 'Duruthu Full Moon Poya Day'], ['2027-02-04', 'National Day'],
    ['2027-02-20', 'Navam Full Moon Poya Day'], ['2027-03-06', 'Mahasivarathri Day'], ['2027-03-10', 'Id-Ul-Fitr (Ramazan Festival Day) - tentative'],
    ['2027-03-22', 'Madin Full Moon Poya Day'], ['2027-03-26', 'Good Friday'], ['2027-04-13', "Sinhala and Tamil New Year's Eve"],
    ['2027-04-14', "Sinhala and Tamil New Year's Day"], ['2027-04-20', 'Bak Full Moon Poya Day'], ['2027-05-01', 'May Day'],
    ['2027-05-17', 'Id-Ul-Alha (Hadji Festival Day) - tentative'], ['2027-05-19', 'Vesak Full Moon Poya Day'],
    ['2027-05-20', 'Day after Vesak Full Moon Poya Day'], ['2027-06-18', 'Poson Full Moon Poya Day'], ['2027-07-18', 'Esala Full Moon Poya Day'],
    ['2027-08-15', 'Milad-Un-Nabi - tentative'], ['2027-08-16', 'Nikini Full Moon Poya Day'], ['2027-09-15', 'Binara Full Moon Poya Day'],
    ['2027-10-15', 'Vap Full Moon Poya Day'], ['2027-10-28', 'Deepavali'], ['2027-11-13', 'Il Full Moon Poya Day'],
    ['2027-12-13', 'Unduvap Full Moon Poya Day'], ['2027-12-25', 'Christmas Day'],
  ];
  M.SEED_HOLIDAYS = HOLIDAYS;

  const uid = () => 'u-' + Math.random().toString(36).slice(2, 10);
  const now = () => new Date().toISOString();
  function fresh() {
    const s = { profiles: [], tickets: [], runs: [], events: [], holidays: HOLIDAYS.map(([date, name]) => ({ date, name })), settings: {}, pw: {}, seq: { t: 0, r: 0, e: 0 } };
    const add = (email, name, dept, pw, extra) => { const id = uid(); s.profiles.push(Object.assign({ id, email, name, dept, is_runner: false, phone: '', designation: '', active: true, created_at: now() }, extra || {})); s.pw[id] = pw; };
    add(M.ADMIN_EMAIL, 'Harsha P (Admin)', 'ADMIN', '1234', { designation: 'System Administrator' });
    add('pumuditha@demo.lk', 'Pumuditha (demo)', 'SAQ', '1234');
    add('anjela@demo.lk', 'Anjela (demo)', 'SAQ', '1234');
    add('tharaka@demo.lk', 'Tharaka (demo)', 'SAQ', '1234');
    add('yasiru@demo.lk', 'Yasiru (demo)', 'SAQ', '1234', { is_runner: true });
    add('legal@demo.lk', 'Legal Officer (demo)', 'LEGAL', '1234');
    return s;
  }
  let S;
  const load = () => {
    try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { S = null; }
    if (!S) { S = fresh(); save(); }
    S.master = S.master || []; S.seq.m = S.seq.m || 0; S.renewal = S.renewal || {}; S.finance = S.finance || {};
  };
  // quarter label as in the master workbook: 2023 and earlier -> "≤23-Qn", later -> "YY-Qn"
  const quarter = d => { if (!d) return null; const y = +d.slice(0, 4), q = Math.floor((+d.slice(5, 7) - 1) / 3) + 1; return y <= 2023 ? `≤23-Q${q}` : `${String(y % 100).padStart(2, '0')}-Q${q}`; };
  const nextAgreementId = () => 'AG-' + String(S.master.reduce((m, r) => { const x = /^AG-(\d+)$/.exec(r.agreement_id || ''); return x ? Math.max(m, +x[1]) : m; }, 0) + 1).padStart(4, '0');
  function masterApply(t) {   // write a completed ticket's new agreement into the site's Main row
    const m = S.master.find(r => r.site_id === t.site_id && r.category === 'Main');
    if (m) {
      t.master_id = m.id; t.master_prev = JSON.parse(JSON.stringify(m));
      Object.assign(m, { agr_start: t.agr_start, agr_end: t.agr_end, start_quarter: quarter(t.agr_start), end_quarter: quarter(t.agr_end),
        agreement_id: m.agreement_id || nextAgreementId(), site_name: m.site_name || t.site_name, source: 'process', last_ref: t.ref, updated_by: sess.get(), updated_at: now() });
    } else {
      const si = t.site_info || {};
      const row = { id: ++S.seq.m, agreement_id: nextAgreementId(), site_id: t.site_id, site_name: t.site_name, party: si.party || null, land_owner: si.land_owner || null,
        site_address: si.site_address || null, site_status: si.site_status || 'On Air', category: 'Main', agr_start: t.agr_start, agr_end: t.agr_end,
        start_quarter: quarter(t.agr_start), end_quarter: quarter(t.agr_end), type: si.type || null, source: 'process', last_ref: t.ref, updated_by: sess.get(), updated_at: now() };
      S.master.push(row); t.master_id = row.id; t.master_prev = null;
    }
  }
  const PRE = ['RN_CONTACT_LL', 'RN_NEGOTIATE', 'RN_FINALIZE', 'RN_COLLECT_DOC', 'OC_PROCEED', 'OC_COLLECT_DOC', 'OC_NEGOTIATE', 'PRE_DATASHEET'];
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} try { bc && bc.postMessage('changed'); } catch (e) {} };
  const sess = { get: () => { try { return localStorage.getItem(SKEY); } catch (e) { return null; } }, set: v => { try { v ? localStorage.setItem(SKEY, v) : localStorage.removeItem(SKEY); } catch (e) {} } };
  let bc = null; try { bc = new BroadcastChannel('sam-demo'); } catch (e) {}
  const fail = m => { throw new Error(m); };
  const me = () => { const id = sess.get(); const p = S.profiles.find(x => x.id === id && x.active); if (!p) fail('Please sign in.'); return p; };
  const ev = (ticket_id, kind, label, note, stage, action_date) => S.events.push({ id: ++S.seq.e, ticket_id, user_id: sess.get(), kind, stage, label, note: note || '', action_date: action_date || null, at: now() });
  const ownerFor = (handler, stage) => ['HANDLER', 'RUNNER'].includes(M.STAGES[stage].role) ? handler : null;
  const openRun = (ticket_id, stage, start, owner_id) => { const tat = M.tatFor(stage); S.runs.push({ id: ++S.seq.r, ticket_id, stage, started_on: start, due_on: M.addWd(start, tat), tat, ended_on: null, elapsed: null, on_time: null, actor_id: null, owner_id, outcome: null }); };
  // the engine helpers (tatFor, canAct) read M.db, so point it at the demo store while writing
  const withStore = fn => { const prev = M.db; M.db = S; M.setHolidays(S.holidays.map(h => h.date)); try { return fn(); } finally { M.db = prev; } };

  // next SAM-YYYY-NNNN number: one more than the highest used this year (safe after deletions)
  const nextRef = () => {
    const y = M.todayISO().slice(0, 4);
    const max = S.tickets.filter(t => t.ref.startsWith(`SAM-${y}-`)).reduce((m, t) => Math.max(m, +t.ref.slice(9) || 0), 0);
    return `SAM-${y}-${String(max + 1).padStart(4, '0')}`;
  };
  const CALLS = {
    master_import(a) {
      if (me().dept !== 'ADMIN') fail('Admin only.');
      if (a.replace) S.master = [];
      let n = 0;
      const ids = new Set(S.master.filter(r => r.agreement_id).map(r => r.agreement_id)), mains = new Set(S.master.filter(r => r.category === 'Main').map(r => r.site_id));
      a.rows.forEach(x => {
        const site = String(x.site_id || '').trim().toUpperCase(); if (!site) return;
        const cat = x.category === 'Sub' ? 'Sub' : 'Main', ag = String(x.agreement_id || '').trim() || null;
        if ((ag && ids.has(ag)) || (cat === 'Main' && mains.has(site))) return;
        if (ag) ids.add(ag); if (cat === 'Main') mains.add(site);
        S.master.push({ id: ++S.seq.m, agreement_id: ag, site_id: site, site_name: x.site_name || null, party: x.party || null, land_owner: x.land_owner || null,
          site_address: x.site_address || null, site_status: x.site_status || null, category: cat, agr_start: x.agr_start || null, agr_end: x.agr_end || null,
          start_quarter: x.start_quarter || quarter(x.agr_start), end_quarter: x.end_quarter || quarter(x.agr_end), type: x.type || null,
          source: 'import', last_ref: null, updated_by: sess.get(), updated_at: now() });
        n++;
      });
      return n;
    },
    set_new_dates(a) {
      const u = me(), t = S.tickets.find(x => x.id === a.id);
      if (!t || t.status !== 'OPEN') fail('Only open tickets can be updated.');
      if (!(u.dept === 'ADMIN' || (u.dept === 'SAQ' && (t.handler_id === u.id || (!t.handler_id && t.created_by === u.id))))) fail('Only the SAQ officer handling this ticket can set the new agreement dates.');
      if (PRE.includes(t.stage)) fail('Enter the new agreement dates at the datasheet step.');
      if (!M.validDate(a.agr_start) || !M.validDate(a.agr_end) || a.agr_end <= a.agr_start) fail('Enter a valid new agreement start and end date.');
      Object.assign(t, { agr_start: a.agr_start, agr_end: a.agr_end });
      ev(t.id, 'comment', `New agreement dates: ${a.agr_start} to ${a.agr_end}`, '', t.stage);
    },
    create_case(a) {   // Agreement Renewal / Ownership Change - the SAQ officer who opens it handles it to the end
      const u = me(); if (!['SAQ', 'ADMIN'].includes(u.dept)) fail('Only SAQ officers can open renewal or ownership-change cases.');
      if (S.tickets.some(t => t.site_id === a.site_id && t.status === 'OPEN')) fail(`Site ${a.site_id} already has an open ticket.`);
      const today = M.todayISO(), first = M.caseStart(a.type);
      const t = { id: ++S.seq.t, ref: nextRef(), pre_type: a.type, monthly_rent: null, datasheet_on: null, flow: null, site_id: a.site_id, site_name: a.site_name,
        agr_start: null, agr_end: null, received_on: a.opened_on, remarks: a.remarks, created_by: u.id, handler_id: u.id, stage: first, site_info: a.site_info || null,
        sign_route: null, vendor: null, revisions: 0, status: 'OPEN', created_at: now(), completed_on: null };
      S.tickets.push(t);
      openRun(t.id, first, a.opened_on, u.id);
      ev(t.id, 'created', { RENEWAL: 'Agreement renewal case opened', NEW_SITE: 'New site case opened' }[a.type] || 'Ownership change case opened - LL termination notice received', a.remarks, first, a.opened_on);
      return t.id;
    },
    complete_datasheet(a) {
      const u = me(), t = S.tickets.find(x => x.id === a.id); if (!t) fail('Ticket not found.');
      if (t.stage !== 'PRE_DATASHEET') fail('This ticket is not at the datasheet step.');
      if (!M.canAct(u, t, t.stage)) fail('Only the SAQ officer handling this case can create the datasheet.');
      const today = M.todayISO(), d = a.date || today;
      if (!M.validDate(d) || d > today) fail('Date cannot be in the future.');
      const run = S.runs.filter(r => r.ticket_id === t.id && !r.ended_on).pop();
      if (run && d < run.started_on) fail(`Date cannot be before this stage started (${run.started_on}).`);
      Object.assign(run, { ended_on: d, elapsed: M.wdBetween(run.started_on, d), on_time: d <= run.due_on, actor_id: u.id, outcome: 'datasheet_done' });
      Object.assign(t, { flow: a.flow, agr_start: a.agr_start, agr_end: a.agr_end, monthly_rent: a.rent, datasheet_on: d, datasheet: a.data || null, stage: 'PRE_APPROVAL' });
      openRun(t.id, 'PRE_APPROVAL', d, t.handler_id);
      ev(t.id, 'action', 'Datasheet created - sent for management approval', a.note, 'PRE_DATASHEET', d);
      return t.id;
    },
    pre_approval(a) {   // management approval is by email; the SAQ officer records the outcome
      const u = me(), t = S.tickets.find(x => x.id === a.id); if (!t) fail('Ticket not found.');
      if (t.stage !== 'PRE_APPROVAL' || t.status !== 'OPEN') fail('This ticket is not waiting for management approval.');
      if (!M.canAct(u, t, t.stage)) fail('Only the SAQ officer handling this case can record the approval.');
      if (!a.approved && !a.note) fail('Please enter why it was not approved.');
      const today = M.todayISO(), d = a.date || today; if (d > today) fail('Date cannot be in the future.');
      const run = S.runs.filter(r => r.ticket_id === t.id && !r.ended_on).pop();
      if (run && d < run.started_on) fail(`Date cannot be before this stage started (${run.started_on}).`);
      Object.assign(run, { ended_on: d, elapsed: M.wdBetween(run.started_on, d), on_time: d <= run.due_on, actor_id: u.id, outcome: a.approved ? 'approval_obtained' : 'approval_rejected' });
      if (a.approved) {   // the approved datasheet is the management sheet: it reaches Legal the same day
        S.runs.push({ id: ++S.seq.r, ticket_id: t.id, stage: 'MGMT_SHEET', started_on: d, due_on: M.addWd(d, 1), tat: 1, ended_on: d, elapsed: 0, on_time: true, actor_id: u.id, owner_id: u.id, outcome: 'submitted' });
        t.stage = t.flow === 'LEGAL' ? 'LEGAL_DRAFT' : 'LL_DRAFT_TO_LEGAL';
      } else t.stage = M.caseStart(t.pre_type);
      openRun(t.id, t.stage, d, ownerFor(t.handler_id, t.stage));
      ev(t.id, 'action', a.approved ? 'Management approval obtained - management sheet to Legal' : 'Not approved by management - redo the process', a.note, 'PRE_APPROVAL', d);
      return t.id;
    },
    legal_part(a) {   // stamp duty (Finance) and Hutch signature, in any order
      const u = me(), t = S.tickets.find(x => x.id === a.id);
      if (!t || t.stage !== 'LG_STAMP_SIGN' || t.status !== 'OPEN') fail('This ticket is not at the stamp duty / signature step.');
      if (!['LEGAL', 'ADMIN'].includes(u.dept)) fail('Only the Legal team can complete this step.');
      if ((a.part === 'stamp' && t.stamp_on) || (a.part === 'sign' && t.sign_on)) fail('Already recorded.');
      const today = M.todayISO(), d = a.date || today; if (d > today) fail('Date cannot be in the future.');
      const run = S.runs.filter(r => r.ticket_id === t.id && !r.ended_on).pop();
      if (run && d < run.started_on) fail(`Date cannot be before this stage started (${run.started_on}).`);
      if (a.part === 'stamp') Object.assign(t, { stamp_on: d, stamp_by: u.id }); else Object.assign(t, { sign_on: d, sign_by: u.id });
      ev(t.id, 'action', a.part === 'stamp' ? 'Stamp duty received from Finance' : 'Hutch signature collected', a.note, 'LG_STAMP_SIGN', d);
      if (t.stamp_on && t.sign_on) {
        const end = t.stamp_on > t.sign_on ? t.stamp_on : t.sign_on;
        if (run) Object.assign(run, { ended_on: end, elapsed: M.wdBetween(run.started_on, end), on_time: end <= run.due_on, actor_id: u.id, outcome: a.part === 'stamp' ? 'stamp_done' : 'hutch_signed' });
        t.stage = 'LG_REGISTRATION'; openRun(t.id, 'LG_REGISTRATION', end, t.handler_id);
      }
      return t.id;
    },
    renewal_import(a) {
      if (me().dept !== 'ADMIN') fail('Admin only.');
      // replace only what this file brings: a Revenue & opex-only file keeps the renewal data base, and vice versa
      if (a.replace && (a.rows || []).length) S.renewal = {};
      if (a.replace && (a.finance || []).length) S.finance = {};
      let n = 0;
      (a.rows || []).forEach(r => { const p = S.renewal[r.site_id]; if (!p || String(r.applied_date || '') >= String(p.applied_date || '')) { S.renewal[r.site_id] = r; n++; } });
      (a.finance || []).forEach(f => { S.finance[f.site_id] = Object.assign({}, f, { as_of: a.as_of || null }); n++; });
      return n;
    },
    create_ticket(a) {
      const u = me(); if (!['SAQ', 'ADMIN'].includes(u.dept)) fail('Only SAQ officers can submit management sheets.');
      if (S.tickets.some(t => t.site_id === a.site_id && t.status === 'OPEN')) fail(`Site ${a.site_id} already has an open ticket.`);
      const today = M.todayISO();
      const first = a.flow === 'LEGAL' ? 'LEGAL_DRAFT' : 'LL_DRAFT_TO_LEGAL', handler = a.flow === 'LEGAL' ? null : u.id;
      const t = { id: ++S.seq.t, ref: nextRef(), pre_type: null, monthly_rent: null, datasheet_on: null, site_info: a.site_info || null, flow: a.flow, site_id: a.site_id, site_name: a.site_name, agr_start: a.agr_start || null, agr_end: a.agr_end || null,
        received_on: a.received_on, remarks: a.remarks, created_by: u.id, handler_id: handler, stage: first, sign_route: null, vendor: null, revisions: 0, status: 'OPEN', created_at: now(), completed_on: null };
      S.tickets.push(t);
      const el = M.wdBetween(a.received_on, today);
      S.runs.push({ id: ++S.seq.r, ticket_id: t.id, stage: 'MGMT_SHEET', started_on: a.received_on, due_on: M.addWd(a.received_on, 1), tat: 1, ended_on: today, elapsed: el, on_time: el <= 1, actor_id: u.id, owner_id: u.id, outcome: 'submitted' });
      openRun(t.id, first, today, ownerFor(handler, first));
      ev(t.id, 'created', `${M.FLOWS[a.flow]} - management sheet submitted`, a.remarks, 'MGMT_SHEET', today);
      return t.id;
    },
    ticket_action(a) {
      const u = me(), t = S.tickets.find(x => x.id === a.id); if (!t) fail('Ticket not found.');
      const acts = M.ACTIONS[t.stage] || [], act = acts.find(x => x[0] === a.action);
      if (!act || ['datasheet_done', 'approval_obtained', 'approval_rejected', 'stamp_done', 'hutch_signed'].includes(a.action)) fail('This action is not available at the current stage.');
      if (!M.canAct(u, t, t.stage)) fail({ LEGAL: 'Only the Legal team can complete this step.', HANDLER: 'Only the SAQ officer handling this ticket can complete this step.', RUNNER: 'Only the document runner (Yasiru) can complete this step.', SAQ_ANY: 'Only SAQ team members can complete this step.' }[M.STAGES[t.stage].role] || 'Not allowed.');
      let [, label, nxt, , needsNote] = act;
      if (needsNote && !a.note) fail('Please enter the reason / remarks.');
      if (nxt === 'COMPLETED' && (!t.agr_start || !t.agr_end)) fail('Enter the new agreement start and end dates before completing.');
      if (a.action === 'submit_draft' && t.handler_id) { nxt = 'LL_CONFIRM'; label = t.revisions > 0 ? 'Revised draft submitted - back to handling officer' : 'Draft submitted - to handling officer'; }
      const today = M.todayISO(), d = a.date || today;
      if (!M.validDate(d)) fail('Invalid date.');
      if (d > today) fail('Date cannot be in the future.');
      const run = S.runs.filter(r => r.ticket_id === t.id && !r.ended_on).pop();
      if (run && d < run.started_on) fail(`Date cannot be before this stage started (${run.started_on}).`);
      const from = t.stage;
      if (a.action === 'claim') t.handler_id = u.id;
      if (a.action === 'll_reject' || a.action === 'll_reject2') t.revisions++;
      if (a.action === 'to_vendor') { t.sign_route = 'VENDOR'; t.vendor = 'Techno'; }
      if (a.action === 'direct') t.sign_route = 'DIRECT';
      if (run) Object.assign(run, { ended_on: d, elapsed: M.wdBetween(run.started_on, d), on_time: d <= run.due_on, actor_id: u.id, outcome: a.action });
      t.stage = nxt;
      if (nxt === 'COMPLETED') { t.status = 'COMPLETED'; t.completed_on = d; masterApply(t); } else openRun(t.id, nxt, d, ownerFor(t.handler_id, nxt));
      ev(t.id, 'action', label + (nxt === 'COMPLETED' ? ' (master data updated)' : ''), a.note, from, d);
      return t.id;
    },
    revert_last(a) {
      const u = me(), t = S.tickets.find(x => x.id === a.id); if (!t) fail('Ticket not found.');
      if (!String(a.note || '').trim()) fail('Please give a reason for the revert.');
      if (t.stage === 'LG_STAMP_SIGN' && (!!t.stamp_on !== !!t.sign_on)) {   // one parallel Legal record is the latest step
        const part = t.stamp_on ? 'stamp' : 'sign', by = part === 'stamp' ? t.stamp_by : t.sign_by;
        if (!(u.dept === 'ADMIN' || by === u.id)) fail('Only the person who completed the last step (or the admin) can revert it.');
        if (part === 'stamp') Object.assign(t, { stamp_on: null, stamp_by: null }); else Object.assign(t, { sign_on: null, sign_by: null });
        ev(t.id, 'revert', 'Reverted: ' + (part === 'stamp' ? 'Stamp duty received from Finance' : 'Hutch signature collected'), String(a.note).slice(0, 2000), t.stage, M.todayISO());
        return t.id;
      }
      const r = S.runs.filter(x => x.ticket_id === t.id && x.ended_on && x.outcome && x.stage !== 'MGMT_SHEET').sort((x, y) => y.id - x.id)[0];
      if (!r) fail('There is no completed step to revert.');
      if (!(u.dept === 'ADMIN' || r.actor_id === u.id)) fail('Only the person who completed the last step (or the admin) can revert it.');
      const act = (M.ACTIONS[r.stage] || []).find(x => x[0] === r.outcome);
      const label = act ? act[1] : ({ stamp_sign_done: 'Stamp duty & Hutch signature' }[r.outcome] || r.outcome);
      const out = r.outcome;
      if (t.status === 'COMPLETED' && t.master_id) {   // completion wrote the master: put it back
        const i = S.master.findIndex(x => x.id === t.master_id);
        if (i >= 0) { if (t.master_prev) S.master[i] = t.master_prev; else S.master.splice(i, 1); }
        t.master_id = null; t.master_prev = null;
      }
      S.runs = S.runs.filter(x => !(x.ticket_id === t.id && !x.ended_on));
      Object.assign(r, { ended_on: null, elapsed: null, on_time: null, actor_id: null, outcome: null });
      const o = act ? act[0] : '';
      Object.assign(t, { stage: r.stage, status: 'OPEN', completed_on: null });
      if (o === 'claim') t.handler_id = null;
      if (o === 'll_reject' || o === 'll_reject2') t.revisions = Math.max(0, t.revisions - 1);
      if (o === 'to_vendor' || o === 'direct') { t.sign_route = null; if (o === 'to_vendor') t.vendor = null; }
      if (out === 'datasheet_done') Object.assign(t, { flow: null, agr_start: null, agr_end: null, monthly_rent: null, datasheet_on: null, datasheet: null });
      if (out === 'approval_obtained') S.runs = S.runs.filter(x => !(x.ticket_id === t.id && x.stage === 'MGMT_SHEET'));
      if (r.stage === 'LG_STAMP_SIGN') {   // re-open the step without the part that finished it
        if (out === 'hutch_signed') Object.assign(t, { sign_on: null, sign_by: null }); else Object.assign(t, { stamp_on: null, stamp_by: null });
      }
      ev(t.id, 'revert', 'Reverted: ' + label, String(a.note).slice(0, 2000), r.stage, M.todayISO());
      return t.id;
    },
    add_comment(a) {
      const u = me(), t = S.tickets.find(x => x.id === a.id); if (!t) fail('Ticket not found.');
      if (!(u.dept === 'ADMIN' || u.dept === 'SAQ' || M.canAct(u, t, t.stage))) fail('Legal has read-only access on this step.');
      const f = ['VENDOR_HANDOVER', 'VENDOR_SIGNING'].includes(t.stage);
      ev(t.id, f ? 'followup' : 'comment', f ? 'Vendor follow-up' : 'Note', a.note, t.stage);
    },
    update_profile(a) { const u = me(); Object.assign(u, { name: a.name, phone: a.phone, designation: a.designation }); },
    admin_update_user(a) {
      if (me().dept !== 'ADMIN') fail('Admin only.');
      const p = S.profiles.find(x => x.id === a.id); if (!p) fail('User not found.');
      if (p.email === M.ADMIN_EMAIL) fail('The default admin account cannot be changed here.');
      if (a.dept === 'SAQ' || a.dept === 'LEGAL') p.dept = a.dept;
      if (a.is_runner !== null && a.is_runner !== undefined) p.is_runner = !!a.is_runner;
      if (a.active !== null && a.active !== undefined) p.active = !!a.active;
    },
    admin_reset_password(a) { if (me().dept !== 'ADMIN') fail('Admin only.'); S.pw[a.id] = a.password; },
    admin_reassign(a) {
      if (me().dept !== 'ADMIN') fail('Admin only.');
      const t = S.tickets.find(x => x.id === a.id), nu = S.profiles.find(x => x.id === a.handler_id && x.dept === 'SAQ' && x.active);
      if (!t || !nu) fail('Ticket or SAQ officer not found.');
      t.handler_id = nu.id;
      S.runs.filter(r => r.ticket_id === t.id && !r.ended_on && r.owner_id).forEach(r => { r.owner_id = nu.id; });
      ev(t.id, 'reassign', `Reassigned to ${nu.name}`, a.note, t.stage);
    },
    admin_add_holiday(a) { if (me().dept !== 'ADMIN') fail('Admin only.'); S.holidays = S.holidays.filter(h => h.date !== a.date).concat([{ date: a.date, name: a.name }]); },
    admin_delete_holiday(a) { if (me().dept !== 'ADMIN') fail('Admin only.'); S.holidays = S.holidays.filter(h => h.date !== a.date); },
    admin_set_tat(a) { if (me().dept !== 'ADMIN') fail('Admin only.'); Object.keys(a.tats).forEach(k => { S.settings['tat_' + k] = String(a.tats[k]); }); },
  };

  const clone = o => JSON.parse(JSON.stringify(o));
  M.backend = {
    mode: 'demo',
    async session() { load(); const p = S.profiles.find(x => x.id === sess.get()); return p ? clone(p) : null; },
    async login(email, pw) {
      load(); const p = S.profiles.find(x => x.email.toLowerCase() === email);
      if (!p || S.pw[p.id] !== pw) fail('Invalid email or password.');
      sess.set(p.id); return clone(p);
    },
    async signup(f) {
      load(); if (S.profiles.some(p => p.email.toLowerCase() === f.email)) fail('An account with this email already exists.');
      const id = uid(); S.profiles.push({ id, email: f.email, name: f.name, dept: f.dept, is_runner: false, phone: '', designation: '', active: true, created_at: now() });
      S.pw[id] = f.password; save(); sess.set(id); return clone(S.profiles.find(p => p.id === id));
    },
    async logout() { sess.set(null); },
    async changePassword(email, cur, pw) { load(); const u = me(); if (S.pw[u.id] !== cur) fail('Current password is incorrect.'); S.pw[u.id] = pw; save(); },
    async fetchAll() { load(); return clone({ profiles: S.profiles, tickets: S.tickets, runs: S.runs, events: S.events, holidays: S.holidays, settings: S.settings }); },
    async fetchMaster() { load(); return clone(S.master); },
    async fetchSiteRef(id) { load(); return { renewal: S.renewal[id] ? clone(S.renewal[id]) : null, finance: S.finance[id] ? clone(S.finance[id]) : null }; },
    async renewalStats() { load(); const f = Object.values(S.finance); return { renewal: Object.keys(S.renewal).length, finance: f.length, as_of: f[0] ? f[0].as_of : null }; },
    async call(name, args) { load(); const r = withStore(() => CALLS[name](args || {})); save(); return r; },
    subscribe(fn) { if (bc) bc.onmessage = () => fn(); window.addEventListener('storage', e => { if (e.key === KEY) fn(); }); },
    reset() { try { localStorage.removeItem(KEY); } catch (e) {} sess.set(null); },
  };
})(window.SAM);
