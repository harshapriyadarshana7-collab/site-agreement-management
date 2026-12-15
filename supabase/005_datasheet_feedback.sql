-- 005: datasheet feedback
-- Rows whose "Data sheet applied date" is text (e.g. "In Pro", "NA") no longer stop the import.
-- Importing a file replaces only what it contains: a Revenue & opex-only workbook keeps the
-- Agreement Renewal Data Base, and a New DB-only workbook keeps the revenue figures.
create or replace function public.sam_renewal_import(p_rows jsonb, p_finance jsonb, p_as_of text, p_replace boolean) returns int
language plpgsql security definer set search_path = public as $$
declare v_count int := 0; v_n int;
begin
  perform public.sam_require_admin();
  if p_replace and jsonb_array_length(coalesce(p_rows, '[]'::jsonb)) > 0 then delete from public.sam_renewal_db where true; end if;
  if p_replace and jsonb_array_length(coalesce(p_finance, '[]'::jsonb)) > 0 then delete from public.sam_site_finance where true; end if;
  insert into public.sam_renewal_db(site_id, applied_on, data)
  select upper(trim(x->>'site_id')),
         case when x->>'applied_date' ~ '^\d{4}-\d{2}-\d{2}$' then (x->>'applied_date')::date end,   -- "In Pro" / "NA" are not dates
         x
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
