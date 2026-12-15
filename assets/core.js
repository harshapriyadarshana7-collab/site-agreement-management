/* Site Agreement Management - workflow engine, working-day calendar and the in-browser "API".
   All reads are computed here from a snapshot of the database; all writes go to the backend
   (assets/api-supabase.js = live, assets/api-demo.js = browser-only demo). */
window.SAM = window.SAM || {};
(function (M) {
  'use strict';

  // ------------------------------------------------------------------ workflow (from the block diagram)
  // role: LEGAL = Legal dept, HANDLER = SAQ officer owning the ticket, RUNNER = Yasiru, SAQ_ANY = any SAQ member
  const STAGES = {
    // Pre-agreement: Agreement Renewal
    RN_CONTACT_LL: { label: 'Contact LL & initial offer (consent letter)', role: 'HANDLER', tat: 5, hint: 'Contact the landlord and make the initial offer to obtain the consent letter.' },
    RN_NEGOTIATE: { label: 'Negotiation between LL and SAQ', role: 'HANDLER', tat: 10, hint: 'The landlord rejected the initial offer. Negotiate the terms.' },
    RN_FINALIZE: { label: 'Finalize agreement & rental details', role: 'HANDLER', tat: 3, hint: 'Agree the final agreement and rental details with the landlord.' },
    RN_COLLECT_DOC: { label: 'Collect documents (DOC runner)', role: 'RUNNER', tat: 3, hint: 'The SAQ document runner collects the landlord documents.' },
    // Pre-agreement: Ownership Change
    OC_PROCEED: { label: 'Termination notice - proceed with existing terms', role: 'HANDLER', tat: 3, hint: 'The landlord sent a termination notice (ownership change). Proceed with the existing terms.' },
    OC_COLLECT_DOC: { label: 'Collect documents (DOC runner)', role: 'RUNNER', tat: 3, hint: 'Collect the new landlord documents. If the new LL demands a rent revision, send it to negotiation.' },
    OC_NEGOTIATE: { label: 'Negotiation with new LL (rent revision)', role: 'HANDLER', tat: 10, hint: 'The new landlord demands a rent revision. Negotiate the terms.' },
    // both pre-agreement cases end here, then the agreement process starts
    PRE_DATASHEET: { label: 'Create datasheet (PDF)', role: 'HANDLER', tat: 2, hint: 'Fill in the datasheet (auto-filled from the master data and the Agreement Renewal Data Base), download the PDF and send it for management approval.' },
    PRE_APPROVAL: { label: 'Datasheet sent for management approval', role: 'HANDLER', tat: 3, hint: 'Management approval is by email. Record the outcome: approved starts the agreement process; not approved sends the case back to the start.' },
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
    LEGAL_HANDOVER: { label: 'Hand over to Legal', role: 'HANDLER', tat: 2, hint: 'Hand the signed agreement over to Legal.' },
    LG_STAMP_SIGN: { label: 'Stamp duty (Finance) & Hutch signature', role: 'LEGAL', tat: 5, hint: 'Legal requests the stamp duty from Finance and collects the Hutch signature — record each when done (in any order).' },
    LG_REGISTRATION: { label: 'Send to registration', role: 'LEGAL', tat: 2, hint: 'Legal sends the agreement for registration.' },
    LG_REG_HANDOVER: { label: 'Hand over registered copy to SAQ', role: 'LEGAL', tat: 20, hint: 'When the registered copy is back, Legal hands it over to SAQ.' },
    SAQ_LL_COPY: { label: "Send the LL's copy", role: 'HANDLER', tat: 2, hint: "SAQ sends the landlord's copy. This completes the ticket and updates the master data." },
    COMPLETED: { label: 'Completed', role: null, tat: 0, hint: 'Recorded in the master sheet.' },
  };
  // stage -> [action, label, next stage, button style, needs a note]
  const ACTIONS = {
    RN_CONTACT_LL: [['rn_accept', 'LL accepted the offer', 'RN_COLLECT_DOC', 'primary', false],
      ['rn_reject', 'LL rejected - go to negotiation', 'RN_NEGOTIATE', 'danger', true]],
    RN_NEGOTIATE: [['rn_negotiated', 'Negotiation concluded', 'RN_FINALIZE', 'primary', false]],
    RN_FINALIZE: [['rn_finalized', 'Agreement & rental details finalized', 'RN_COLLECT_DOC', 'primary', false]],
    RN_COLLECT_DOC: [['docs_collected', 'Documents collected', 'PRE_DATASHEET', 'primary', false]],
    OC_PROCEED: [['oc_proceed', 'Proceeding with existing terms', 'OC_COLLECT_DOC', 'primary', false]],
    OC_COLLECT_DOC: [['oc_docs_collected', 'Documents collected', 'PRE_DATASHEET', 'primary', false],
      ['oc_rent_revision', 'New LL demands rent revision', 'OC_NEGOTIATE', 'danger', true]],
    OC_NEGOTIATE: [['oc_negotiated', 'Negotiation with new LL concluded', 'PRE_DATASHEET', 'primary', false]],
    PRE_DATASHEET: [['datasheet_done', 'Save datasheet & send for management approval', 'PRE_APPROVAL', 'success', false]],
    PRE_APPROVAL: [['approval_obtained', 'Management approval obtained — proceed', 'MAIN', 'success', false],
      ['approval_rejected', 'Not approved — redo the process', 'START', 'danger', true]],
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
    LEGAL_HANDOVER: [['legal_handed', 'Handed over to Legal', 'LG_STAMP_SIGN', 'primary', false]],
    LG_STAMP_SIGN: [['stamp_done', 'Stamp duty received from Finance', 'LG_STAMP_SIGN', 'primary', false],
      ['hutch_signed', 'Hutch signature collected', 'LG_STAMP_SIGN', 'primary', false]],
    LG_REGISTRATION: [['reg_sent', 'Sent to registration', 'LG_REG_HANDOVER', 'primary', false]],
    LG_REG_HANDOVER: [['reg_handed', 'Registered copy handed over to SAQ', 'SAQ_LL_COPY', 'primary', false]],
    SAQ_LL_COPY: [['ll_copy_sent', "LL's copy sent - complete", 'COMPLETED', 'success', false]],
  };
  const FLOWS = { LEGAL: 'Draft done by Legal', LL: 'Draft done by LL (Landlord)' };
  const PATHS = {
    LEGAL: ['MGMT_SHEET', 'LEGAL_DRAFT', 'DRAFT_POOL', 'LL_CONFIRM', 'PRINT_REQUEST', 'COLLECT_PRINTED', 'SIGNING', 'LEGAL_HANDOVER', 'LG_STAMP_SIGN', 'LG_REGISTRATION', 'LG_REG_HANDOVER', 'SAQ_LL_COPY', 'COMPLETED'],
    LL: ['MGMT_SHEET', 'LL_DRAFT_TO_LEGAL', 'LEGAL_REVIEW', 'PASS_TO_LL', 'LL_PRINT_REVIEW', 'COLLECT_PRINTED', 'SIGNING', 'LEGAL_HANDOVER', 'LG_STAMP_SIGN', 'LG_REGISTRATION', 'LG_REG_HANDOVER', 'SAQ_LL_COPY', 'COMPLETED'],
  };
  const CASES = { NEW: 'New agreement', RENEWAL: 'Agreement renewal', NEW_SITE: 'New site', OWNERSHIP: 'Ownership change' };
  // responsible SAQ officers from the process diagram (shown as guidance)
  const RESPONSIBLE = { RENEWAL: 'Chamika & Pumuditha', NEW_SITE: 'Tharaka & Pumuditha' };
  const PRE_STAGES = ['RN_CONTACT_LL', 'RN_NEGOTIATE', 'RN_FINALIZE', 'RN_COLLECT_DOC', 'OC_PROCEED', 'OC_COLLECT_DOC', 'OC_NEGOTIATE', 'PRE_DATASHEET', 'PRE_APPROVAL'];
  const OPTIONAL_PRE = ['RN_NEGOTIATE', 'RN_FINALIZE', 'OC_NEGOTIATE'];   // only shown on the roadmap when the case went that way
  const PRE_PATHS = {
    RENEWAL: ['RN_CONTACT_LL', 'RN_NEGOTIATE', 'RN_FINALIZE', 'RN_COLLECT_DOC', 'PRE_DATASHEET', 'PRE_APPROVAL'],
    NEW_SITE: ['RN_CONTACT_LL', 'RN_NEGOTIATE', 'RN_FINALIZE', 'RN_COLLECT_DOC', 'PRE_DATASHEET', 'PRE_APPROVAL'],
    OWNERSHIP: ['OC_PROCEED', 'OC_COLLECT_DOC', 'OC_NEGOTIATE', 'PRE_DATASHEET', 'PRE_APPROVAL'],
  };
  const caseStart = type => type === 'OWNERSHIP' ? 'OC_PROCEED' : 'RN_CONTACT_LL';
  // the 9 datasheet titles from the "Drop down" sheet of the Agreement Renewal Data Base
  const APPROVAL_TYPES = [
    'APPROVAL FOR RENEWAL OF EXISTING LEASE/SUB LEASE AGREEMENT/MOU - DATA SHEET',
    'APPROVAL FOR OWNERSHIP CHANGE OF EXISTING LEASE/SUB AGREEMENT/MOU - DATA SHEET',
    'APPROVAL FOR A NEW MOU FOR ACCESS ROAD - DATA SHEET',
    'APPROVAL FOR A NEW LEASE/SUB AGREEMENT/MOU FOR SHARING SITE - DATA SHEET',
    'APPROVAL FOR RENEWAL WITH OWNERSHIP CHANGE OF EXISTING LEASE/SUB LEASE AGREEMENT/MOU - DATA SHEET',
    'APPROVAL FOR OWNERSHIP CHANGE WITH AN EXTENSION OF EXISTING LEASE AGREEMENT/MOU - DATA SHEET',
    'APPROVAL FOR A RENT REVISION OF EXISTING LEASE/SUB AGREEMENT/MOU - DATA SHEET',
    'APPROVAL FOR A NEW SHARING AGREEMENT FOR LB TO DAP CONVERSION - DATA SHEET',
    'APPROVAL FOR NEW MOU FOR DS / SURRENDER LAND - DATA SHEET',
  ];
  const OUTCOME_LABELS = { stamp_sign_done: 'Stamp duty & Hutch signature', approval_obtained: 'Management approval obtained', approval_rejected: 'Not approved by management', datasheet_done: 'Datasheet created' };
  const ADMIN_EMAIL = 'harshap@hutchison.lk';
  const MGMT_LABEL = 'Management sheet sent to Legal';
  function pathFor(t) {
    const main = PATHS[t.flow || 'LEGAL'];
    if (!t.pre_type) return main;
    const seen = new Set(db().runs.filter(r => r.ticket_id === t.id).map(r => r.stage));
    // the officer already owns the case, so Legal's draft comes straight back to them (no draft pool)
    return PRE_PATHS[t.pre_type].filter(s => !OPTIONAL_PRE.includes(s) || seen.has(s) || t.stage === s)
      .concat(main.filter(s => s !== 'DRAFT_POOL' || seen.has(s)));
  }
  const caseLabel = t => t.pre_type ? CASES[t.pre_type] + (t.flow ? ' · ' + FLOWS[t.flow] : '') : FLOWS[t.flow];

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
      flow_label: caseLabel(t), case_type: t.pre_type || 'NEW', case_label: CASES[t.pre_type || 'NEW'],
      in_pre: PRE_STAGES.includes(t.stage), created_by_name: userName(t.created_by), handler_name: userName(t.handler_id),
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
      const part = t.stage === 'LG_STAMP_SIGN' && (!!t.stamp_on !== !!t.sign_on) ? (t.stamp_on ? 'stamp' : 'sign') : null;
      if (part) {   // one of the two parallel Legal records is the latest step
        const by = part === 'stamp' ? t.stamp_by : t.sign_by;
        d.revert = { run_id: null, stage: 'LG_STAMP_SIGN', stage_label: STAGES.LG_STAMP_SIGN.label, ended_on: part === 'stamp' ? t.stamp_on : t.sign_on,
          label: part === 'stamp' ? 'Stamp duty received from Finance' : 'Hutch signature collected', actor_name: userName(by),
          can: !!M.me && (isAdmin(M.me) || by === M.me.id) };
      } else if (last) {
        const act = (ACTIONS[last.stage] || []).find(a => a[0] === last.outcome);
        d.revert = {
          run_id: last.id, stage: last.stage, stage_label: STAGES[last.stage].label, ended_on: last.ended_on,
          label: act ? act[1] : OUTCOME_LABELS[last.outcome] || last.outcome,
          actor_name: userName(last.actor_id), can: !!M.me && (isAdmin(M.me) || last.actor_id === M.me.id),
        };
      }
      // Legal's parallel step: only offer the parts not yet recorded
      if (t.stage === 'LG_STAMP_SIGN') d.actions = d.actions.filter(a => (a.key === 'stamp_done' && !t.stamp_on) || (a.key === 'hutch_signed' && !t.sign_on));
      d.responsible = RESPONSIBLE[t.pre_type] || null;
      // the site's existing master data (current agreement) and whether this user may set the new agreement dates
      const ml = siteLookup(t.site_id);
      d.master_main = ml.main; d.master_subs = ml.subs;
      d.can_set_dates = t.status === 'OPEN' && !PRE_STAGES.includes(t.stage) && !!M.me &&
        (isAdmin(M.me) || (M.me.dept === 'SAQ' && (t.handler_id === M.me.id || (!t.handler_id && t.created_by === M.me.id))));
      d.stage_hint = STAGES[t.stage].hint;
      d.path = pathFor(t);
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

  // ------------------------------------------------------------------ Excel (SheetJS)
  function saveXlsx(sheets, name) {
    if (!window.XLSX) throw new Error('Excel library did not load. Check your internet connection.');
    const wb = XLSX.utils.book_new();
    sheets.forEach(([title, rows, widths]) => {
      const ws = XLSX.utils.aoa_to_sheet(rows, { cellDates: true, dateNF: 'dd-mmm-yyyy' });
      if (widths) ws['!cols'] = widths.map(w => ({ wch: w }));
      XLSX.utils.book_append_sheet(wb, ws, title);
    });
    XLSX.writeFile(wb, name);
  }
  // Export the master in the same layout as "Master data (Agreement list).xlsx": sheets Main + Sub,
  // row 1 = count, row 2 = the original headers, dates as Excel dates. Re-importable as-is.
  M.downloadMaster = function () {
    if (!isSAQ(M.me)) throw new Error('Only SAQ team members can download the master sheet.');
    const dt = s => s ? new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) : null;
    const sortRows = rs => rs.slice().sort((a, b) => String(a.site_id).localeCompare(String(b.site_id)) || String(a.agreement_id || '').localeCompare(String(b.agreement_id || '')));
    const main = sortRows(M.master.filter(r => r.category === 'Main')), sub = sortRows(M.master.filter(r => r.category === 'Sub'));
    const mainHead = ['Agreement ID', 'Site ID', 'Site Name', 'Tower Owner', 'Land Owner', 'Site Address', 'Site Status', 'Category', 'Agreement Start Date', 'Agreement End Date', 'Start Quarter', 'End Quarter', 'Type'];
    const subHead = ['Agreement ID', 'Site ID', 'Site Name', 'Other Party', 'Land Owner', 'Site Address', 'Site Status', 'Category', 'Agreement Start Date', 'Agreement End Date', 'Start Quarter', 'End Quarter'];
    const row = (r, withType) => { const a = [r.agreement_id, r.site_id, r.site_name, r.party, r.land_owner, r.site_address, r.site_status, r.category, dt(r.agr_start), dt(r.agr_end), r.start_quarter || quarter(r.agr_start), r.end_quarter || quarter(r.agr_end)]; if (withType) a.push(r.type); return a.map(v => v == null ? '' : v); };
    const w = [13, 10, 26, 13, 16, 42, 13, 10, 14, 14, 11, 11, 10];
    saveXlsx([
      ['Main', [[null, null, main.length], mainHead, ...main.map(r => row(r, true))], w],
      ['Sub', [[null, null, sub.length], subHead, ...sub.map(r => row(r, false))], w.slice(0, 12)],
    ], `Master data (Agreement list) ${todayISO()}.xlsx`);
  };
  M.downloadFull = function () {
    if (!isAdmin(M.me)) throw new Error('Admin only.');
    const t = db().tickets.slice().sort((a, b) => a.id - b.id).map(x => { const d = ticketDict(x); return [d.ref, d.case_label, d.flow ? FLOWS[d.flow] : '', d.site_id, d.site_name, d.agr_start || '', d.agr_end || '', d.monthly_rent == null ? '' : +d.monthly_rent, d.received_on, d.datasheet_on || '', d.stage_label, d.status, d.handler_name || '', d.created_by_name || '', d.revisions, d.total_age, d.completed_on || '']; });
    const r = db().runs.slice().sort((a, b) => a.id - b.id).map(x => { const tk = db().tickets.find(y => y.id === x.ticket_id) || {}; return [tk.ref, STAGES[x.stage] ? STAGES[x.stage].label : MGMT_LABEL, x.started_on, x.due_on, x.tat, x.ended_on || '', x.elapsed == null ? '' : x.elapsed, x.on_time == null ? '' : (x.on_time ? 'Yes' : 'No'), userName(x.actor_id) || '', x.outcome || '']; });
    saveXlsx([
      ['Tickets', [['Ref', 'Case Type', 'Process', 'Site ID', 'Site Name', 'Agr Start', 'Agr End', 'Monthly Rent', 'Opened / Received', 'Datasheet Date', 'Stage', 'Status', 'Handler', 'Requested By', 'LL Rejections', 'Working-day age', 'Completed On'], ...t], Array(17).fill(18)],
      ['Stage Log', [['Ref', 'Stage', 'Started', 'Due', 'TAT (wd)', 'Ended', 'Elapsed (wd)', 'On time', 'Done by', 'Outcome'], ...r], Array(10).fill(18)],
    ], `SAM_Full_Export_${todayISO()}.xlsx`);
  };

  // ------------------------------------------------------------------ master data (Agreement list): Main + Sub rows
  M.master = []; let MI = { main: new Map(), subs: new Map(), names: new Map() };
  M.loadMaster = async function () {
    M.master = await M.backend.fetchMaster();
    MI = { main: new Map(), subs: new Map(), names: new Map() };
    M.master.forEach(r => {
      if (r.category === 'Main') {
        MI.main.set(r.site_id, r);
        const k = String(r.site_name || '').trim().toLowerCase();
        if (k) { if (!MI.names.has(k)) MI.names.set(k, []); MI.names.get(k).push(r); }
      } else { if (!MI.subs.has(r.site_id)) MI.subs.set(r.site_id, []); MI.subs.get(r.site_id).push(r); }
    });
  };
  const quarter = d => { if (!d) return ''; const y = +d.slice(0, 4), q = Math.floor((+d.slice(5, 7) - 1) / 3) + 1; return y <= 2023 ? `≤23-Q${q}` : `${String(y % 100).padStart(2, '0')}-Q${q}`; };
  // details for a site that is not in the master yet (written to the master when the ticket completes)
  function siteInfo(siteId, body) {
    if (MI.main.has(siteId)) return null;
    const s = v => String(v || '').trim().slice(0, 300);
    const o = { party: s(body.party), land_owner: s(body.land_owner), site_address: s(body.site_address), site_status: s(body.site_status), type: s(body.type) };
    return Object.values(o).some(Boolean) ? o : null;
  }
  function siteLookup(id, name) {
    if (id) { const k = String(id).trim().toUpperCase(); const main = MI.main.get(k); return { main: main || null, subs: MI.subs.get(k) || [], matches: main ? [main] : [] }; }
    const matches = MI.names.get(String(name || '').trim().toLowerCase()) || [];
    return { main: matches.length === 1 ? matches[0] : null, subs: matches.length === 1 ? (MI.subs.get(matches[0].site_id) || []) : [], matches };
  }
  function siteSuggest(q, field) {
    q = String(q || '').trim().toLowerCase(); if (q.length < 2) return [];
    const out = [];
    for (const r of MI.main.values()) {
      const v = String(field === 'name' ? r.site_name : r.site_id).toLowerCase();
      if (v.startsWith(q)) out.push(r); if (out.length >= 25) break;
    }
    return out.map(r => ({ site_id: r.site_id, site_name: r.site_name }));
  }
  // workbook -> rows. Finds the header row ("Agreement ID") on each sheet; "Tower Owner" / "Other Party" -> party.
  const HEAD = { 'agreement id': 'agreement_id', 'site id': 'site_id', 'site name': 'site_name', 'tower owner': 'party', 'other party': 'party',
    'land owner': 'land_owner', 'site address': 'site_address', 'site status': 'site_status', 'category': 'category',
    'agreement start date': 'agr_start', 'agreement end date': 'agr_end', 'start quarter': 'start_quarter', 'end quarter': 'end_quarter', 'type': 'type' };
  const toISO = v => {
    if (v == null || v === '') return null;
    if (v instanceof Date && !isNaN(v)) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
    if (typeof v === 'number') { const d = XLSX.SSF.parse_date_code(v); return d ? `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}` : null; }
    const s = String(v).trim(); if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
  };
  M.parseMasterWorkbook = function (buf) {
    if (!window.XLSX) throw new Error('Excel library did not load. Check your internet connection.');
    const wb = XLSX.read(buf, { type: 'array', cellDates: true });
    const rows = [], sheets = [];
    let skipped = 0;
    wb.SheetNames.forEach(name => {
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null });
      const hi = aoa.findIndex((r, i) => i < 10 && r.some(c => String(c || '').trim().toLowerCase() === 'agreement id'));
      if (hi < 0) return;
      const cols = aoa[hi].map(h => HEAD[String(h || '').trim().toLowerCase()] || null);
      let n = 0;
      aoa.slice(hi + 1).forEach(r => {
        const o = {}; cols.forEach((k, i) => { if (k) o[k] = r[i]; });
        const site = String(o.site_id || '').trim();
        if (!site) { if (r.some(c => c != null && String(c).trim() !== '')) skipped++; return; }
        const cat = String(o.category || '').trim() || (/sub/i.test(name) ? 'Sub' : 'Main');
        const s = v => (v == null || String(v).trim() === '' ? null : String(v).trim());
        rows.push({ agreement_id: s(o.agreement_id), site_id: site.toUpperCase(), site_name: s(o.site_name), party: s(o.party), land_owner: s(o.land_owner),
          site_address: s(o.site_address), site_status: s(o.site_status), category: /^sub$/i.test(cat) ? 'Sub' : 'Main',
          agr_start: toISO(o.agr_start), agr_end: toISO(o.agr_end), start_quarter: s(o.start_quarter), end_quarter: s(o.end_quarter), type: s(o.type) });
        n++;
      });
      sheets.push({ name, rows: n });
    });
    if (!rows.length) throw new Error('No rows found. The sheet needs a header row with "Agreement ID", "Site ID", "Site Name"…');
    return { rows, sheets, skipped, main: rows.filter(r => r.category === 'Main').length, sub: rows.filter(r => r.category === 'Sub').length };
  };
  // "Agreement Renewal Data Base" workbook: only the "New DB" and "Revenue and opex" sheets are read.
  // New DB repeats header names for Existing vs Proposed, so columns are matched by (header, occurrence).
  const RDB = [['site id', 1, 'site_id'], ['old site id', 1, 'old_site_id'], ['site name', 1, 'site_name'], ['ll name', 1, 'owner_name'],
    ["site owner's address", 1, 'owner_address'], ['so id no.', 1, 'owner_id'], ["owner's contact details", 1, 'owner_contact'], ["owner's contact details", 2, 'owner_contact2'],
    ['tower owner', 1, 'tower_owner'], ['address of the site location', 1, 'location_address'], ['site structre type', 1, 'tower_type'], ['site structure type', 1, 'tower_type'],
    ['type of approval', 1, 'approval_type'], ['commencement date', 1, 'ex_start'], ['expiry date', 1, 'ex_end'], ['lease period', 1, 'ex_lease'],
    ['last monthly rent', 1, 'ex_rent'], ['rent revision', 1, 'ex_revision'], ['revision cycle', 1, 'ex_cycle'], ['account details', 1, 'ex_account'],
    ['method of payment', 1, 'ex_method'], ['security deposit', 1, 'ex_deposit'], ['commencement date', 2, 'pr_start'], ['expiry date', 2, 'pr_end'],
    ['lease period', 2, 'pr_lease'], ['monthly rent', 1, 'pr_rent'], ['rent revision', 2, 'pr_revision'], ['revision cycle', 2, 'pr_cycle'],
    ['account details', 2, 'pr_account'], ['method of payment', 2, 'pr_method'], ['1st / adv payment- wht impact', 1, 'pr_first_payment'],
    ['security deposit', 2, 'pr_deposit'], ['gs / ds / la', 1, 'gs_ds_la'], ['relocation cost & time to recover', 1, 'relocation'],
    ['data sheet applied date', 1, 'applied_date'], ['justification for proposed commercial terms', 1, 'notes'], ['termination notice period', 1, 'termination'],
    ['done by', 1, 'done_by'], ['land category', 1, 'land_category'], ['absolute ownership', 1, 'absolute_ownership']];
  const norm = h => String(h || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const cellVal = v => {
    if (v == null) return null;
    if (v instanceof Date) return toISO(v);
    if (typeof v === 'number') return v;
    const s = String(v).replace(/ /g, ' ').trim();
    return s === '' || /^#(REF|VALUE|N\/A|DIV\/0)!?$/i.test(s) ? null : s;
  };
  const num = v => { if (v == null || v === '' || v === '-') return null; const n = typeof v === 'number' ? v : Number(String(v).replace(/[, ]/g, '')); return isNaN(n) ? null : n; };
  M.parseRenewalWorkbook = function (buf) {
    if (!window.XLSX) throw new Error('Excel library did not load. Check your internet connection.');
    // read the sheet list first, then only the sheets we need (the full .xlsm is large and slow to read in a browser)
    let names = [];
    try { names = XLSX.read(buf, { type: 'array', bookSheets: true }).SheetNames || []; } catch (e) { names = []; }
    const want = names.filter(n => /new\s*db|revenue|opex|finance/i.test(n));
    const wb = XLSX.read(buf, Object.assign({ type: 'array', cellDates: true }, want.length ? { sheets: want } : {}));
    const latest = new Map(); const finance = [];
    wb.SheetNames.forEach(name => {
      if (!wb.Sheets[name]) return;
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null });
      const hi = aoa.findIndex((r, i) => i < 10 && norm(r[0]) === 'site id' && r.filter(c => norm(c) === 'commencement date').length >= 2);
      if (hi >= 0) {   // New DB
        const seen = {}, col = {};
        aoa[hi].forEach((h, i) => { const k = norm(h); seen[k] = (seen[k] || 0) + 1; RDB.forEach(([n, occ, f]) => { if (n === k && occ === seen[k] && col[f] == null) col[f] = i; }); });
        aoa.slice(hi + 1).forEach(r => {
          const site = cellVal(r[col.site_id]); if (!site || typeof site !== 'string' || !/^[A-Z]{2,4}\d{2,4}/i.test(site)) return;
          const o = {}; Object.keys(col).forEach(f => { const v = cellVal(r[col[f]]); if (v != null) o[f] = v; });
          o.site_id = site.toUpperCase();
          // applied date must be a real date: "10/28/2024" -> 2024-10-28; text such as "In Pro" / "NA" is kept as a note only
          if (o.applied_date != null && !/^\d{4}-\d{2}-\d{2}$/.test(String(o.applied_date))) {
            const raw = String(o.applied_date).trim(), us = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(raw);
            const iso = us && +us[2] > 12 ? `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}` : toISO(raw);
            if (iso && !isNaN(new Date(iso + 'T00:00:00'))) o.applied_date = iso; else { o.applied_note = raw; delete o.applied_date; }
          }
          const prev = latest.get(o.site_id);
          if (!prev || String(o.applied_date || '') >= String(prev.applied_date || '')) latest.set(o.site_id, o);
        });
        return;
      }
      // Revenue and opex: the "Revenue and opex" sheet (first column "New SIC"), or a separate sheet with
      // Site ID + Revenue + Sharing income + Opex columns
      const fi = aoa.findIndex((r, i) => i < 10 && (norm(r[0]) === 'new sic' || (r.some(c => /^(new sic|site id)$/.test(norm(c))) && r.some(c => norm(c).includes('opex')))));
      if (fi >= 0) {
        const h = aoa[fi].map(norm), c = (...ks) => { for (const k of ks) { const i = h.findIndex(x => x.startsWith(k)); if (i >= 0) return i; } return -1; };
        const ci = { id: Math.max(0, c('new sic', 'site id')), d: c('net data'), v: c('net voice'), t: c('net total', 'voice and data revenue', 'voice & data revenue', 'revenue', 'total revenue'),
          s: c('total sharing', 'sharing income', 'sharing'), o: c('total network opex', 'opex', 'total opex') };
        const g = (r, i) => i >= 0 ? num(r[i]) : null;
        aoa.slice(fi + 1).forEach(r => {
          const site = cellVal(r[ci.id]); if (!site || typeof site !== 'string' || /\s/.test(site.trim())) return;
          finance.push({ site_id: site.trim().toUpperCase(), net_data: g(r, ci.d), net_voice: g(r, ci.v), net_total: g(r, ci.t), sharing_income: g(r, ci.s), opex: g(r, ci.o) });
        });
      }
    });
    const rows = [...latest.values()];
    // one finance row per site (last one wins) — the database upsert can't touch the same site twice in one batch
    const fin = [...new Map(finance.map(f => [f.site_id, f])).values()];
    if (!rows.length && !fin.length) throw new Error('No "New DB" sheet or Revenue & opex columns (Site ID, Revenue, Sharing income, Opex) found in this workbook.');
    return { rows, finance: fin };
  };
  M.importRenewal = async function (rows, finance, asOf, onProgress) {
    if (!isAdmin(M.me)) throw new Error('Only the administrator can import the Agreement Renewal Data Base.');
    const n = Math.max(Math.ceil(rows.length / 300), Math.ceil(finance.length / 1000), 1);
    let done = 0;
    for (let i = 0; i < n; i++) {
      done += +(await M.backend.call('renewal_import', { rows: rows.slice(i * 300, i * 300 + 300), finance: finance.slice(i * 1000, i * 1000 + 1000), as_of: asOf, replace: i === 0 })) || 0;
      if (onProgress) onProgress(i + 1, n);
    }
    return done;
  };
  M.importMaster = async function (rows, onProgress) {
    if (!isAdmin(M.me)) throw new Error('Only the administrator can import the master data.');
    let done = 0, inserted = 0;
    for (let i = 0; i < rows.length; i += 500) {
      inserted += +(await M.backend.call('master_import', { rows: rows.slice(i, i + 500), replace: i === 0 })) || 0;
      done = Math.min(rows.length, i + 500); if (onProgress) onProgress(done, rows.length);
    }
    await M.loadMaster();
    return { inserted, total: rows.length };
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
        if (!M.me) { M.me = await B.session(); if (M.me) await Promise.all([M.refresh(), M.loadMaster()]); }
        if (M.me && !M.me.active) { await B.logout(); M.me = null; }
        return { user: pub(M.me) };
      case R === 'POST login': {
        const email = String(body.email || '').trim().toLowerCase();
        M.me = await B.login(email, body.password || '');
        if (!M.me.active) { await B.logout(); M.me = null; err('This account is disabled. Contact the administrator.'); }
        await Promise.all([M.refresh(), M.loadMaster()]);
        return { user: pub(M.me) };
      }
      case R === 'POST signup': {
        const name = String(body.name || '').trim(), email = String(body.email || '').trim().toLowerCase(), dept = String(body.dept || '').toUpperCase();
        if (name.length < 2) err('Please enter your full name.');
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) err('Please enter a valid email address.');
        if (!['SAQ', 'LEGAL'].includes(dept)) err('Select your department (SAQ or Legal).');
        if (String(body.password || '').length < 4) err('Password must be at least 4 characters.');
        M.me = await B.signup({ name, email, dept, password: body.password });
        await Promise.all([M.refresh(), M.loadMaster()]);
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
        f.agr_start = f.agr_start || null; f.agr_end = f.agr_end || null; f.site_info = siteInfo(f.site_id, body);
        if (!FLOWS[f.flow]) err('Select the request type.');
        if (!f.site_id || !f.site_name) err('Site ID and Site Name are required.');
        if (!!f.agr_start !== !!f.agr_end) err('Enter both new agreement dates, or leave both empty and add them later.');
        if (f.agr_start && (!validDate(f.agr_start) || !validDate(f.agr_end) || f.agr_end <= f.agr_start)) err('New agreement end date must be after the start date.');
        if (!validDate(f.received_on) || f.received_on > todayISO()) err('Received date cannot be in the future.');
        const dup = db().tickets.find(t => t.site_id === f.site_id && t.status === 'OPEN');
        if (dup) err(`Site ${f.site_id} already has an open ticket (${dup.ref}).`, 409);
        const id = await B.call('create_ticket', f);
        await M.refresh();
        return { ticket: ticketDict(db().tickets.find(x => x.id === +id), true) };
      }
      case R === 'POST cases': {   // Agreement Renewal / Ownership Change (pre-agreement)
        need();
        if (!isSAQ(M.me)) err('Only SAQ officers can open renewal or ownership-change cases.', 403);
        const f = {
          type: String(body.type || '').toUpperCase(), site_id: String(body.site_id || '').trim().toUpperCase(), site_name: String(body.site_name || '').trim(),
          opened_on: body.opened_on || todayISO(), remarks: String(body.remarks || '').trim().slice(0, 1000),
        };
        f.site_info = siteInfo(f.site_id, body);
        if (!['RENEWAL', 'OWNERSHIP', 'NEW_SITE'].includes(f.type)) err('Select Agreement Renewal, New Site or Ownership Change.');
        if (!f.site_id || !f.site_name) err('Site ID and Site Name are required.');
        if (!validDate(f.opened_on) || f.opened_on > todayISO()) err('The date cannot be in the future.');
        const dup = db().tickets.find(t => t.site_id === f.site_id && t.status === 'OPEN');
        if (dup) err(`Site ${f.site_id} already has an open ticket (${dup.ref}).`, 409);
        const id = await B.call('create_case', f);
        await M.refresh();
        return { ticket: ticketDict(db().tickets.find(x => x.id === +id), true) };
      }
      case R === 'POST tickets/:id/action' && body.action === 'datasheet_done': {
        need();
        const f = { id: +p[1], date: body.date || todayISO(), flow: String(body.flow || '').toUpperCase(), agr_start: body.agr_start, agr_end: body.agr_end,
          rent: body.rent === '' || body.rent == null ? null : Number(body.rent), note: String(body.note || '').trim().slice(0, 2000),
          data: body.data && typeof body.data === 'object' ? body.data : null };
        if (!FLOWS[f.flow]) err('Choose how the draft is prepared (Legal or LL).');
        if (!validDate(f.agr_start) || !validDate(f.agr_end)) err('Proposed commencement and expiry dates are required.');
        if (f.agr_end <= f.agr_start) err('Proposed expiry date must be after the commencement date.');
        if (f.rent !== null && (isNaN(f.rent) || f.rent < 0)) err('Monthly rent must be a positive number.');
        await B.call('complete_datasheet', f);
        await M.refresh();
        return { ticket: ticketDict(db().tickets.find(x => x.id === +p[1]), true) };
      }
      case R === 'POST tickets/:id/action' && ['approval_obtained', 'approval_rejected'].includes(body.action): {
        need();
        const note = String(body.note || '').trim().slice(0, 2000);
        if (body.action === 'approval_rejected' && !note) err('Please enter why it was not approved.');
        await B.call('pre_approval', { id: +p[1], approved: body.action === 'approval_obtained', date: body.date || todayISO(), note });
        await M.refresh();
        return { ticket: ticketDict(db().tickets.find(x => x.id === +p[1]), true) };
      }
      case R === 'POST tickets/:id/action' && ['stamp_done', 'hutch_signed'].includes(body.action): {
        need();
        await B.call('legal_part', { id: +p[1], part: body.action === 'stamp_done' ? 'stamp' : 'sign', date: body.date || todayISO(), note: String(body.note || '').trim().slice(0, 2000) });
        await M.refresh();
        return { ticket: ticketDict(db().tickets.find(x => x.id === +p[1]), true) };
      }
      case R === 'GET renewal-stats': need(); return await B.renewalStats();
      case R === 'GET site-ref': {   // datasheet auto-fill: master + Agreement Renewal Data Base + Revenue & opex
        need();
        const id = String(q('id') || '').trim().toUpperCase();
        const ref = await B.fetchSiteRef(id);
        // no row in the Agreement Renewal Data Base: use the latest datasheet made in this system for the site
        const own = Number(q('ticket')) || 0;
        const prev = db().tickets.filter(x => x.id !== own && String(x.site_id || '').toUpperCase() === id && x.datasheet && typeof x.datasheet === 'object')
          .sort((a, b) => String(b.datasheet.applied_date || b.datasheet_on || '').localeCompare(String(a.datasheet.applied_date || a.datasheet_on || '')))[0];
        if (prev && (!ref.renewal || String(prev.datasheet.applied_date || '') >= String(ref.renewal.applied_date || ''))) {
          const p = prev.datasheet; ref.renewal = Object.assign({}, p, { pr_account: p.pr_favor, ex_account: p.ex_favor, owner_contact2: null, from_ticket: prev.ref || null });
        }
        return Object.assign(ref, { master: MI.main.get(id) || null, subs: MI.subs.get(id) || [] });
      }
      case R === 'POST tickets/:id/action': {
        need();
        await B.call('ticket_action', { id: +p[1], action: body.action, date: body.date || todayISO(), note: String(body.note || '').trim().slice(0, 2000) });
        await Promise.all([M.refresh(), body.action === 'll_copy_sent' ? M.loadMaster() : null]);
        return { ticket: ticketDict(db().tickets.find(x => x.id === +p[1]), true) };
      }
      case R === 'POST tickets/:id/revert': {
        need();
        const note = String(body.note || '').trim(); if (!note) err('Please give a reason for the revert.');
        const wasDone = (db().tickets.find(x => x.id === +p[1]) || {}).status === 'COMPLETED';
        await B.call('revert_last', { id: +p[1], note: note.slice(0, 2000) });
        await Promise.all([M.refresh(), wasDone ? M.loadMaster() : null]);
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
      case R === 'GET master': {
        need();
        if (q('reload')) await M.loadMaster();
        const open = new Map(db().tickets.filter(t => t.status === 'OPEN').map(t => [t.site_id, { id: t.id, ref: t.ref }]));
        return { rows: M.master.map(r => Object.assign({}, r, { open_ticket: r.category === 'Main' ? open.get(r.site_id) || null : null })),
          can_download: isSAQ(M.me), can_import: isAdmin(M.me), today: todayISO() };
      }
      case R === 'GET site': {
        need();
        const r = siteLookup(q('id'), q('name'));
        const open = r.main ? db().tickets.find(t => t.site_id === r.main.site_id && t.status === 'OPEN') : (q('id') ? db().tickets.find(t => t.site_id === String(q('id')).trim().toUpperCase() && t.status === 'OPEN') : null);
        return Object.assign(r, { open_ticket: open ? { id: open.id, ref: open.ref } : null, days_left: r.main && r.main.agr_end ? calDays(todayISO(), r.main.agr_end) : null });
      }
      case R === 'GET site-suggest': need(); return { items: siteSuggest(q('q'), q('field')) };
      case R === 'POST tickets/:id/dates': {
        need();
        if (!validDate(body.agr_start) || !validDate(body.agr_end) || body.agr_end <= body.agr_start) err('Enter a valid new agreement start and end date.');
        await B.call('set_new_dates', { id: +p[1], agr_start: body.agr_start, agr_end: body.agr_end });
        await M.refresh();
        return { ticket: ticketDict(db().tickets.find(x => x.id === +p[1]), true) };
      }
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
      if (scope === 'pre' && !PRE_STAGES.includes(t.stage)) return false;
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
    // renewal radar from the master data: Main agreements ending in the next 180 days (or ended in the last 30)
    const openBySite = new Map(rows.filter(t => t.status === 'OPEN').map(t => [t.site_id, t]));
    const expiring = M.master.filter(r => r.category === 'Main' && r.agr_end && !/removed/i.test(r.site_status || ''))
      .map(r => { const o = openBySite.get(r.site_id); return { id: o ? o.id : null, ref: o ? o.ref : null, agreement_id: r.agreement_id, site_id: r.site_id, site_name: r.site_name, agr_end: r.agr_end, days: calDays(today, r.agr_end), has_open: !!o }; })
      .filter(x => x.days <= 180 && x.days >= -30).sort((a, b) => a.days - b.days);
    const expiringCount = expiring.length;
    return {
      counts: {
        open: open.length, mine: mine.length, action: action.length, pool: open.filter(d => d.stage === 'DRAFT_POOL').length,
        overdue: open.filter(d => d.overdue).length, my_overdue: action.filter(d => d.overdue).length,
        vendor: open.filter(d => ['VENDOR_HANDOVER', 'VENDOR_SIGNING'].includes(d.stage)).length,
        pre: open.filter(d => PRE_STAGES.includes(d.stage)).length,
        completed: rows.filter(t => t.status === 'COMPLETED').length,
        done_month: rows.filter(t => t.completed_on && t.completed_on.slice(0, 7) === today.slice(0, 7)).length,
      },
      action: action.sort((a, b) => (a.days_left || 0) - (b.days_left || 0)).slice(0, 12),
      mine: mine.sort((a, b) => (b.stage_age || 0) - (a.stage_age || 0)).slice(0, 12),
      by_stage, expiring: expiring.slice(0, 8), expiring_count: expiringCount, master_count: M.master.length,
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
        renewals: tickets.filter(t => t.pre_type === 'RENEWAL').length, ownership: tickets.filter(t => t.pre_type === 'OWNERSHIP').length,
        new_sites: tickets.filter(t => t.pre_type === 'NEW_SITE').length,
        vendor_route: tickets.filter(t => t.sign_route === 'VENDOR').length, direct_route: tickets.filter(t => t.sign_route === 'DIRECT').length,
      },
      stages, months: Object.keys(months).sort().slice(-12).map(k => Object.assign({ month: k }, months[k])),
      people: agingRows(), oldest: open.sort((a, b) => b.total_age - a.total_age).slice(0, 8),
    };
  }

  Object.assign(M, { STAGES, ACTIONS, FLOWS, CASES, PRE_STAGES, RESPONSIBLE, APPROVAL_TYPES, caseStart, quarter, ADMIN_EMAIL, todayISO, addWd, wdBetween, isWd, tatFor, canAct, validDate, isAdmin, setHolidays: list => { HOL = new Set(list); } });
})(window.SAM);
