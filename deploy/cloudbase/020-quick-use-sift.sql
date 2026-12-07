-- Quick Use sends only visual-word integers to the database. The database
-- returns current-account indexed descriptors; the photo and geometry stay
-- in the browser. No caller-controlled user_id or image storage path.
create or replace function public.shiye_quick_material_candidates_v1(
  p_words integer[],p_limit integer default 120)
returns table(asset_id text,feature jsonb,overlap integer,score numeric)
language plpgsql security definer set search_path='' as $$
declare who text := auth.uid();
begin
  if who is null or not exists(select 1 from public.shiye_accounts where user_id=who) then
    raise exception '请先登录拾页账号' using errcode='28000';
  end if;
  if p_words is null or cardinality(p_words)>6000 or p_limit is null or p_limit<1 or p_limit>120 or
     exists(select 1 from unnest(p_words) as word where word is null or word<0 or word>=65536) then
    raise exception '候选检索参数无效' using errcode='22023';
  end if;
  return query
    with query_words as (select distinct unnest(p_words) as word),
    hits as (
      select t.asset_id,count(*)::integer as overlap
      from query_words q join public.shiye_material_feature_tokens t
        on t.user_id=who and t.word=q.word
      group by t.asset_id
    )
    select f.asset_id,f.feature,h.overlap,
      round((h.overlap::numeric/sqrt(greatest(cardinality(f.words),1)::numeric)),3) as score
    from hits h join public.shiye_material_features f
      on f.user_id=who and f.asset_id=h.asset_id
    join public.shiye_records r on r.user_id=f.user_id and r.store='assets' and r.id=f.asset_id
    where coalesce(r.record->>'imageHash','blob:'||(r.record->>'blobId'))=f.image_hash
      and r.record->>'blobId'=f.blob_id
      and coalesce((r.record->>'hidden')::boolean,false)=false
      and coalesce((r.record->>'isProjectInternal')::boolean,false)=false
      and coalesce((r.record->>'isCreativePreset')::boolean,false)=false
    order by 4 desc,3 desc,f.asset_id
    limit p_limit;
end $$;
revoke all on function public.shiye_quick_material_candidates_v1(integer[],integer) from public,anon;
grant execute on function public.shiye_quick_material_candidates_v1(integer[],integer) to authenticated;
