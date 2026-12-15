/* Site Agreement Management - LIVE backend (Supabase: Postgres + Auth + Realtime).
   Used when assets/config.js has SUPABASE_URL and SUPABASE_ANON_KEY. All writes go through
   database functions in supabase/schema.sql, which check the caller's department and role. */
window.SAM = window.SAM || {};
(function (M) {
  'use strict';
  const C = window.SAM_CONFIG || {};
  if (!C.SUPABASE_URL || !C.SUPABASE_ANON_KEY || !window.supabase) return;

  const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'sam-auth' },
  });
  // Supabase needs 6+ character passwords; the prefix lets short passwords such as "1234" work.
  // sam_admin_reset_password() in schema.sql uses the same prefix.
  const authPw = pw => 'sam#' + pw;
  const check = r => { if (r.error) throw new Error(r.error.message); return r.data; };
  const profile = id => sb.from('sam_profiles').select('*').eq('id', id).maybeSingle().then(check);
  // Supabase returns at most 1000 rows per request, so read every table page by page
  const all = async (table, order) => {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const page = check(await sb.from(table).select('*').order(order).range(from, from + 999));
      out.push(...page);
      if (page.length < 1000) return out;
    }
  };

  const RPC = {
    create_ticket: a => ['sam_create_ticket', { p_flow: a.flow, p_site_id: a.site_id, p_site_name: a.site_name, p_agr_start: a.agr_start || null, p_agr_end: a.agr_end || null, p_received_on: a.received_on, p_remarks: a.remarks, p_site_info: a.site_info || null }],
    set_new_dates: a => ['sam_set_new_dates', { p_id: a.id, p_start: a.agr_start, p_end: a.agr_end }],
    master_import: a => ['sam_master_import', { p_rows: a.rows, p_replace: !!a.replace }],
    renewal_import: a => ['sam_renewal_import', { p_rows: a.rows, p_finance: a.finance, p_as_of: a.as_of || null, p_replace: !!a.replace }],
    pre_approval: a => ['sam_pre_approval', { p_id: a.id, p_approved: !!a.approved, p_date: a.date, p_note: a.note || '' }],
    legal_part: a => ['sam_legal_part', { p_id: a.id, p_part: a.part, p_date: a.date, p_note: a.note || '' }],
    ticket_action: a => ['sam_ticket_action', { p_id: a.id, p_action: a.action, p_date: a.date, p_note: a.note || '' }],
    add_comment: a => ['sam_add_comment', { p_id: a.id, p_note: a.note }],
    revert_last: a => ['sam_revert_last', { p_id: a.id, p_note: a.note }],
    create_case: a => ['sam_create_case', { p_type: a.type, p_site_id: a.site_id, p_site_name: a.site_name, p_opened_on: a.opened_on, p_remarks: a.remarks, p_site_info: a.site_info || null }],
    complete_datasheet: a => ['sam_complete_datasheet', { p_id: a.id, p_date: a.date, p_flow: a.flow, p_agr_start: a.agr_start, p_agr_end: a.agr_end, p_rent: a.rent, p_note: a.note || '', p_data: a.data || null }],
    update_profile: a => ['sam_update_profile', { p_name: a.name, p_phone: a.phone, p_designation: a.designation }],
    admin_update_user: a => ['sam_admin_update_user', { p_id: a.id, p_dept: a.dept, p_is_runner: a.is_runner, p_active: a.active }],
    admin_reset_password: a => ['sam_admin_reset_password', { p_id: a.id, p_password: a.password }],
    admin_reassign: a => ['sam_admin_reassign', { p_id: a.id, p_handler: a.handler_id, p_note: a.note || '' }],
    admin_add_holiday: a => ['sam_admin_add_holiday', { p_date: a.date, p_name: a.name }],
    admin_delete_holiday: a => ['sam_admin_delete_holiday', { p_date: a.date }],
    admin_set_tat: a => ['sam_admin_set_tat', { p_tats: a.tats }],
  };
  // Postgres raises "SAM: <message>" for rule violations; show only the message
  const friendly = e => { const m = String(e.message || e).replace(/^.*?SAM:\s*/, ''); throw new Error(m); };

  let channel = null;
  M.backend = {
    mode: 'live',
    async session() {
      const s = (await sb.auth.getSession()).data.session;
      return s ? profile(s.user.id) : null;
    },
    async login(email, pw) {
      const r = await sb.auth.signInWithPassword({ email, password: authPw(pw) });
      if (!r.error) {
        const p = await profile(r.data.user.id);
        if (!p) throw new Error('Your account has no profile yet. Ask the administrator to run supabase/schema.sql.');
        return p;
      }
      // First run: the default admin account creates itself on first sign-in.
      if (email === M.ADMIN_EMAIL && /invalid/i.test(r.error.message)) {
        const s = await sb.auth.signUp({ email, password: authPw(pw), options: { data: { name: 'Harsha P (Admin)', dept: 'ADMIN' } } });
        if (s.error) throw new Error('Invalid email or password.');
        if (!s.data.session) throw new Error('Admin account created. Turn OFF "Confirm email" in Supabase (Authentication > Sign In / Providers > Email), then sign in again.');
        return profile(s.data.user.id);
      }
      throw new Error(/confirm/i.test(r.error.message) ? 'Email not confirmed. Turn OFF "Confirm email" in Supabase (Authentication > Sign In / Providers > Email).' : 'Invalid email or password.');
    },
    async signup(f) {
      const r = await sb.auth.signUp({ email: f.email, password: authPw(f.password), options: { data: { name: f.name, dept: f.dept } } });
      if (r.error) throw new Error(/registered|exists/i.test(r.error.message) ? 'An account with this email already exists.' : r.error.message);
      if (!r.data.session) throw new Error('Account created, but Supabase is waiting for email confirmation. Ask the administrator to turn OFF "Confirm email".');
      return profile(r.data.user.id);
    },
    async logout() { if (channel) { sb.removeChannel(channel); channel = null; } await sb.auth.signOut(); },
    async changePassword(email, cur, pw) {
      const r = await sb.auth.signInWithPassword({ email, password: authPw(cur) });
      if (r.error) throw new Error('Current password is incorrect.');
      check(await sb.auth.updateUser({ password: authPw(pw) }));
    },
    async fetchAll() {
      const [profiles, tickets, runs, events, holidays, settings] = await Promise.all([
        all('sam_profiles', 'name'), all('sam_tickets', 'id'), all('sam_stage_runs', 'id'), all('sam_events', 'id'),
        all('sam_holidays', 'date'), sb.from('sam_settings').select('*').then(check)]);
      const s = {}; settings.forEach(x => { s[x.key] = x.value; });
      return { profiles, tickets, runs, events, holidays, settings: s };
    },
    fetchMaster() { return all('sam_master', 'id'); },
    async fetchSiteRef(id) {
      const [r, f] = await Promise.all([
        sb.from('sam_renewal_db').select('*').eq('site_id', id).maybeSingle().then(check),
        sb.from('sam_site_finance').select('*').eq('site_id', id).maybeSingle().then(check)]);
      return { renewal: r ? r.data : null, finance: f || null };
    },
    async renewalStats() {
      const [a, b] = await Promise.all([sb.from('sam_renewal_db').select('site_id', { count: 'exact', head: true }), sb.from('sam_site_finance').select('as_of', { count: 'exact' }).limit(1)]);
      return { renewal: a.count || 0, finance: b.count || 0, as_of: b.data && b.data[0] ? b.data[0].as_of : null };
    },
    async call(name, args) {
      const [fn, params] = RPC[name](args || {});
      return sb.rpc(fn, params).then(check).catch(friendly);
    },
    subscribe(fn) {
      if (channel) return;
      channel = sb.channel('sam-live');
      ['sam_tickets', 'sam_stage_runs', 'sam_events', 'sam_profiles', 'sam_holidays', 'sam_settings'].forEach(table =>
        channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => fn()));
      channel.subscribe();
    },
  };
})(window.SAM);
