-- =====================================================================
-- Site Agreement Management - upgrade 003: Master data (Agreement list)
-- * sam_master holds the "Master data (Agreement list)" workbook (sheets Main + Sub, same headers)
-- * admin import (replace) / everyone reads; SAQ + admin export from the app
-- * new agreement dates are entered during the process; completing a ticket writes them
--   into the site's Main row (or adds the site), and Revert restores the previous row
-- Run AFTER schema.sql and 002. Safe to run again.
-- =====================================================================

-- ---------------------------------------------------------------- master table
create table if not exists public.sam_master (
  id            bigint generated always as identity primary key,
  agreement_id  text,                                  -- "Agreement ID"
  site_id       text not null,                         -- "Site ID"
  site_name     text,                                  -- "Site Name"
  party         text,                                  -- "Tower Owner" (Main) / "Other Party" (Sub)
  land_owner    text,                                  -- "Land Owner"
  site_address  text,                                  -- "Site Address"
  site_status   text,                                  -- "Site Status"
  category      text not null check (category in ('Main','Sub')),   -- "Category"
  agr_start     date,                                  -- "Agreement Start Date"
  agr_end       date,                                  -- "Agreement End Date"
  start_quarter text,                                  -- "Start Quarter"
  end_quarter   text,                                  -- "End Quarter"
  type          text,                                  -- "Type" (Main only: Own / Sharing)
  source        text not null default 'import',        -- import | process
  last_ref      text,                                  -- last ticket that updated this row
  updated_by    uuid references public.sam_profiles(id) on delete set null,
  updated_at    timestamptz not null default now()
);
create unique index if not exists ux_sam_master_agreement on public.sam_master(agreement_id) where agreement_id is not null;
create unique index if not exists ux_sam_master_main_site on public.sam_master(site_id) where category = 'Main';
create index if not exists ix_sam_master_site on public.sam_master(site_id);
create index if not exists ix_sam_master_name on public.sam_master(lower(site_name));

alter table public.sam_master enable row level security;
drop policy if exists sam_read on public.sam_master;
create policy sam_read on public.sam_master for select to authenticated using ((public.sam_me()).id is not null);
revoke insert, update, delete on public.sam_master from anon, authenticated;
grant select on public.sam_master to authenticated;

-- ---------------------------------------------------------------- tickets: new-site details + master link
alter table public.sam_tickets add column if not exists site_info jsonb;      -- details for a site not yet in the master
alter table public.sam_tickets add column if not exists master_id bigint;     -- master row written at completion
alter table public.sam_tickets add column if not exists master_prev jsonb;    -- that row before completion (for Revert)

-- ---------------------------------------------------------------- helpers
-- quarter label exactly as in the workbook: 2023 and earlier -> "≤23-Qn", later -> "YY-Qn"
create or replace function public.sam_quarter(d date) returns text
language sql immutable as $$
  select case when d is null then null
              when extract(year from d) <= 2023 then '≤23-Q' || extract(quarter from d)
              else to_char(d, 'YY') || '-Q' || extract(quarter from d) end
$$;

create or replace function public.sam_next_agreement_id() returns text
language sql stable security definer set search_path = public as $$
  select 'AG-' || lpad((coalesce(max(substring(agreement_id from '^AG-(\d+)$')::int), 0) + 1)::text, 4, '0')
    from public.sam_master
$$;
revoke execute on function public.sam_next_agreement_id() from public, anon, authenticated;

-- write a completed ticket's new agreement into the master (Main row of the site)
create or replace function public.sam_master_apply(p_ticket bigint) returns void
language plpgsql security definer set search_path = public as $$
declare t public.sam_tickets; m public.sam_master; v_id bigint;
begin
  select * into t from public.sam_tickets where id = p_ticket;
  select * into m from public.sam_master where site_id = t.site_id and category = 'Main';
  if m.id is not null then
    update public.sam_master set agr_start = t.agr_start, agr_end = t.agr_end,
      start_quarter = public.sam_quarter(t.agr_start), end_quarter = public.sam_quarter(t.agr_end),
      agreement_id = coalesce(agreement_id, public.sam_next_agreement_id()),
      site_name = coalesce(nullif(site_name, ''), t.site_name),
      source = 'process', last_ref = t.ref, updated_by = auth.uid(), updated_at = now()
    where id = m.id;
    update public.sam_tickets set master_id = m.id, master_prev = to_jsonb(m) where id = t.id;
  else
    insert into public.sam_master(agreement_id, site_id, site_name, party, land_owner, site_address, site_status, category,
      agr_start, agr_end, start_quarter, end_quarter, type, source, last_ref, updated_by)
    values (public.sam_next_agreement_id(), t.site_id, t.site_name, nullif(t.site_info->>'party',''), nullif(t.site_info->>'land_owner',''),
      nullif(t.site_info->>'site_address',''), coalesce(nullif(t.site_info->>'site_status',''), 'On Air'), 'Main',
      t.agr_start, t.agr_end, public.sam_quarter(t.agr_start), public.sam_quarter(t.agr_end), nullif(t.site_info->>'type',''),
      'process', t.ref, auth.uid())
    returning id into v_id;
    update public.sam_tickets set master_id = v_id, master_prev = null where id = t.id;
  end if;
end $$;
revoke execute on function public.sam_master_apply(bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------- import (admin): one batch of rows; p_replace clears the master first
create or replace function public.sam_master_import(p_rows jsonb, p_replace boolean) returns int
language plpgsql security definer set search_path = public as $$
declare v_count int;
begin
  perform public.sam_require_admin();
  -- "where true": Supabase's safeupdate guard rejects a DELETE without a WHERE clause from API calls
  if p_replace then delete from public.sam_master where true; end if;
  insert into public.sam_master(agreement_id, site_id, site_name, party, land_owner, site_address, site_status, category,
    agr_start, agr_end, start_quarter, end_quarter, type, source, updated_by)
  select nullif(trim(x.agreement_id),''), upper(trim(x.site_id)), nullif(trim(x.site_name),''), nullif(trim(x.party),''),
         nullif(trim(x.land_owner),''), nullif(trim(x.site_address),''), nullif(trim(x.site_status),''),
         case when x.category = 'Sub' then 'Sub' else 'Main' end, x.agr_start, x.agr_end,
         coalesce(nullif(trim(x.start_quarter),''), public.sam_quarter(x.agr_start)),
         coalesce(nullif(trim(x.end_quarter),''), public.sam_quarter(x.agr_end)),
         nullif(trim(x.type),''), 'import', auth.uid()
    from jsonb_to_recordset(p_rows) as x(agreement_id text, site_id text, site_name text, party text, land_owner text,
         site_address text, site_status text, category text, agr_start date, agr_end date, start_quarter text, end_quarter text, type text)
   where coalesce(trim(x.site_id), '') <> ''
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- ---------------------------------------------------------------- new agreement dates during the process
create or replace function public.sam_set_new_dates(p_id bigint, p_start date, p_end date) returns void
language plpgsql security definer set search_path = public as $$
declare u public.sam_profiles := public.sam_me(); t public.sam_tickets;
begin
  if u.id is null then raise exception 'SAM: Please sign in.'; end if;
  select * into t from public.sam_tickets where id = p_id for update;
  if t.id is null or t.status <> 'OPEN' then raise exception 'SAM: Only open tickets can be updated.'; end if;
  if not (u.dept = 'ADMIN' or (u.dept = 'SAQ' and (t.handler_id = u.id or (t.handler_id is null and t.created_by = u.id)))) then
    raise exception 'SAM: Only the SAQ officer handling this ticket can set the new agreement dates.'; end if;
  if t.stage in ('RN_CONTACT_LL','RN_NEGOTIATE','RN_FINALIZE','RN_COLLECT_DOC','OC_PROCEED','OC_COLLECT_DOC','OC_NEGOTIATE','PRE_DATASHEET') then
    raise exception 'SAM: Enter the new agreement dates at the datasheet step.'; end if;
  if p_start is null or p_end is null or p_end <= p_start then raise exception 'SAM: Enter a valid new agreement start and end date.'; end if;
  update public.sam_tickets set agr_start = p_start, agr_end = p_end where id = t.id;
  insert into public.sam_events(ticket_id, user_id, kind, stage, label, note)
  values (t.id, u.id, 'comment', t.stage, 'New agreement dates: ' || to_char(p_start, 'DD Mon YYYY') || ' to ' || to_char(p_end, 'DD Mon YYYY'), '');
end $$;

-- ---------------------------------------------------------------- create ticket / case (dates now optional, new-site details)
drop function if exists public.sam_create_ticket(text, text, text, date, date, date, text);
create or replace function public.sam_create_ticket(p_flow text, p_site_id text, p_site_name text, p_agr_start date, p_agr_end date,
  p_received_on date, p_remarks text, p_site_info jsonb default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare u public.sam_profiles := public.sam_me(); v_today date := public.sam_today(); v_id bigint; v_ref text;
        v_first text; v_handler uuid; v_el int; v_site text := upper(trim(p_site_id));
begin
  if u.id is null or u.dept not in ('SAQ','ADMIN') then raise exception 'SAM: Only SAQ officers can submit management sheets.'; end if;
  if p_flow not in ('LEGAL','LL') then raise exception 'SAM: Select the request type.'; end if;
  if v_site = '' or trim(coalesce(p_site_name,'')) = '' then raise exception 'SAM: Site ID and Site Name are required.'; end if;
  if (p_agr_start is null) <> (p_agr_end is null) then raise exception 'SAM: Enter both new agreement dates, or leave both empty.'; end if;
  if p_agr_end <= p_agr_start then raise exception 'SAM: Agreement end date must be after the start date.'; end if;
  if p_received_on > v_today then raise exception 'SAM: Received date cannot be in the future.'; end if;
  if exists (select 1 from public.sam_tickets where site_id = v_site and status = 'OPEN') then
    raise exception 'SAM: Site % already has an open ticket.', v_site; end if;
  v_ref := public.sam_next_ref();
  v_first := case when p_flow = 'LEGAL' then 'LEGAL_DRAFT' else 'LL_DRAFT_TO_LEGAL' end;
  v_handler := case when p_flow = 'LEGAL' then null else u.id end;
  insert into public.sam_tickets(ref, flow, site_id, site_name, agr_start, agr_end, received_on, remarks, created_by, handler_id, stage, site_info)
  values (v_ref, p_flow, v_site, trim(p_site_name), p_agr_start, p_agr_end, p_received_on, left(coalesce(p_remarks,''), 1000), u.id, v_handler, v_first, p_site_info)
  returning id into v_id;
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

drop function if exists public.sam_create_case(text, text, text, date, text);
create or replace function public.sam_create_case(p_type text, p_site_id text, p_site_name text, p_opened_on date, p_remarks text,
  p_site_info jsonb default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare u public.sam_profiles := public.sam_me(); v_today date := public.sam_today(); v_id bigint;
        v_site text := upper(trim(p_site_id)); v_first text; v_on date := coalesce(p_opened_on, public.sam_today());
begin
  if u.id is null or u.dept not in ('SAQ','ADMIN') then raise exception 'SAM: Only SAQ officers can open renewal or ownership-change cases.'; end if;
  if p_type not in ('RENEWAL','OWNERSHIP') then raise exception 'SAM: Select Agreement Renewal or Ownership Change.'; end if;
  if v_site = '' or trim(coalesce(p_site_name,'')) = '' then raise exception 'SAM: Site ID and Site Name are required.'; end if;
  if v_on > v_today then raise exception 'SAM: The date cannot be in the future.'; end if;
  if exists (select 1 from public.sam_tickets where site_id = v_site and status = 'OPEN') then
    raise exception 'SAM: Site % already has an open ticket.', v_site; end if;
  v_first := case when p_type = 'RENEWAL' then 'RN_CONTACT_LL' else 'OC_PROCEED' end;
  insert into public.sam_tickets(ref, pre_type, flow, site_id, site_name, received_on, remarks, created_by, handler_id, stage, site_info)
  values (public.sam_next_ref(), p_type, null, v_site, trim(p_site_name), v_on, left(coalesce(p_remarks,''), 1000), u.id, u.id, v_first, p_site_info)
  returning id into v_id;
  perform public.sam_open_run(v_id, v_first, v_on, u.id);
  insert into public.sam_events(ticket_id, user_id, kind, stage, label, note, action_date)
  values (v_id, u.id, 'created', v_first,
          case when p_type = 'RENEWAL' then 'Agreement renewal case opened' else 'Ownership change case opened - LL termination notice received' end,
          left(coalesce(p_remarks,''), 1000), v_on);
  return v_id;
end $$;

-- ---------------------------------------------------------------- ticket actions: completion needs new dates and updates the master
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
  if a.next_stage = 'COMPLETED' and (t.agr_start is null or t.agr_end is null) then
    raise exception 'SAM: Enter the new agreement start and end dates before completing.'; end if;
  select * into r from public.sam_stage_runs where ticket_id = t.id and ended_on is null order by id desc limit 1;
  if r.id is not null and v_date < r.started_on then
    raise exception 'SAM: Date cannot be before this stage started (%).', r.started_on; end if;

  v_next := a.next_stage; v_label := a.label; v_from := t.stage;
  if p_action = 'submit_draft' and t.handler_id is not null then
    v_next := 'LL_CONFIRM';
    v_label := case when t.revisions > 0 then 'Revised draft submitted - back to handling officer' else 'Draft submitted - to handling officer' end;
  end if;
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
  if v_next = 'COMPLETED' then perform public.sam_master_apply(t.id);
  else perform public.sam_open_run(t.id, v_next, v_date, t.handler_id); end if;
  insert into public.sam_events(ticket_id, user_id, kind, stage, label, note, action_date)
  values (t.id, u.id, 'action', v_from, v_label || case when v_next = 'COMPLETED' then ' (master data updated)' else '' end,
          left(coalesce(p_note,''), 2000), v_date);
  return t.id;
end $$;

-- ---------------------------------------------------------------- revert: completion also restores the master row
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
  if r.outcome = 'datasheet_done' then v_label := 'Datasheet created'; end if;

  -- completion wrote the master: put the row back as it was (or remove the row it added)
  if t.status = 'COMPLETED' and t.master_id is not null then
    if t.master_prev is null then
      delete from public.sam_master where id = t.master_id;
    else
      update public.sam_master s set agreement_id = p.agreement_id, site_name = p.site_name, agr_start = p.agr_start, agr_end = p.agr_end,
        start_quarter = p.start_quarter, end_quarter = p.end_quarter, source = p.source, last_ref = p.last_ref,
        updated_by = p.updated_by, updated_at = p.updated_at
      from jsonb_populate_record(null::public.sam_master, t.master_prev) p where s.id = t.master_id;
    end if;
  end if;

  delete from public.sam_stage_runs where ticket_id = t.id and ended_on is null;
  if r.outcome = 'datasheet_done' then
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
    datasheet_on = case when r.outcome = 'datasheet_done' then null else datasheet_on end
  where id = t.id;
  insert into public.sam_events(ticket_id, user_id, kind, stage, label, note, action_date)
  values (t.id, u.id, 'revert', r.stage, 'Reverted: ' || coalesce(v_label, r.outcome), left(p_note, 2000), public.sam_today());
  return t.id;
end $$;

-- ---------------------------------------------------------------- grants
grant execute on function
  public.sam_master_import(jsonb, boolean),
  public.sam_set_new_dates(bigint, date, date),
  public.sam_create_ticket(text, text, text, date, date, date, text, jsonb),
  public.sam_create_case(text, text, text, date, text, jsonb),
  public.sam_ticket_action(bigint, text, date, text),
  public.sam_revert_last(bigint, text),
  public.sam_quarter(date)
to authenticated;

select 'upgrade 003 applied' as result;
