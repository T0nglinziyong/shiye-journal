-- Run only in the disposable PostgreSQL fixture after migration 018.
delete from public.shiye_compute_jobs;
insert into public.shiye_compute_jobs
  (id,user_id,request_id,kind,model,parameters,input_path,created_at)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','10000000001','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
   'material-recognition','sam2-small','{}','10000000001/compute/a',now()-interval '4 seconds'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','10000000001','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
   'material-recognition','sam2-small','{}','10000000001/compute/b',now()-interval '3 seconds'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','10000000002','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
   'material-recognition','sam2-small','{}','10000000002/compute/c',now()-interval '2 seconds');
do $$ declare first jsonb; second jsonb; third jsonb;
begin
  first:=public.shiye_claim_compute_job_v1('shiye-compute-01',null);
  second:=public.shiye_claim_compute_job_v1('shiye-compute-01',null);
  third:=public.shiye_claim_compute_job_v1('shiye-compute-01',null);
  if first->>'id'<>'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1' or
     second->>'id'<>'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1' or
     third->>'id'<>'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2' then
    raise exception 'claims did not alternate accounts: %, %, %',first,second,third;
  end if;
  if (first->>'queued_ms')::numeric<3000 then
    raise exception 'claim did not report queue wait: %',first;
  end if;
end $$;
delete from public.shiye_compute_jobs;
insert into public.shiye_compute_jobs
  (id,user_id,request_id,kind,model,parameters,input_path,created_at)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3','10000000001','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
   'material-feature-index','sift-v2','{}','10000000001/compute/old',now()-interval '20 seconds'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4','10000000001','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
   'material-segmentation','sam2-small','{}','10000000001/compute/new',now());
do $$ declare picked jsonb;
begin
  picked:=public.shiye_claim_compute_job_v1('shiye-compute-01',null);
  if picked->>'id'<>'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3' then
    raise exception 'old background work was starved: %',picked;
  end if;
end $$;
