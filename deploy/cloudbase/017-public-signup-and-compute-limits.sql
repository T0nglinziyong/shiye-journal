-- Apply after a verified backup and after 008 and 009.
begin;
create or replace function public.shiye_enqueue_compute_job_v1(
  p_id uuid,p_request_id uuid,p_kind text,p_model text,p_parameters jsonb,p_input_path text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who text := auth.uid(); row public.shiye_compute_jobs%rowtype;
begin
  if who is null or not exists(select 1 from public.shiye_accounts where user_id=who) then
    raise exception '请先登录拾页账号' using errcode='28000';
  end if;
  if p_kind not in ('material-recognition','material-segmentation') or
     p_model not in ('sam2-tiny','sam2-small','sam2-large') or
     jsonb_typeof(p_parameters)<>'object' or pg_catalog.length(p_parameters::text)>2048 or
     p_input_path<>who||'/compute/'||p_id::text||'/input.png' then
    raise exception '识别任务参数无效' using errcode='22023';
  end if;
  if not exists(select 1 from storage.objects where bucket_id='shiye-private' and name=p_input_path) then
    raise exception '识别输入尚未上传' using errcode='22023';
  end if;
  -- Serialize one user's submissions so parallel browser tabs cannot bypass limits.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(who, 731));
  select * into row from public.shiye_compute_jobs where user_id=who and request_id=p_request_id;
  if not found then
    if (select pg_catalog.count(*) from public.shiye_compute_jobs
        where user_id=who and status in ('queued','running'))>=3 then
      raise exception '已有 3 个等待或执行中的任务，请稍后再试' using errcode='P0001';
    end if;
    if (select pg_catalog.count(*) from public.shiye_compute_jobs
        where user_id=who and created_at>=pg_catalog.now()-interval '24 hours')>=100 then
      raise exception '今日分割任务已达上限，请稍后再试' using errcode='P0001';
    end if;
    insert into public.shiye_compute_jobs(id,user_id,request_id,kind,model,parameters,input_path)
      values(p_id,who,p_request_id,p_kind,p_model,p_parameters,p_input_path)
      on conflict (user_id,request_id) do nothing;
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
