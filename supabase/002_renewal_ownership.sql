-- =====================================================================
-- Site Agreement Management - upgrade 002
-- Pre-agreement cases: Agreement Renewal and Ownership Change, the datasheet step,
-- safe ticket numbering, and revert support for the new steps.
-- Run AFTER schema.sql (SQL Editor -> New query -> Run). Safe to run again.
-- =====================================================================

-- ---------------------------------------------------------------- tickets: pre-agreement fields
alter table public.sam_tickets alter column flow drop not null;        -- chosen at the datasheet step
alter table public.sam_tickets alter column agr_start drop not null;   -- known at the datasheet step
alter table public.sam_tickets alter column agr_end drop not null;
alter table public.sam_tickets add column if not exists pre_type text check (pre_type in ('RENEWAL','OWNERSHIP'));
alter table public.sam_tickets add column if not exists monthly_rent numeric(14,2);
alter table public.sam_tickets add column if not exists datasheet_on date;

-- ---------------------------------------------------------------- stages + actions
insert into public.sam_stages(stage, role, tat) values
  ('RN_CONTACT_LL','HANDLER',5), ('RN_NEGOTIATE','HANDLER',10), ('RN_FINALIZE','HANDLER',3), ('RN_COLLECT_DOC','RUNNER',3),
  ('OC_PROCEED','HANDLER',3), ('OC_COLLECT_DOC','RUNNER',3), ('OC_NEGOTIATE','HANDLER',10), ('PRE_DATASHEET','HANDLER',2)
on conflict (stage) do update set role = excluded.role, tat = excluded.tat;

insert into public.sam_actions(stage, action, label, next_stage, needs_note) values
  ('RN_CONTACT_LL','rn_accept','LL accepted the offer','RN_COLLECT_DOC',false),
  ('RN_CONTACT_LL','rn_reject','LL rejected - go to negotiation','RN_NEGOTIATE',true),
  ('RN_NEGOTIATE','rn_negotiated','Negotiation concluded','RN_FINALIZE',false),
  ('RN_FINALIZE','rn_finalized','Agreement & rental details finalized','RN_COLLECT_DOC',false),
  ('RN_COLLECT_DOC','docs_collected','Documents collected','PRE_DATASHEET',false),
  ('OC_PROCEED','oc_proceed','Proceeding with existing terms','OC_COLLECT_DOC',false),
  ('OC_COLLECT_DOC','oc_docs_collected','Documents collected','PRE_DATASHEET',false),
  ('OC_COLLECT_DOC','oc_rent_revision','New LL demands rent revision','OC_NEGOTIATE',true),
  ('OC_NEGOTIATE','oc_negotiated','Negotiation with new LL concluded','PRE_DATASHEET',false)
on conflict (stage, action) do update set label = excluded.label, next_stage = excluded.next_stage, needs_note = excluded.needs_note;
-- note: the datasheet step is completed by sam_complete_datasheet (it needs dates and rent), not by sam_ticket_action

-- ---------------------------------------------------------------- ticket numbers: highest + 1 (safe after deletions)
create or replace function public.sam_next_ref() returns text
language plpgsql security definer set search_path = public as $$
declare v_year text := extract(year from public.sam_today())::text; v_max int;
begin
  perform pg_advisory_xact_lock(hashtext('sam_ref'));
  select coalesce(max(nullif(substring(ref from '^SAM-' || v_year || '-(\d+)$'), '')::int), 0) into v_max
    from public.sam_tickets where ref like 'SAM-' || v_year || '-%';
  return 'SAM-' || v_year || '-' || lpad((v_max + 1)::text, 4, '0');
end $$;
revoke execute on function public.sam_next_ref() from public, anon, authenticated;

create or replace function public.sam_create_ticket(p_flow text, p_site_id text, p_site_name text, p_agr_start date, p_agr_end date,
  p_received_on date, p_remarks text) returns bigint
language plpgsql security definer set search_path = public as $$
declare u public.sam_profiles := public.sam_me(); v_today date := public.sam_today(); v_id bigint; v_ref text;
        v_first text; v_handler uuid; v_el int; v_site text := upper(trim(p_site_id));
begin
  if u.id is null or u.dept not in ('SAQ','ADMIN') then raise exception 'SAM: Only SAQ officers can submit management sheets.'; end if;
  if p_flow not in ('LEGAL','LL') then raise exception 'SAM: Select the request type.'; end if;
  if v_site = '' or trim(coalesce(p_site_name,'')) = '' then raise exception 'SAM: Site ID and Site Name are required.'; end if;
  if p_agr_start is null or p_agr_end is null then raise exception 'SAM: Agreement start and end dates are required.'; end if;
  if p_agr_end <= p_agr_start then raise exception 'SAM: Agreement end date must be after the start date.'; end if;
  if p_received_on > v_today then raise exception 'SAM: Received date cannot be in the future.'; end if;
  if exists (select 1 from public.sam_tickets where site_id = v_site and status = 'OPEN') then
    raise exception 'SAM: Site % already has an open ticket.', v_site; end if;
  v_ref := public.sam_next_ref();
  v_first := case when p_flow = 'LEGAL' then 'LEGAL_DRAFT' else 'LL_DRAFT_TO_LEGAL' end;
  v_handler := case when p_flow = 'LEGAL' then null else u.id end;
  insert into public.sam_tickets(ref, flow, site_id, site_name, agr_start, agr_end, received_on, remarks, created_by, handler_id, stage)
  values (v_ref, p_flow, v_site, trim(p_site_name), p_agr_start, p_agr_end, p_received_on, left(coalesce(p_remarks,''), 1000), u.id, v_handler, v_first)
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

-- ---------------------------------------------------------------- open a renewal / ownership-change case
-- The SAQ officer who opens it handles it until the end of the whole process.
create or replace function public.sam_create_case(p_type text, p_site_id text, p_site_name text, p_opened_on date, p_remarks text)
returns bigint language plpgsql security definer set search_path = public as $$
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
  insert into public.sam_tickets(ref, pre_type, flow, site_id, site_name, received_on, remarks, created_by, handler_id, stage)
  values (public.sam_next_ref(), p_type, null, v_site, trim(p_site_name), v_on, left(coalesce(p_remarks,''), 1000), u.id, u.id, v_first)
  returning id into v_id;
  perform public.sam_open_run(v_id, v_first, v_on, u.id);
  insert into public.sam_events(ticket_id, user_id, kind, stage, label, note, action_date)
  values (v_id, u.id, 'created', v_first,
          case when p_type = 'RENEWAL' then 'Agreement renewal case opened' else 'Ownership change case opened - LL termination notice received' end,
          left(coalesce(p_remarks,''), 1000), v_on);
  return v_id;
end $$;

-- ---------------------------------------------------------------- datasheet -> opens the agreement process
create or replace function public.sam_complete_datasheet(p_id bigint, p_date date, p_flow text, p_agr_start date, p_agr_end date,
  p_rent numeric, p_note text) returns bigint
language plpgsql security definer set search_path = public as $$
declare u public.sam_profiles := public.sam_me(); t public.sam_tickets; r public.sam_stage_runs;
        v_today date := public.sam_today(); v_date date := coalesce(p_date, public.sam_today()); v_next text;
begin
  if u.id is null then raise exception 'SAM: Please sign in.'; end if;
  select * into t from public.sam_tickets where id = p_id for update;
  if t.id is null then raise exception 'SAM: Ticket not found.'; end if;
  if t.stage <> 'PRE_DATASHEET' or t.status <> 'OPEN' then raise exception 'SAM: This ticket is not at the datasheet step.'; end if;
  if not public.sam_can_act(u, t) then raise exception 'SAM: Only the SAQ officer handling this case can create the datasheet.'; end if;
  if p_flow not in ('LEGAL','LL') then raise exception 'SAM: Choose how the draft is prepared (Legal or LL).'; end if;
  if p_agr_start is null or p_agr_end is null or p_agr_end <= p_agr_start then
    raise exception 'SAM: Enter valid agreement start and end dates.'; end if;
  if p_rent is not null and p_rent < 0 then raise exception 'SAM: Monthly rent must be a positive number.'; end if;
  if v_date > v_today then raise exception 'SAM: Date cannot be in the future.'; end if;
  select * into r from public.sam_stage_runs where ticket_id = t.id and ended_on is null order by id desc limit 1;
  if r.id is not null and v_date < r.started_on then
    raise exception 'SAM: Date cannot be before this stage started (%).', r.started_on; end if;

  if r.id is not null then
    update public.sam_stage_runs set ended_on = v_date, elapsed = public.sam_wd_between(r.started_on, v_date),
      on_time = v_date <= r.due_on, actor_id = u.id, outcome = 'datasheet_done' where id = r.id;
  end if;
  -- the datasheet is the management sheet: it reaches Legal the same day
  insert into public.sam_stage_runs(ticket_id, stage, started_on, due_on, tat, ended_on, elapsed, on_time, actor_id, owner_id, outcome)
  values (t.id, 'MGMT_SHEET', v_date, public.sam_add_wd(v_date, 1), 1, v_date, 0, true, u.id, u.id, 'submitted');
  v_next := case when p_flow = 'LEGAL' then 'LEGAL_DRAFT' else 'LL_DRAFT_TO_LEGAL' end;
  update public.sam_tickets set flow = p_flow, agr_start = p_agr_start, agr_end = p_agr_end, monthly_rent = p_rent,
    datasheet_on = v_date, stage = v_next where id = t.id;
  perform public.sam_open_run(t.id, v_next, v_date, t.handler_id);
  insert into public.sam_events(ticket_id, user_id, kind, stage, label, note, action_date)
  values (t.id, u.id, 'action', 'PRE_DATASHEET',
          'Datasheet created - ' || case when p_flow = 'LEGAL' then 'Draft done by Legal' else 'Draft done by LL (Landlord)' end || ' (management sheet to Legal)',
          left(coalesce(p_note,''), 2000), v_date);
  return t.id;
end $$;

-- ---------------------------------------------------------------- ticket actions (draft wording for officer-owned cases)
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
    -- a ticket that already has an officer (re-draft, or a renewal/ownership case) goes straight back to that officer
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
  if v_next <> 'COMPLETED' then perform public.sam_open_run(t.id, v_next, v_date, t.handler_id); end if;
  insert into public.sam_events(ticket_id, user_id, kind, stage, label, note, action_date)
  values (t.id, u.id, 'action', v_from, v_label, left(coalesce(p_note,''), 2000), v_date);
  return t.id;
end $$;

-- ---------------------------------------------------------------- revert (now also undoes the datasheet step)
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

  delete from public.sam_stage_runs where ticket_id = t.id and ended_on is null;
  if r.outcome = 'datasheet_done' then
    delete from public.sam_stage_runs where ticket_id = t.id and stage = 'MGMT_SHEET';
  end if;
  update public.sam_stage_runs set ended_on = null, elapsed = null, on_time = null, actor_id = null, outcome = null where id = r.id;
  update public.sam_tickets set stage = r.stage, status = 'OPEN', completed_on = null,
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
  public.sam_create_case(text, text, text, date, text),
  public.sam_complete_datasheet(bigint, date, text, date, date, numeric, text),
  public.sam_create_ticket(text, text, text, date, date, date, text),
  public.sam_ticket_action(bigint, text, date, text),
  public.sam_revert_last(bigint, text)
to authenticated;

select 'upgrade 002 applied' as result;
