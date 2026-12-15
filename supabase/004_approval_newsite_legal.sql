-- =====================================================================
-- Site Agreement Management - upgrade 004
-- * "New Site" pre-agreement case (same path as Agreement Renewal)
-- * datasheet -> management approval (by email; the SAQ officer records the outcome)
--     approved  -> management sheet to Legal, agreement process starts
--     rejected  -> back to the start of the case ("redo the process")
-- * after "Hand over to Legal": stamp duty (Finance) + Hutch signature in parallel (Legal),
--   send to registration (Legal), registered copy to SAQ (Legal), LL's copy sent (SAQ) -> complete
-- Run AFTER schema.sql, 002 and 003. Safe to run again.
-- =====================================================================

alter table public.sam_tickets drop constraint if exists sam_tickets_pre_type_check;
alter table public.sam_tickets add constraint sam_tickets_pre_type_check check (pre_type in ('RENEWAL','OWNERSHIP','NEW_SITE'));
alter table public.sam_tickets add column if not exists stamp_on date;   -- stamp duty received from Finance
alter table public.sam_tickets add column if not exists stamp_by uuid references public.sam_profiles(id) on delete set null;
alter table public.sam_tickets add column if not exists sign_on  date;   -- Hutch signature collected
alter table public.sam_tickets add column if not exists sign_by  uuid references public.sam_profiles(id) on delete set null;

insert into public.sam_stages(stage, role, tat) values
  ('PRE_APPROVAL','HANDLER',3),
  ('LG_STAMP_SIGN','LEGAL',5), ('LG_REGISTRATION','LEGAL',2), ('LG_REG_HANDOVER','LEGAL',20), ('SAQ_LL_COPY','HANDLER',2)
on conflict (stage) do update set role = excluded.role, tat = excluded.tat;

-- handover to Legal no longer completes the ticket
update public.sam_actions set label = 'Handed over to Legal', next_stage = 'LG_STAMP_SIGN'
 where stage = 'LEGAL_HANDOVER' and action = 'legal_handed';
insert into public.sam_actions(stage, action, label, next_stage, needs_note) values
  ('LG_REGISTRATION','reg_sent','Sent to registration','LG_REG_HANDOVER',false),
  ('LG_REG_HANDOVER','reg_handed','Registered copy handed over to SAQ','SAQ_LL_COPY',false),
  ('SAQ_LL_COPY','ll_copy_sent','LL''s copy sent - complete','COMPLETED',false)
on conflict (stage, action) do update set label = excluded.label, next_stage = excluded.next_stage, needs_note = excluded.needs_note;
-- PRE_APPROVAL and LG_STAMP_SIGN are handled by sam_pre_approval / sam_legal_part (not plain actions)

create or replace function public.sam_case_start(p_type text) returns text
language sql immutable as $$ select case when p_type = 'OWNERSHIP' then 'OC_PROCEED' else 'RN_CONTACT_LL' end $$;

-- ---------------------------------------------------------------- open a case (now also New Site)
create or replace function public.sam_create_case(p_type text, p_site_id text, p_site_name text, p_opened_on date, p_remarks text,
  p_site_info jsonb default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare u public.sam_profiles := public.sam_me(); v_today date := public.sam_today(); v_id bigint;
        v_site text := upper(trim(p_site_id)); v_first text; v_on date := coalesce(p_opened_on, public.sam_today());
begin
  if u.id is null or u.dept not in ('SAQ','ADMIN') then raise exception 'SAM: Only SAQ officers can open pre-agreement cases.'; end if;
  if p_type not in ('RENEWAL','OWNERSHIP','NEW_SITE') then raise exception 'SAM: Select Agreement Renewal, New Site or Ownership Change.'; end if;
  if v_site = '' or trim(coalesce(p_site_name,'')) = '' then raise exception 'SAM: Site ID and Site Name are required.'; end if;
  if v_on > v_today then raise exception 'SAM: The date cannot be in the future.'; end if;
  if exists (select 1 from public.sam_tickets where site_id = v_site and status = 'OPEN') then
    raise exception 'SAM: Site % already has an open ticket.', v_site; end if;
  v_first := public.sam_case_start(p_type);
  insert into public.sam_tickets(ref, pre_type, flow, site_id, site_name, received_on, remarks, created_by, handler_id, stage, site_info)
  values (public.sam_next_ref(), p_type, null, v_site, trim(p_site_name), v_on, left(coalesce(p_remarks,''), 1000), u.id, u.id, v_first, p_site_info)
  returning id into v_id;
  perform public.sam_open_run(v_id, v_first, v_on, u.id);
  insert into public.sam_events(ticket_id, user_id, kind, stage, label, note, action_date)
  values (v_id, u.id, 'created', v_first,
          case p_type when 'RENEWAL' then 'Agreement renewal case opened' when 'NEW_SITE' then 'New site case opened'
                      else 'Ownership change case opened - LL termination notice received' end,
          left(coalesce(p_remarks,''), 1000), v_on);
  return v_id;
end $$;

-- ---------------------------------------------------------------- management approval outcome (recorded by the SAQ officer)
create or replace function public.sam_pre_approval(p_id bigint, p_approved boolean, p_date date, p_note text) returns bigint
language plpgsql security definer set search_path = public as $$
declare u public.sam_profiles := public.sam_me(); t public.sam_tickets; r public.sam_stage_runs;
        v_today date := public.sam_today(); v_date date := coalesce(p_date, public.sam_today()); v_next text;
begin
  if u.id is null then raise exception 'SAM: Please sign in.'; end if;
  select * into t from public.sam_tickets where id = p_id for update;
  if t.id is null then raise exception 'SAM: Ticket not found.'; end if;
  if t.stage <> 'PRE_APPROVAL' or t.status <> 'OPEN' then raise exception 'SAM: This ticket is not waiting for management approval.'; end if;
  if not public.sam_can_act(u, t) then raise exception 'SAM: Only the SAQ officer handling this case can record the approval.'; end if;
  if not p_approved and trim(coalesce(p_note,'')) = '' then raise exception 'SAM: Please enter why it was not approved.'; end if;
  if v_date > v_today then raise exception 'SAM: Date cannot be in the future.'; end if;
  select * into r from public.sam_stage_runs where ticket_id = t.id and ended_on is null order by id desc limit 1;
  if r.id is not null and v_date < r.started_on then raise exception 'SAM: Date cannot be before this stage started (%).', r.started_on; end if;
  if r.id is not null then
    update public.sam_stage_runs set ended_on = v_date, elapsed = public.sam_wd_between(r.started_on, v_date),
      on_time = v_date <= r.due_on, actor_id = u.id, outcome = case when p_approved then 'approval_obtained' else 'approval_rejected' end
     where id = r.id;
  end if;
  if p_approved then
    -- the approved datasheet is the management sheet: it reaches Legal the same day
    insert into public.sam_stage_runs(ticket_id, stage, started_on, due_on, tat, ended_on, elapsed, on_time, actor_id, owner_id, outcome)
    values (t.id, 'MGMT_SHEET', v_date, public.sam_add_wd(v_date, 1), 1, v_date, 0, true, u.id, u.id, 'submitted');
    v_next := case when t.flow = 'LEGAL' then 'LEGAL_DRAFT' else 'LL_DRAFT_TO_LEGAL' end;
  else
    v_next := public.sam_case_start(t.pre_type);   -- redo the process from the start
  end if;
  update public.sam_tickets set stage = v_next where id = t.id;
  perform public.sam_open_run(t.id, v_next, v_date, t.handler_id);
  insert into public.sam_events(ticket_id, user_id, kind, stage, label, note, action_date)
  values (t.id, u.id, 'action', 'PRE_APPROVAL',
          case when p_approved then 'Management approval obtained - management sheet to Legal' else 'Not approved by management - redo the process' end,
          left(coalesce(p_note,''), 2000), v_date);
  return t.id;
end $$;

-- ---------------------------------------------------------------- Legal: stamp duty + Hutch signature (parallel)
create or replace function public.sam_legal_part(p_id bigint, p_part text, p_date date, p_note text) returns bigint
language plpgsql security definer set search_path = public as $$
declare u public.sam_profiles := public.sam_me(); t public.sam_tickets; r public.sam_stage_runs;
        v_today date := public.sam_today(); v_date date := coalesce(p_date, public.sam_today()); v_end date;
begin
  if u.id is null then raise exception 'SAM: Please sign in.'; end if;
  select * into t from public.sam_tickets where id = p_id for update;
  if t.id is null or t.stage <> 'LG_STAMP_SIGN' or t.status <> 'OPEN' then raise exception 'SAM: This ticket is not at the stamp duty / signature step.'; end if;
  if u.dept not in ('LEGAL','ADMIN') then raise exception 'SAM: Only the Legal team can complete this step.'; end if;
  if p_part not in ('stamp','sign') then raise exception 'SAM: Unknown step.'; end if;
  if (p_part = 'stamp' and t.stamp_on is not null) or (p_part = 'sign' and t.sign_on is not null) then raise exception 'SAM: Already recorded.'; end if;
  if v_date > v_today then raise exception 'SAM: Date cannot be in the future.'; end if;
  select * into r from public.sam_stage_runs where ticket_id = t.id and ended_on is null order by id desc limit 1;
  if r.id is not null and v_date < r.started_on then raise exception 'SAM: Date cannot be before this stage started (%).', r.started_on; end if;
  if p_part = 'stamp' then update public.sam_tickets set stamp_on = v_date, stamp_by = u.id where id = t.id; t.stamp_on := v_date;
  else update public.sam_tickets set sign_on = v_date, sign_by = u.id where id = t.id; t.sign_on := v_date; end if;
  insert into public.sam_events(ticket_id, user_id, kind, stage, label, note, action_date)
  values (t.id, u.id, 'action', 'LG_STAMP_SIGN', case when p_part = 'stamp' then 'Stamp duty received from Finance' else 'Hutch signature collected' end,
          left(coalesce(p_note,''), 2000), v_date);
  if t.stamp_on is not null and t.sign_on is not null then   -- both done: on to registration
    v_end := greatest(t.stamp_on, t.sign_on);
    if r.id is not null then
      update public.sam_stage_runs set ended_on = v_end, elapsed = public.sam_wd_between(r.started_on, v_end),
        on_time = v_end <= r.due_on, actor_id = u.id,
        outcome = case when p_part = 'stamp' then 'stamp_done' else 'hutch_signed' end   -- the part that finished the step
      where id = r.id;
    end if;
    update public.sam_tickets set stage = 'LG_REGISTRATION' where id = t.id;
    perform public.sam_open_run(t.id, 'LG_REGISTRATION', v_end, t.handler_id);
  end if;
  return t.id;
end $$;

-- ---------------------------------------------------------------- revert: new steps
create or replace function public.sam_revert_last(p_id bigint, p_note text) returns bigint
language plpgsql security definer set search_path = public as $$
declare u public.sam_profiles := public.sam_me(); t public.sam_tickets; r public.sam_stage_runs; v_label text;
        v_part text; v_part_by uuid;
begin
  if u.id is null then raise exception 'SAM: Please sign in.'; end if;
  if trim(coalesce(p_note,'')) = '' then raise exception 'SAM: Please give a reason for the revert.'; end if;
  select * into t from public.sam_tickets where id = p_id for update;
  if t.id is null then raise exception 'SAM: Ticket not found.'; end if;

  -- a single stamp-duty / signature record while still at that step
  if t.stage = 'LG_STAMP_SIGN' and (t.stamp_on is not null or t.sign_on is not null) then
    v_part := case when t.sign_on is null then 'stamp' when t.stamp_on is null then 'sign' else null end;
    v_part_by := case when v_part = 'stamp' then t.stamp_by else t.sign_by end;
    if not (u.dept = 'ADMIN' or v_part_by = u.id) then
      raise exception 'SAM: Only the person who completed the last step (or the admin) can revert it.'; end if;
    if v_part = 'stamp' then update public.sam_tickets set stamp_on = null, stamp_by = null where id = t.id;
    else update public.sam_tickets set sign_on = null, sign_by = null where id = t.id; end if;
    insert into public.sam_events(ticket_id, user_id, kind, stage, label, note, action_date)
    values (t.id, u.id, 'revert', t.stage, 'Reverted: ' || case when v_part = 'stamp' then 'Stamp duty received from Finance' else 'Hutch signature collected' end,
            left(p_note, 2000), public.sam_today());
    return t.id;
  end if;

  select * into r from public.sam_stage_runs
   where ticket_id = t.id and ended_on is not null and outcome is not null and stage <> 'MGMT_SHEET'
   order by id desc limit 1;
  if r.id is null then raise exception 'SAM: There is no completed step to revert.'; end if;
  if not (u.dept = 'ADMIN' or r.actor_id = u.id) then
    raise exception 'SAM: Only the person who completed the last step (or the admin) can revert it.'; end if;
  select label into v_label from public.sam_actions where stage = r.stage and action = r.outcome;
  v_label := coalesce(v_label, case r.outcome when 'datasheet_done' then 'Datasheet created'
    when 'approval_obtained' then 'Management approval obtained' when 'approval_rejected' then 'Not approved by management'
    when 'stamp_sign_done' then 'Stamp duty & Hutch signature' else r.outcome end);

  if t.status = 'COMPLETED' and t.master_id is not null then
    if t.master_prev is null then delete from public.sam_master where id = t.master_id;
    else
      update public.sam_master s set agreement_id = p.agreement_id, site_name = p.site_name, agr_start = p.agr_start, agr_end = p.agr_end,
        start_quarter = p.start_quarter, end_quarter = p.end_quarter, source = p.source, last_ref = p.last_ref,
        updated_by = p.updated_by, updated_at = p.updated_at
      from jsonb_populate_record(null::public.sam_master, t.master_prev) p where s.id = t.master_id;
    end if;
  end if;

  delete from public.sam_stage_runs where ticket_id = t.id and ended_on is null;
  if r.outcome = 'approval_obtained' then
    delete from public.sam_stage_runs where ticket_id = t.id and stage = 'MGMT_SHEET';
  end if;
  update public.sam_stage_runs set ended_on = null, elapsed = null, on_time = null, actor_id = null, outcome = null where id = r.id;
  update public.sam_tickets set stage = r.stage, status = 'OPEN', completed_on = null, master_id = null, master_prev = null,
    handler_id = case when r.outcome = 'claim' then null else handler_id end,
    revisions  = case when r.outcome in ('ll_reject','ll_reject2') then greatest(revisions - 1, 0) else revisions end,
    sign_route = case when r.outcome in ('to_vendor','direct') then null else sign_route end,
    vendor     = case when r.outcome = 'to_vendor' then null else vendor end,
    flow         = case when r.outcome = 'datasheet_done' then null else flow end,
    agr_start    = case when r.outcome = 'datasheet_done' then null else agr_start end,
    agr_end      = case when r.outcome = 'datasheet_done' then null else agr_end end,
    monthly_rent = case when r.outcome = 'datasheet_done' then null else monthly_rent end,
    datasheet_on = case when r.outcome = 'datasheet_done' then null else datasheet_on end,
    datasheet    = case when r.outcome = 'datasheet_done' then null else datasheet end,
    -- undoing "both done" re-opens the step with the part that finished it
    sign_on  = case when r.stage = 'LG_STAMP_SIGN' and r.outcome = 'hutch_signed' then null else sign_on end,
    sign_by  = case when r.stage = 'LG_STAMP_SIGN' and r.outcome = 'hutch_signed' then null else sign_by end,
    stamp_on = case when r.stage = 'LG_STAMP_SIGN' and r.outcome = 'stamp_done' then null else stamp_on end,
    stamp_by = case when r.stage = 'LG_STAMP_SIGN' and r.outcome = 'stamp_done' then null else stamp_by end
  where id = t.id;
  insert into public.sam_events(ticket_id, user_id, kind, stage, label, note, action_date)
  values (t.id, u.id, 'revert', r.stage, 'Reverted: ' || v_label, left(p_note, 2000), public.sam_today());
  return t.id;
end $$;

-- ---------------------------------------------------------------- Agreement Renewal Data Base + Revenue & opex (datasheet auto-fill)
alter table public.sam_tickets add column if not exists datasheet jsonb;   -- full datasheet content (PDF is built from this)

create table if not exists public.sam_renewal_db (      -- latest "New DB" row per site
  site_id    text primary key,
  applied_on date,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.sam_site_finance (    -- "Revenue and opex" sheet
  site_id        text primary key,
  net_data       numeric, net_voice numeric, net_total numeric,
  sharing_income numeric, opex numeric,
  as_of          text,
  updated_at     timestamptz not null default now()
);
do $$
declare t text;
begin
  foreach t in array array['sam_renewal_db','sam_site_finance'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists sam_read on public.%I', t);
    execute format('create policy sam_read on public.%I for select to authenticated using ((public.sam_me()).id is not null)', t);
    execute format('revoke insert, update, delete on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- admin import, in batches; p_replace clears the table first ("where true" for Supabase's safeupdate guard)
create or replace function public.sam_renewal_import(p_rows jsonb, p_finance jsonb, p_as_of text, p_replace boolean) returns int
language plpgsql security definer set search_path = public as $$
declare v_count int := 0; v_n int;
begin
  perform public.sam_require_admin();
  if p_replace then delete from public.sam_renewal_db where true; delete from public.sam_site_finance where true; end if;
  insert into public.sam_renewal_db(site_id, applied_on, data)
  select upper(trim(x->>'site_id')), nullif(x->>'applied_date','')::date, x
    from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) x
   where coalesce(trim(x->>'site_id'),'') <> ''
  on conflict (site_id) do update set data = excluded.data, applied_on = excluded.applied_on, updated_at = now()
   where coalesce(excluded.applied_on, '1900-01-01') >= coalesce(public.sam_renewal_db.applied_on, '1900-01-01');
  get diagnostics v_n = row_count; v_count := v_count + v_n;
  insert into public.sam_site_finance(site_id, net_data, net_voice, net_total, sharing_income, opex, as_of)
  select upper(trim(f->>'site_id')), (f->>'net_data')::numeric, (f->>'net_voice')::numeric, (f->>'net_total')::numeric,
         (f->>'sharing_income')::numeric, (f->>'opex')::numeric, p_as_of
    from jsonb_array_elements(coalesce(p_finance, '[]'::jsonb)) f
   where coalesce(trim(f->>'site_id'),'') <> ''
  on conflict (site_id) do update set net_data = excluded.net_data, net_voice = excluded.net_voice, net_total = excluded.net_total,
    sharing_income = excluded.sharing_income, opex = excluded.opex, as_of = excluded.as_of, updated_at = now();
  get diagnostics v_n = row_count; v_count := v_count + v_n;
  return v_count;
end $$;

-- datasheet now also stores the full datasheet content
drop function if exists public.sam_complete_datasheet(bigint, date, text, date, date, numeric, text);
create or replace function public.sam_complete_datasheet(p_id bigint, p_date date, p_flow text, p_agr_start date, p_agr_end date,
  p_rent numeric, p_note text, p_data jsonb default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare u public.sam_profiles := public.sam_me(); t public.sam_tickets; r public.sam_stage_runs;
        v_today date := public.sam_today(); v_date date := coalesce(p_date, public.sam_today());
begin
  if u.id is null then raise exception 'SAM: Please sign in.'; end if;
  select * into t from public.sam_tickets where id = p_id for update;
  if t.id is null then raise exception 'SAM: Ticket not found.'; end if;
  if t.stage <> 'PRE_DATASHEET' or t.status <> 'OPEN' then raise exception 'SAM: This ticket is not at the datasheet step.'; end if;
  if not public.sam_can_act(u, t) then raise exception 'SAM: Only the SAQ officer handling this case can create the datasheet.'; end if;
  if p_flow not in ('LEGAL','LL') then raise exception 'SAM: Choose how the draft is prepared (Legal or LL).'; end if;
  if p_agr_start is null or p_agr_end is null or p_agr_end <= p_agr_start then raise exception 'SAM: Enter valid proposed commencement and expiry dates.'; end if;
  if p_rent is not null and p_rent < 0 then raise exception 'SAM: Monthly rent must be a positive number.'; end if;
  if v_date > v_today then raise exception 'SAM: Date cannot be in the future.'; end if;
  select * into r from public.sam_stage_runs where ticket_id = t.id and ended_on is null order by id desc limit 1;
  if r.id is not null and v_date < r.started_on then raise exception 'SAM: Date cannot be before this stage started (%).', r.started_on; end if;
  if r.id is not null then
    update public.sam_stage_runs set ended_on = v_date, elapsed = public.sam_wd_between(r.started_on, v_date),
      on_time = v_date <= r.due_on, actor_id = u.id, outcome = 'datasheet_done' where id = r.id;
  end if;
  update public.sam_tickets set flow = p_flow, agr_start = p_agr_start, agr_end = p_agr_end, monthly_rent = p_rent,
    datasheet_on = v_date, datasheet = p_data, stage = 'PRE_APPROVAL' where id = t.id;
  perform public.sam_open_run(t.id, 'PRE_APPROVAL', v_date, t.handler_id);
  insert into public.sam_events(ticket_id, user_id, kind, stage, label, note, action_date)
  values (t.id, u.id, 'action', 'PRE_DATASHEET', 'Datasheet created - sent for management approval', left(coalesce(p_note,''), 2000), v_date);
  return t.id;
end $$;

grant execute on function
  public.sam_create_case(text, text, text, date, text, jsonb),
  public.sam_complete_datasheet(bigint, date, text, date, date, numeric, text, jsonb),
  public.sam_renewal_import(jsonb, jsonb, text, boolean),
  public.sam_pre_approval(bigint, boolean, date, text),
  public.sam_legal_part(bigint, text, date, text),
  public.sam_revert_last(bigint, text),
  public.sam_case_start(text)
to authenticated;

select 'upgrade 004 applied' as result;
