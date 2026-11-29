-- Add finished-journal material matching to the existing durable compute queue.
-- Apply after a verified database backup. Existing jobs and RPC signatures remain intact.
alter table public.shiye_compute_jobs drop constraint if exists shiye_compute_jobs_kind_check;
alter table public.shiye_compute_jobs add constraint shiye_compute_jobs_kind_check
  check (kind in ('material-recognition','material-segmentation','journal-material-match'));
alter table public.shiye_compute_jobs drop constraint if exists shiye_compute_jobs_model_check;
alter table public.shiye_compute_jobs add constraint shiye_compute_jobs_model_check
  check (model in ('sam2-tiny','sam2-small','sam2-large','sift-v1'));

create or replace function public.shiye_enqueue_compute_job_v1(
  p_id uuid,p_request_id uuid,p_kind text,p_model text,p_parameters jsonb,p_input_path text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who text := auth.uid(); row public.shiye_compute_jobs%rowtype;
begin
  if who is null or not exists(select 1 from public.shiye_accounts where user_id=who) then
    raise exception '请先登录拾页账号' using errcode='28000';
  end if;
  if not ((p_kind in ('material-recognition','material-segmentation') and
           p_model in ('sam2-tiny','sam2-small','sam2-large')) or
          (p_kind='journal-material-match' and p_model='sift-v1')) or
     jsonb_typeof(p_parameters)<>'object' or pg_catalog.length(p_parameters::text)>2048 or
     p_input_path<>who||'/compute/'||p_id::text||'/input.png' then
    raise exception '识别任务参数无效' using errcode='22023';
  end if;
  if not exists(select 1 from storage.objects where bucket_id='shiye-private' and name=p_input_path) then
    raise exception '识别输入尚未上传' using errcode='22023';
  end if;
  insert into public.shiye_compute_jobs(id,user_id,request_id,kind,model,parameters,input_path)
    values(p_id,who,p_request_id,p_kind,p_model,p_parameters,p_input_path)
    on conflict (user_id,request_id) do nothing;
  select * into row from public.shiye_compute_jobs where user_id=who and request_id=p_request_id;
  if row.id<>p_id or row.kind<>p_kind or row.model<>p_model or row.parameters<>p_parameters or row.input_path<>p_input_path then
    raise exception '任务幂等编号已用于不同输入' using errcode='22023';
  end if;
  return pg_catalog.jsonb_build_object('id',row.id,'status',row.status);
end $$;
revoke all on function public.shiye_enqueue_compute_job_v1(uuid,uuid,text,text,jsonb,text) from public,anon;
grant execute on function public.shiye_enqueue_compute_job_v1(uuid,uuid,text,text,jsonb,text) to authenticated;
