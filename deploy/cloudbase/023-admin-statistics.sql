-- Read-only cross-account totals. Apply as the database owner after backup.
begin;
set local lock_timeout='5s';
set local statement_timeout='120s';

-- An existing Shiye login named administrator may use the statistics page.
-- The CloudBase console's built-in administrator is deliberately not enrolled here.
update public.shiye_accounts a set is_admin=true
where a.username='administrator' and exists (
  select 1 from auth.users u where u.id::text=a.user_id and u.username='administrator'
);

create or replace function public.shiye_admin_statistics_v1() returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  if not exists (select 1 from public.shiye_accounts
    where user_id=auth.uid() and is_admin=true) then
    raise exception 'Administrator access required' using errcode='42501';
  end if;

  with asset_totals as (
    select user_id,
      count(*) filter (where coalesce(record->>'hidden','false')<>'true'
        and coalesce(record->>'isProjectInternal','false')<>'true'
        and coalesce(record->>'isCreativePreset','false')<>'true') as material_count,
      count(*) as stored_asset_count,
      max(record->>'createdAt') as last_material_at
    from public.shiye_records where store='assets' group by user_id
  ), record_totals as (
    select r.user_id,
      coalesce(sum(case when line.value->>'quantity' ~ '^[0-9]{1,12}$'
        then (line.value->>'quantity')::bigint else 0 end) filter
        (where r.record->>'direction'='intake'),0) as intake_quantity,
      coalesce(sum(case when line.value->>'quantity' ~ '^[0-9]{1,12}$'
        then (line.value->>'quantity')::bigint else 0 end) filter
        (where r.record->>'direction'='outflow'),0) as outflow_quantity
    from public.shiye_records r
    cross join lateral jsonb_array_elements(case when jsonb_typeof(r.record->'lines')='array'
      then r.record->'lines' else '[]'::jsonb end) line(value)
    where r.store='meta' and r.record->>'kind'='inventoryRecord'
    group by r.user_id
  ), other_totals as (
    select user_id,
      count(*) filter (where store='series') as series_count,
      count(*) filter (where store='projects') as project_count
    from public.shiye_records where store in ('series','projects') group by user_id
  ), rows as (
    select a.username,a.created_at,
      coalesce(t.material_count,0) as material_count,
      coalesce(t.stored_asset_count,0) as stored_asset_count,
      coalesce(r.intake_quantity,0) as intake_quantity,
      coalesce(r.outflow_quantity,0) as outflow_quantity,
      coalesce(o.series_count,0) as series_count,
      coalesce(o.project_count,0) as project_count,
      t.last_material_at
    from public.shiye_accounts a
    left join asset_totals t on t.user_id=a.user_id
    left join record_totals r on r.user_id=a.user_id
    left join other_totals o on o.user_id=a.user_id
  )
  select jsonb_build_object(
    'accountCount',count(*),
    'materialCount',coalesce(sum(material_count),0),
    'intakeQuantity',coalesce(sum(intake_quantity),0),
    'outflowQuantity',coalesce(sum(outflow_quantity),0),
    'accounts',coalesce(jsonb_agg(jsonb_build_object(
      'username',username,'createdAt',created_at,'materialCount',material_count,
      'storedAssetCount',stored_asset_count,'intakeQuantity',intake_quantity,
      'outflowQuantity',outflow_quantity,'seriesCount',series_count,
      'projectCount',project_count,'lastMaterialAt',last_material_at)
      order by created_at desc,username),'[]'::jsonb)
  ) into result from rows;
  return result;
end$$;

revoke all on function public.shiye_admin_statistics_v1() from public,anon,authenticated;
grant execute on function public.shiye_admin_statistics_v1() to authenticated;
commit;
