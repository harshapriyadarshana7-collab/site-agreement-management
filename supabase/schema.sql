-- =====================================================================
-- Site Agreement Management - database, security rules and workflow
-- Run this whole file once in Supabase: SQL Editor -> New query -> Run.
-- Safe to run again after an update (it replaces functions/policies).
-- All tables are prefixed sam_ so they never clash with other apps.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- tables
create table if not exists public.sam_profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null unique,
  name        text not null,
  dept        text not null check (dept in ('ADMIN','SAQ','LEGAL')),
  is_runner   boolean not null default false,
  phone       text not null default '',
  designation text not null default '',
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.sam_tickets (
  id           bigint generated always as identity primary key,
  ref          text not null unique,
  flow         text not null check (flow in ('LEGAL','LL')),
  site_id      text not null,
  site_name    text not null,
  agr_start    date not null,
  agr_end      date not null,
  received_on  date not null,
  remarks      text not null default '',
  created_by   uuid not null references public.sam_profiles(id),
  handler_id   uuid references public.sam_profiles(id),
  stage        text not null,
  sign_route   text,
  vendor       text,
  revisions    int  not null default 0,
  status       text not null default 'OPEN' check (status in ('OPEN','COMPLETED')),
  created_at   timestamptz not null default now(),
  completed_on date
);
create unique index if not exists ux_sam_open_site on public.sam_tickets(site_id) where status = 'OPEN';

create table if not exists public.sam_stage_runs (
  id         bigint generated always as identity primary key,
  ticket_id  bigint not null references public.sam_tickets(id),
  stage      text not null,
  started_on date not null,
  due_on     date not null,
  tat        int  not null,
  ended_on   date,
  elapsed    int,
  on_time    boolean,
  actor_id   uuid references public.sam_profiles(id),
  owner_id   uuid references public.sam_profiles(id),
  outcome    text
);
create index if not exists ix_sam_runs_ticket on public.sam_stage_runs(ticket_id);

create table if not exists public.sam_events (
  id          bigint generated always as identity primary key,
  ticket_id   bigint not null references public.sam_tickets(id),
  user_id     uuid references public.sam_profiles(id),
  kind        text not null,
  stage       text,
  label       text not null,
  note        text not null default '',
  action_date date,
  at          timestamptz not null default now()
);
create index if not exists ix_sam_events_ticket on public.sam_events(ticket_id);

create table if not exists public.sam_holidays (date date primary key, name text not null);
create table if not exists public.sam_settings (key text primary key, value text not null);

-- stage rules (label is for the client; role + default TAT are enforced here)
create table if not exists public.sam_stages (stage text primary key, role text, tat int not null);
insert into public.sam_stages(stage, role, tat) values
  ('LEGAL_DRAFT','LEGAL',3), ('DRAFT_POOL','SAQ_ANY',1), ('LL_CONFIRM','HANDLER',10),
  ('LL_DRAFT_TO_LEGAL','HANDLER',1), ('LEGAL_REVIEW','LEGAL',3), ('PASS_TO_LL','HANDLER',1), ('LL_PRINT_REVIEW','HANDLER',5),
  ('PRINT_REQUEST','RUNNER',1), ('COLLECT_PRINTED','RUNNER',2), ('VENDOR_HANDOVER','HANDLER',2), ('VENDOR_SIGNING','HANDLER',14),
  ('COLLECT_SIGNED','RUNNER',1), ('DIRECT_SIGN','SAQ_ANY',14), ('LEGAL_HANDOVER','HANDLER',2), ('COMPLETED',null,0)
on conflict (stage) do update set role = excluded.role, tat = excluded.tat;

create table if not exists public.sam_actions (
  stage text not null, action text not null, label text not null, next_stage text not null, needs_note boolean not null default false,
  primary key (stage, action)
);
insert into public.sam_actions(stage, action, label, next_stage, needs_note) values
  ('LEGAL_DRAFT','submit_draft','Submit draft (draft submitted date)','DRAFT_POOL',false),
  ('DRAFT_POOL','claim','Pick from pool & handle','LL_CONFIRM',false),
  ('LL_CONFIRM','ll_accept','Landlord confirmed the draft','PRINT_REQUEST',false),
  ('LL_CONFIRM','ll_reject','Landlord rejected - back to Legal','LEGAL_DRAFT',true),
  ('LL_DRAFT_TO_LEGAL','passed_legal','Draft passed to Legal','LEGAL_REVIEW',false),
  ('LEGAL_REVIEW','review_done','Submit review (review completed date)','PASS_TO_LL',false),
  ('PASS_TO_LL','passed_ll','Reviewed draft passed to LL','LL_PRINT_REVIEW',false),
  ('LL_PRINT_REVIEW','ll_printed','LL printed & reviewed','COLLECT_PRINTED',false),
  ('LL_PRINT_REVIEW','ll_reject2','LL rejected - back to Legal review','LL_DRAFT_TO_LEGAL',true),
  ('PRINT_REQUEST','print_requested','Print requested from Legal','COLLECT_PRINTED',false),
  ('COLLECT_PRINTED','to_vendor','Collected - send via Vendor (Techno)','VENDOR_HANDOVER',false),
  ('COLLECT_PRINTED','direct','Collected - sign directly with LL','DIRECT_SIGN',false),
  ('VENDOR_HANDOVER','vendor_handed','Handed over to Techno','VENDOR_SIGNING',false),
  ('VENDOR_SIGNING','vendor_signed','Signed by LL (vendor returned)','COLLECT_SIGNED',false),
  ('COLLECT_SIGNED','signed_collected','Signed agreement collected','LEGAL_HANDOVER',false),
  ('DIRECT_SIGN','direct_signed','Signed directly by LL','LEGAL_HANDOVER',false),
  ('LEGAL_HANDOVER','legal_handed','Handed over to Legal - complete','COMPLETED',false)
on conflict (stage, action) do update set label = excluded.label, next_stage = excluded.next_stage, needs_note = excluded.needs_note;

-- Sri Lankan public holidays 2026-2027 (admin can add/remove more in the app)
insert into public.sam_holidays(date, name) values
  ('2026-01-03','Duruthu Full Moon Poya Day'),('2026-01-15','Tamil Thai Pongal Day'),('2026-02-01','Navam Full Moon Poya Day'),
  ('2026-02-04','National Day'),('2026-02-15','Mahasivarathri Day'),('2026-03-02','Madin Full Moon Poya Day'),
  ('2026-03-21','Id-Ul-Fitr (Ramazan Festival Day)'),('2026-04-01','Bak Full Moon Poya Day'),('2026-04-03','Good Friday'),
  ('2026-04-13','Sinhala and Tamil New Year''s Eve'),('2026-04-14','Sinhala and Tamil New Year''s Day'),
  ('2026-05-01','Adhi Vesak Full Moon Poya Day / May Day'),('2026-05-28','Id-Ul-Alha (Hadji Festival Day)'),
  ('2026-05-30','Vesak Full Moon Poya Day'),('2026-05-31','Day after Vesak Full Moon Poya Day'),('2026-06-29','Poson Full Moon Poya Day'),
  ('2026-07-29','Esala Full Moon Poya Day'),('2026-08-26','Milad-Un-Nabi'),('2026-08-27','Nikini Full Moon Poya Day'),
  ('2026-09-26','Binara Full Moon Poya Day'),('2026-10-25','Vap Full Moon Poya Day'),('2026-11-08','Deepavali'),
  ('2026-11-24','Il Full Moon Poya Day'),('2026-12-23','Unduvap Full Moon Poya Day'),('2026-12-25','Christmas Day'),
  ('2027-01-15','Tamil Thai Pongal Day'),('2027-01-22','Duruthu Full Moon Poya Day'),('2027-02-04','National Day'),
  ('2027-02-20','Navam Full Moon Poya Day'),('2027-03-06','Mahasivarathri Day'),('2027-03-10','Id-Ul-Fitr (Ramazan Festival Day) - tentative'),
  ('2027-03-22','Madin Full Moon Poya Day'),('2027-03-26','Good Friday'),('2027-04-13','Sinhala and Tamil New Year''s Eve'),
  ('2027-04-14','Sinhala and Tamil New Year''s Day'),('2027-04-20','Bak Full Moon Poya Day'),('2027-05-01','May Day'),
  ('2027-05-17','Id-Ul-Alha (Hadji Festival Day) - tentative'),('2027-05-19','Vesak Full Moon Poya Day'),
  ('2027-05-20','Day after Vesak Full Moon Poya Day'),('2027-06-18','Poson Full Moon Poya Day'),('2027-07-18','Esala Full Moon Poya Day'),
  ('2027-08-15','Milad-Un-Nabi - tentative'),('2027-08-16','Nikini Full Moon Poya Day'),('2027-09-15','Binara Full Moon Poya Day'),
  ('2027-10-15','Vap Full Moon Poya Day'),('2027-10-28','Deepavali'),('2027-11-13','Il Full Moon Poya Day'),
  ('2027-12-13','Unduvap Full Moon Poya Day'),('2027-12-25','Christmas Day')
on conflict (date) do nothing;

-- ---------------------------------------------------------------- helpers
create or replace function public.sam_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Colombo')::date $$;

create or replace function public.sam_me() returns public.sam_profiles
language sql stable security definer set search_path = public as $$
  select * from public.sam_profiles where id = auth.uid() and active
$$;

create or replace function public.sam_is_wd(d date) returns boolean
language sql stable set search_path = public as $$
  select extract(isodow from d) < 6 and not exists (select 1 from public.sam_holidays h where h.date = d)
$$;

create or replace function public.sam_add_wd(d date, n int) returns date
language plpgsql stable set search_path = public as $$
declare x date := d; c int := 0;
begin
  while c < n loop x := x + 1; if public.sam_is_wd(x) then c := c + 1; end if; end loop;
  return x;
end $$;

create or replace function public.sam_wd_between(a date, b date) returns int
language sql stable set search_path = public as $$
  select case when b <= a then 0 else
    (select count(*)::int from generate_series(a + 1, b, interval '1 day') g where public.sam_is_wd(g::date)) end
$$;

create or replace function public.sam_tat(p_stage text) returns int
language sql stable set search_path = public as $$
  select coalesce((select value::int from public.sam_settings where key = 'tat_' || p_stage),
                  (select tat from public.sam_stages where stage = p_stage))
$$;

create or replace function public.sam_open_run(p_ticket bigint, p_stage text, p_start date, p_handler uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_role text; v_tat int;
begin
  select role into v_role from public.sam_stages where stage = p_stage;
  v_tat := public.sam_tat(p_stage);
  insert into public.sam_stage_runs(ticket_id, stage, started_on, due_on, tat, owner_id)
  values (p_ticket, p_stage, p_start, public.sam_add_wd(p_start, v_tat), v_tat,
          case when v_role in ('HANDLER','RUNNER') then p_handler end);
end $$;

create or replace function public.sam_can_act(u public.sam_profiles, t public.sam_tickets)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_role text;
begin
  if u.id is null or t.status <> 'OPEN' then return false; end if;
  if u.dept = 'ADMIN' then return true; end if;
  select role into v_role from public.sam_stages where stage = t.stage;
  if v_role = 'LEGAL' then return u.dept = 'LEGAL'; end if;
  if v_role = 'SAQ_ANY' then return u.dept = 'SAQ'; end if;
  if v_role = 'HANDLER' then return u.dept = 'SAQ' and t.handler_id = u.id; end if;
  if v_role = 'RUNNER' then
    if u.dept <> 'SAQ' then return false; end if;
    if exists (select 1 from public.sam_profiles where is_runner and active) then return u.is_runner; end if;
    return t.handler_id = u.id;      -- no runner configured yet: the handling officer does it
  end if;
  return false;
end $$;

-- ---------------------------------------------------------------- new users -> profile
create or replace function public.sam_handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_dept text := upper(coalesce(new.raw_user_meta_data->>'dept', ''));
begin
  if v_dept = '' then return new; end if;   -- not a Site Agreement Management sign-up
  if lower(new.email) = 'harshap@hutchison.lk' and not exists (select 1 from public.sam_profiles where dept = 'ADMIN') then
    v_dept := 'ADMIN';
  elsif v_dept not in ('SAQ','LEGAL') then
    v_dept := 'SAQ';
  end if;
  insert into public.sam_profiles(id, email, name, dept, designation)
  values (new.id, lower(new.email), coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), split_part(new.email, '@', 1)), v_dept,
          case when v_dept = 'ADMIN' then 'System Administrator' else '' end)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists sam_on_auth_user_created on auth.users;
create trigger sam_on_auth_user_created after insert on auth.users
  for each row execute function public.sam_handle_new_user();

-- ---------------------------------------------------------------- actions (the browser can only call these)
create or replace function public.sam_create_ticket(p_flow text, p_site_id text, p_site_name text, p_agr_start date, p_agr_end date,
  p_received_on date, p_remarks text) returns bigint
language plpgsql security definer set search_path = public as $$
declare u public.sam_profiles := public.sam_me(); v_today date := public.sam_today(); v_id bigint; v_ref text;
        v_first text; v_handler uuid; v_el int; v_site text := upper(trim(p_site_id));
begin
  if u.id is null or u.dept not in ('SAQ','ADMIN') then raise exception 'SAM: Only SAQ officers can submit management sheets.'; end if;
  if p_flow not in ('LEGAL','LL') then raise exception 'SAM: Select the request type.'; end if;
  if v_site = '' or trim(coalesce(p_site_name,'')) = '' then raise exception 'SAM: Site ID and Site Name are required.'; end if;
  if p_agr_end <= p_agr_start then raise exception 'SAM: Agreement end date must be after the start date.'; end if;
  if p_received_on > v_today then raise exception 'SAM: Received date cannot be in the future.'; end if;
  if exists (select 1 from public.sam_tickets where site_id = v_site and status = 'OPEN') then
    raise exception 'SAM: Site % already has an open ticket.', v_site; end if;
  perform pg_advisory_xact_lock(hashtext('sam_ref'));
  select 'SAM-' || extract(year from v_today) || '-' || lpad((count(*) + 1)::text, 4, '0') into v_ref
    from public.sam_tickets where ref like 'SAM-' || extract(year from v_today) || '-%';
  v_first := case when p_flow = 'LEGAL' then 'LEGAL_DRAFT' else 'LL_DRAFT_TO_LEGAL' end;
  v_handler := case when p_flow = 'LEGAL' then null else u.id end;
  insert into public.sam_tickets(ref, flow, site_id, site_name, agr_start, agr_end, received_on, remarks, created_by, handler_id, stage)
  values (v_ref, p_flow, v_site, trim(p_site_name), p_agr_start, p_agr_end, p_received_on, left(coalesce(p_remarks,''), 1000), u.id, v_handler, v_first)
  returning id into v_id;
  -- management sheet must reach Legal within 24 h (1 working day) of being received
  v_el := public.sam_wd_between(p_received_on, v_today);
  insert into public.sam_stage_runs(ticket_id, stage, started_on, due_on, tat, ended_on, elapsed, on_time, actor_id, owner_id, outcome)
  values (v_id, 'MGMT_SHEET', p_received_on, public.sam_add_wd(p_received_on, 1), 1, v_today, v_el, v_el <= 1, u.id, u.id, 'submitted');
  perform public.sam_open_run(v_id, v_first, v_today, v_handler);
  insert into public.sam_events(ticket_id, user_id, kind, stage, label, note, action_date)
  values (v_id, u.id, 'created', 'MGMT_SHEET',
          case when p_flow = 'LEGAL' then 'Draft done by Legal' else 'Draft done by LL (Landlord)' end || ' - management sheet submitted',
          left(coalesce(p_remarks,''), 1000), v_today);
  return v_id;
end $$;

create or replace function public.sam_ticket_action(p_id bigint, p_action text, p_date date, p_note text)
returns bigint language plpgsql security definer set search_path = public as $$
declare u public.sam_profiles := public.sam_me(); t public.sam_tickets; a public.sam_actions; r public.sam_stage_runs;
        v_today date := public.sam_today(); v_date date := coalesce(p_date, public.sam_today()); v_role text;
        v_next text; v_label text; v_from text;
begin
  if u.id is null then raise exception 'SAM: Please sign in.'; end if;
  select * into t from public.sam_tickets where id = p_id for update;
  if t.id is null then raise exception 'SAM: Ticket not found.'; end if;
  select * into a from public.sam_actions where stage = t.stage and action = p_action;
  if a.action is null then raise exception 'SAM: This action is not available at the current stage.'; end if;
  if not public.sam_can_act(u, t) then
    select role into v_role from public.sam_stages where stage = t.stage;
    raise exception 'SAM: %', case v_role when 'LEGAL' then 'Only the Legal team can complete this step.'
      when 'HANDLER' then 'Only the SAQ officer handling this ticket can complete this step.'
      when 'RUNNER' then 'Only the document runner (Yasiru) can complete this step.'
      when 'SAQ_ANY' then 'Only SAQ team members can complete this step.' else 'Not allowed.' end;
  end if;
  if a.needs_note and trim(coalesce(p_note,'')) = '' then raise exception 'SAM: Please enter the reason / remarks.'; end if;
  if v_date > v_today then raise exception 'SAM: Date cannot be in the future.'; end if;
  select * into r from public.sam_stage_runs where ticket_id = t.id and ended_on is null order by id desc limit 1;
  if r.id is not null and v_date < r.started_on then
    raise exception 'SAM: Date cannot be before this stage started (%).', r.started_on; end if;

  v_next := a.next_stage; v_label := a.label; v_from := t.stage;
  if p_action = 'submit_draft' and t.handler_id is not null then
    v_next := 'LL_CONFIRM'; v_label := 'Revised draft submitted - back to handling officer'; end if;
  if p_action = 'claim' then t.handler_id := u.id; end if;
  if p_action in ('ll_reject','ll_reject2') then t.revisions := t.revisions + 1; end if;
  if p_action = 'to_vendor' then t.sign_route := 'VENDOR'; t.vendor := 'Techno'; end if;
  if p_action = 'direct' then t.sign_route := 'DIRECT'; end if;

  if r.id is not null then
    update public.sam_stage_runs set ended_on = v_date, elapsed = public.sam_wd_between(r.started_on, v_date),
      on_time = v_date <= r.due_on, actor_id = u.id, outcome = p_action where id = r.id;
  end if;
  update public.sam_tickets set handler_id = t.handler_id, revisions = t.revisions, sign_route = t.sign_route, vendor = t.vendor,
    stage = v_next, status = case when v_next = 'COMPLETED' then 'COMPLETED' else 'OPEN' end,
    completed_on = case when v_next = 'COMPLETED' then v_date end
  where id = t.id;
  if v_next <> 'COMPLETED' then perform public.sam_open_run(t.id, v_next, v_date, t.handler_id); end if;
  insert into public.sam_events(ticket_id, user_id, kind, stage, label, note, action_date)
  values (t.id, u.id, 'action', v_from, v_label, left(coalesce(p_note,''), 2000), v_date);
  return t.id;
end $$;

create or replace function public.sam_add_comment(p_id bigint, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare u public.sam_profiles := public.sam_me(); t public.sam_tickets; v_vendor boolean;
begin
  select * into t from public.sam_tickets where id = p_id;
  if u.id is null or t.id is null then raise exception 'SAM: Ticket not found.'; end if;
  if not (u.dept in ('ADMIN','SAQ') or public.sam_can_act(u, t)) then raise exception 'SAM: Legal has read-only access on this step.'; end if;
  if trim(coalesce(p_note,'')) = '' then raise exception 'SAM: Comment is empty.'; end if;
  v_vendor := t.stage in ('VENDOR_HANDOVER','VENDOR_SIGNING');
  insert into public.sam_events(ticket_id, user_id, kind, stage, label, note)
  values (t.id, u.id, case when v_vendor then 'followup' else 'comment' end, t.stage,
          case when v_vendor then 'Vendor follow-up' else 'Note' end, left(p_note, 2000));
end $$;

-- Undo the most recent step (accidental clicks). Only the person who did that step, or the admin.
-- The ticket goes back to that step and its handler, with the original start/due dates; history keeps both entries.
create or replace function public.sam_revert_last(p_id bigint, p_note text) returns bigint
language plpgsql security definer set search_path = public as $$
declare u public.sam_profiles := public.sam_me(); t public.sam_tickets; r public.sam_stage_runs; v_label text;
begin
  if u.id is null then raise exception 'SAM: Please sign in.'; end if;
  if trim(coalesce(p_note,'')) = '' then raise exception 'SAM: Please give a reason for the revert.'; end if;
  select * into t from public.sam_tickets where id = p_id for update;
  if t.id is null then raise exception 'SAM: Ticket not found.'; end if;
  select * into r from public.sam_stage_runs
   where ticket_id = t.id and ended_on is not null and outcome is not null and stage <> 'MGMT_SHEET'
   order by id desc limit 1;
  if r.id is null then raise exception 'SAM: There is no completed step to revert.'; end if;
  if not (u.dept = 'ADMIN' or r.actor_id = u.id) then
    raise exception 'SAM: Only the person who completed the last step (or the admin) can revert it.'; end if;
  select label into v_label from public.sam_actions where stage = r.stage and action = r.outcome;
  if r.outcome = 'submit_draft' and t.stage = 'LL_CONFIRM' then v_label := 'Revised draft submitted'; end if;

  delete from public.sam_stage_runs where ticket_id = t.id and ended_on is null;
  update public.sam_stage_runs set ended_on = null, elapsed = null, on_time = null, actor_id = null, outcome = null where id = r.id;
  update public.sam_tickets set stage = r.stage, status = 'OPEN', completed_on = null,
    handler_id = case when r.outcome = 'claim' then null else handler_id end,
    revisions  = case when r.outcome in ('ll_reject','ll_reject2') then greatest(revisions - 1, 0) else revisions end,
    sign_route = case when r.outcome in ('to_vendor','direct') then null else sign_route end,
    vendor     = case when r.outcome = 'to_vendor' then null else vendor end
  where id = t.id;
  insert into public.sam_events(ticket_id, user_id, kind, stage, label, note, action_date)
  values (t.id, u.id, 'revert', r.stage, 'Reverted: ' || coalesce(v_label, r.outcome), left(p_note, 2000), public.sam_today());
  return t.id;
end $$;

-- users may change only their OWN details
create or replace function public.sam_update_profile(p_name text, p_phone text, p_designation text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'SAM: Please sign in.'; end if;
  if length(trim(coalesce(p_name,''))) < 2 then raise exception 'SAM: Name is too short.'; end if;
  update public.sam_profiles set name = trim(p_name), phone = left(coalesce(p_phone,''), 30), designation = left(coalesce(p_designation,''), 80)
  where id = auth.uid();
end $$;

-- ---------------------------------------------------------------- admin
create or replace function public.sam_require_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce((public.sam_me()).dept, '') <> 'ADMIN' then raise exception 'SAM: Admin only.'; end if;
end $$;

create or replace function public.sam_admin_update_user(p_id uuid, p_dept text, p_is_runner boolean, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
declare p public.sam_profiles;
begin
  perform public.sam_require_admin();
  select * into p from public.sam_profiles where id = p_id;
  if p.id is null then raise exception 'SAM: User not found.'; end if;
  if p.dept = 'ADMIN' then raise exception 'SAM: The default admin account cannot be changed here.'; end if;
  update public.sam_profiles set
    dept = case when p_dept in ('SAQ','LEGAL') then p_dept else dept end,
    is_runner = coalesce(p_is_runner, is_runner),
    active = coalesce(p_active, active)
  where id = p_id;
end $$;

create or replace function public.sam_admin_reset_password(p_id uuid, p_password text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public.sam_require_admin();
  if length(coalesce(p_password,'')) < 4 then raise exception 'SAM: Password must be at least 4 characters.'; end if;
  if (select dept from public.sam_profiles where id = p_id) = 'ADMIN' then raise exception 'SAM: Use My profile to change the admin password.'; end if;
  update auth.users set encrypted_password = extensions.crypt('sam#' || p_password, extensions.gen_salt('bf')), updated_at = now() where id = p_id;
end $$;

create or replace function public.sam_admin_reassign(p_id bigint, p_handler uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare t public.sam_tickets; nu public.sam_profiles;
begin
  perform public.sam_require_admin();
  select * into t from public.sam_tickets where id = p_id;
  select * into nu from public.sam_profiles where id = p_handler and dept = 'SAQ' and active;
  if t.id is null or nu.id is null then raise exception 'SAM: Ticket or SAQ officer not found.'; end if;
  update public.sam_tickets set handler_id = nu.id where id = p_id;
  update public.sam_stage_runs set owner_id = nu.id where ticket_id = p_id and ended_on is null and owner_id is not null;
  insert into public.sam_events(ticket_id, user_id, kind, stage, label, note)
  values (p_id, auth.uid(), 'reassign', t.stage, 'Reassigned to ' || nu.name, left(coalesce(p_note,''), 500));
end $$;

create or replace function public.sam_admin_add_holiday(p_date date, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.sam_require_admin();
  insert into public.sam_holidays(date, name) values (p_date, left(trim(p_name), 100))
  on conflict (date) do update set name = excluded.name;
end $$;

create or replace function public.sam_admin_delete_holiday(p_date date) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.sam_require_admin();
  delete from public.sam_holidays where date = p_date;
end $$;

create or replace function public.sam_admin_set_tat(p_tats jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare k text; v text;
begin
  perform public.sam_require_admin();
  for k, v in select * from jsonb_each_text(p_tats) loop
    if exists (select 1 from public.sam_stages where stage = k and stage <> 'COMPLETED') and v ~ '^\d+$' and v::int between 1 and 60 then
      insert into public.sam_settings(key, value) values ('tat_' || k, v) on conflict (key) do update set value = excluded.value;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------- security: read for signed-in active users, write only via functions
do $$
declare t text;
begin
  foreach t in array array['sam_profiles','sam_tickets','sam_stage_runs','sam_events','sam_holidays','sam_settings','sam_stages','sam_actions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists sam_read on public.%I', t);
    execute format('create policy sam_read on public.%I for select to authenticated using ((public.sam_me()).id is not null)', t);
    execute format('revoke insert, update, delete on public.%I from anon, authenticated', t);
  end loop;
end $$;
-- explicit API grants (needed when "Grant API access to new tables automatically" is off)
grant usage on schema public to anon, authenticated;
grant select on public.sam_profiles, public.sam_tickets, public.sam_stage_runs, public.sam_events,
  public.sam_holidays, public.sam_settings, public.sam_stages, public.sam_actions to authenticated;
grant execute on function
  public.sam_create_ticket(text, text, text, date, date, date, text),
  public.sam_ticket_action(bigint, text, date, text),
  public.sam_add_comment(bigint, text),
  public.sam_revert_last(bigint, text),
  public.sam_update_profile(text, text, text),
  public.sam_admin_update_user(uuid, text, boolean, boolean),
  public.sam_admin_reset_password(uuid, text),
  public.sam_admin_reassign(bigint, uuid, text),
  public.sam_admin_add_holiday(date, text),
  public.sam_admin_delete_holiday(date),
  public.sam_admin_set_tat(jsonb),
  public.sam_me(), public.sam_today(), public.sam_is_wd(date), public.sam_add_wd(date, int),
  public.sam_wd_between(date, date), public.sam_tat(text)
to authenticated;

-- a signed-in user may always read their own profile (to see "account disabled")
drop policy if exists sam_read_self on public.sam_profiles;
create policy sam_read_self on public.sam_profiles for select to authenticated using (id = auth.uid());

revoke execute on function public.sam_open_run(bigint, text, date, uuid) from public, anon, authenticated;
revoke execute on function public.sam_handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------- realtime
do $$
declare t text;
begin
  foreach t in array array['sam_profiles','sam_tickets','sam_stage_runs','sam_events','sam_holidays','sam_settings'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; when undefined_object then null;
    end;
  end loop;
end $$;
