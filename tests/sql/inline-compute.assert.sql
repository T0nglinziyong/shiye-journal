-- Run with the disposable material-features database only.
begin;
insert into public.shiye_accounts(user_id) values('10000000003'),('10000000004');
insert into public.shiye_compute_jobs(id,user_id,request_id,kind,model,parameters,input_path,status,attempts,worker_id,lease_until)
select ('12345678-1234-4234-8234-1234567890'||i)::uuid,'10000000003',gen_random_uuid(),
  case when i=11 then 'journal-material-match' else 'material-recognition' end,
  case when i=11 then 'sift-v2' else 'sam2-small' end,
  case when i=12 then '{}'::jsonb else '{"inlineResult":true}'::jsonb end,
  'test','running',1,'shiye-compute-01',now()+interval '15 minutes'
from generate_series(10,13) i;
do $$
declare j uuid:='12345678-1234-4234-8234-123456789010'; w text:='shiye-compute-01';
  body text:='{"version":2,"objects":[{"maskBits":"Dw=="}]}'; result jsonb;
begin
  if has_function_privilege('authenticated','public.shiye_finish_inline_v1(uuid,text,integer,text)','execute')
    or has_function_privilege('anon','public.shiye_finish_inline_v1(uuid,text,integer,text)','execute')
    or not has_function_privilege('service_role','public.shiye_finish_inline_v1(uuid,text,integer,text)','execute')
    then raise exception 'inline role grants'; end if;
  begin perform public.shiye_finish_inline_v1(j,'foreign',1,body);raise exception 'worker';exception when invalid_parameter_value then null;end;
  begin perform public.shiye_finish_inline_v1(j,w,2,body);raise exception 'attempt';exception when invalid_parameter_value then null;end;
  begin perform public.shiye_finish_inline_v1(j,w,1,body||repeat(' ',65536));raise exception 'size';exception when invalid_parameter_value then null;end;
  begin perform public.shiye_finish_inline_v1(j,w,1,'{"version":1,"objects":[]}');raise exception 'legacy';exception when invalid_parameter_value then null;end;
  begin perform public.shiye_finish_inline_v1('12345678-1234-4234-8234-123456789012',w,1,body);
    raise exception 'opt in';exception when invalid_parameter_value then null;end;
  update public.shiye_compute_jobs set lease_until=now()-interval '1 second' where id='12345678-1234-4234-8234-123456789013';
  begin perform public.shiye_finish_inline_v1('12345678-1234-4234-8234-123456789013',w,1,body);
    raise exception 'expiry';exception when invalid_parameter_value then null;end;
  result:=public.shiye_finish_inline_v1(j,w,1,body);
  if result->>'status'<>'completed' or result->>'user_id'<>'10000000003'
    or result<>public.shiye_finish_inline_v1(j,w,1,body) then raise exception 'idempotent finish'; end if;
  begin perform public.shiye_finish_inline_v1(j,w,1,body||' ');raise exception 'overwrite';exception when invalid_parameter_value then null;end;
  perform public.shiye_finish_inline_v1('12345678-1234-4234-8234-123456789011',w,1,'{"version":1,"matches":[]}');
end $$;
grant usage on schema auth to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000003',true);
do $$ begin
  if (select count(*) from public.shiye_compute_jobs where result_inline is not null and result_path is null)<>2 then
    raise exception 'owner unable to read';end if;
end $$;
select set_config('request.jwt.claim.sub','10000000004',true);
do $$ begin
  if exists(select 1 from public.shiye_compute_jobs where result_inline is not null) then raise exception 'owner isolation'; end if;
end $$;
rollback;
