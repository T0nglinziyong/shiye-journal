-- Apply after a verified backup and after 008 and 009.
-- Apply after 013 and 014 as well: their matching/indexing jobs must remain valid.
begin;
create index if not exists shiye_compute_jobs_user_created_at
  on public.shiye_compute_jobs(user_id,created_at);
-- Job cleanup deletes completed rows; keep a separate, owner-only usage ledger
-- so cleaning temporary masks cannot reset the rolling quota.
create table if not exists public.shiye_compute_daily_usage (
  user_id text not null references public.shiye_accounts(user_id) on delete cascade,
  request_id uuid not null,
  created_at timestamptz not null default now(),
  primary key(user_id,request_id)
);
create index if not exists shiye_compute_daily_usage_recent
  on public.shiye_compute_daily_usage(user_id,created_at);
alter table public.shiye_compute_daily_usage enable row level security;
revoke all on public.shiye_compute_daily_usage from public,anon,authenticated;
insert into public.shiye_compute_daily_usage(user_id,request_id,created_at)
  select user_id,request_id,created_at from public.shiye_compute_jobs
  where kind in ('material-recognition','material-segmentation')
    and created_at>=now()-interval '24 hours'
  on conflict (user_id,request_id) do nothing;
create or replace function public.shiye_enqueue_compute_job_v1(
  p_id uuid,p_request_id uuid,p_kind text,p_model text,p_parameters jsonb,p_input_path text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who text := auth.uid(); row public.shiye_compute_jobs%rowtype; ids jsonb;
begin
  if who is null or not exists(select 1 from public.shiye_accounts where user_id=who) then
    raise exception '请先登录拾页账号' using errcode='28000';
  end if;
  if p_id is null or p_request_id is null or
     not ((p_kind in ('material-recognition','material-segmentation') and
           p_model in ('sam2-tiny','sam2-small','sam2-large')) or
          (p_kind='journal-material-match' and p_model='sift-v2') or
          (p_kind='material-feature-index' and p_model='sift-v2')) or
     jsonb_typeof(p_parameters) is distinct from 'object' or
     pg_catalog.length(p_parameters::text)>2048 then
    raise exception '识别任务参数无效' using errcode='22023';
  end if;
  if p_kind='material-feature-index' then
    ids := p_parameters->'assetIds';
    if p_input_path is distinct from who||'/compute/'||p_id::text||'/index' or
       jsonb_typeof(ids) is distinct from 'array' then
      raise exception '索引素材编号无效' using errcode='22023';
    end if;
    if jsonb_array_length(ids)<1 or jsonb_array_length(ids)>20 or
       exists(select 1 from jsonb_array_elements_text(ids) as v(value)
         where length(value)>100 or value !~ '^[A-Za-z0-9_-]+$') then
      raise exception '索引素材编号无效' using errcode='22023';
    end if;
  elsif p_input_path is distinct from who||'/compute/'||p_id::text||'/input.png' or
      not exists(select 1 from storage.objects where bucket_id='shiye-private' and name=p_input_path) then
    raise exception '识别输入尚未上传' using errcode='22023';
  end if;
  -- Serialize one user's submissions so parallel browser tabs cannot bypass limits.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(who, 731));
  select * into row from public.shiye_compute_jobs where user_id=who and request_id=p_request_id;
  if not found then
    if p_kind in ('material-recognition','material-segmentation') then
      if exists(select 1 from public.shiye_compute_daily_usage
          where user_id=who and request_id=p_request_id) then
        raise exception '该任务编号已完成，请创建新任务' using errcode='22023';
      end if;
      delete from public.shiye_compute_daily_usage
        where user_id=who and created_at<pg_catalog.now()-interval '24 hours';
      if (select pg_catalog.count(*) from public.shiye_compute_daily_usage
          where user_id=who and created_at>=pg_catalog.now()-interval '24 hours')>=200 then
        raise exception '过去 24 小时分割或识别任务已达 200 次，请稍后再试' using errcode='P0001';
      end if;
    end if;
    insert into public.shiye_compute_jobs(id,user_id,request_id,kind,model,parameters,input_path)
      values(p_id,who,p_request_id,p_kind,p_model,p_parameters,p_input_path)
      on conflict (user_id,request_id) do nothing;
    if p_kind in ('material-recognition','material-segmentation') then
      insert into public.shiye_compute_daily_usage(user_id,request_id)
        values(who,p_request_id) on conflict (user_id,request_id) do nothing;
    end if;
    select * into row from public.shiye_compute_jobs where user_id=who and request_id=p_request_id;
  end if;
  if row.id<>p_id or row.kind<>p_kind or row.model<>p_model or row.parameters<>p_parameters or row.input_path<>p_input_path then
    raise exception '任务幂等编号已用于不同输入' using errcode='22023';
  end if;
  return pg_catalog.jsonb_build_object('id',row.id,'status',row.status);
end $$;
revoke all on function public.shiye_enqueue_compute_job_v1(uuid,uuid,text,text,jsonb,text) from public,anon;
grant execute on function public.shiye_enqueue_compute_job_v1(uuid,uuid,text,text,jsonb,text) to authenticated;
commit;
