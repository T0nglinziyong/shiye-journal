-- Run after 017/018, with a verified backup. Existing owner-only SELECT RLS
-- applies to result_inline; only a service role holding the lease can write it.
begin;
alter table public.shiye_compute_jobs add column if not exists result_inline text
  check (result_inline is null or (status='completed' and result_path is null
    and octet_length(result_inline) between 1 and 65536));

create or replace function public.shiye_finish_inline_v1(
  p_id uuid,p_worker_id text,p_attempt integer,p_result text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.shiye_compute_jobs%rowtype; manifest jsonb;
begin
  if p_result is null or octet_length(p_result) not between 1 and 65536 then
    raise exception '识别结果大小无效' using errcode='22023';
  end if;
  select * into j from public.shiye_compute_jobs where id=p_id for update;
  if not found or j.worker_id is distinct from p_worker_id or p_worker_id is null or
     j.attempts is distinct from p_attempt or j.parameters->'inlineResult' is distinct from 'true'::jsonb then
    raise exception '任务未授权' using errcode='22023';
  end if;
  if j.status='completed' and j.result_inline=p_result then
    return jsonb_build_object('id',j.id,'status',j.status,'user_id',j.user_id);
  end if;
  if j.status<>'running' or j.lease_until is null or j.lease_until<=clock_timestamp() then
    raise exception '任务租约无效' using errcode='22023';
  end if;
  manifest:=p_result::jsonb;
  if j.kind='journal-material-match' then
    if manifest->'version' is distinct from '1'::jsonb or jsonb_typeof(manifest->'matches') is distinct from 'array'
      or jsonb_array_length(manifest->'matches')>1000 then
      raise exception '匹配结果格式无效' using errcode='22023';
    end if;
  elsif j.kind='material-recognition' then
    if manifest->'version' is distinct from '2'::jsonb or jsonb_typeof(manifest->'objects') is distinct from 'array'
      or jsonb_array_length(manifest->'objects') not between 1 and 250 then
      raise exception '分割结果格式无效' using errcode='22023';
    end if;
  else
    raise exception '任务类型无效' using errcode='22023';
  end if;
  update public.shiye_compute_jobs set status='completed',result_path=null,result_inline=p_result,
    error_code=null,lease_until=null,updated_at=now() where id=p_id;
  return jsonb_build_object('id',j.id,'status','completed','user_id',j.user_id);
end $$;
revoke all on function public.shiye_finish_inline_v1(uuid,text,integer,text) from public,anon,authenticated;
grant execute on function public.shiye_finish_inline_v1(uuid,text,integer,text) to service_role;
commit;
