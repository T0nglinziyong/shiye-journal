-- Execute after 014 and 017 against a disposable database.
select set_config('request.jwt.claim.sub','10000000001',false);
insert into storage.objects(bucket_id,name) values
  ('shiye-private','10000000001/compute/11111111-1111-4111-8111-111111111111/input.png'),
  ('shiye-private','10000000001/compute/22222222-2222-4222-8222-222222222222/input.png'),
  ('shiye-private','10000000001/compute/44444444-4444-4444-8444-444444444444/input.png'),
  ('shiye-private','10000000001/compute/55555555-5555-4555-8555-555555555555/input.png');
select public.shiye_enqueue_compute_job_v1(
  '11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111',
  'material-recognition','sam2-small','{}',
  '10000000001/compute/11111111-1111-4111-8111-111111111111/input.png');
select public.shiye_enqueue_compute_job_v1(
  '22222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222',
  'journal-material-match','sift-v2','{"materialsOnly":true}',
  '10000000001/compute/22222222-2222-4222-8222-222222222222/input.png');
select public.shiye_enqueue_compute_job_v1(
  '33333333-3333-4333-8333-333333333333','33333333-3333-4333-8333-333333333333',
  'material-feature-index','sift-v2','{"assetIds":["a1"]}',
  '10000000001/compute/33333333-3333-4333-8333-333333333333/index');
do $$ begin
  begin
    perform public.shiye_enqueue_compute_job_v1(
      '44444444-4444-4444-8444-444444444444','44444444-4444-4444-8444-444444444444',
      'material-segmentation','sam2-tiny','{}',
      '10000000001/compute/44444444-4444-4444-8444-444444444444/input.png');
    raise exception 'third active job was not enforced';
  exception when sqlstate 'P0001' then
    if sqlerrm not like '已有 3 个等待%' then raise; end if;
  end;
end $$;
-- Idempotent retries are still accepted when the account is at its limit.
select public.shiye_enqueue_compute_job_v1(
  '22222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222',
  'journal-material-match','sift-v2','{"materialsOnly":true}',
  '10000000001/compute/22222222-2222-4222-8222-222222222222/input.png');
update public.shiye_compute_jobs set status='completed'
  where id='11111111-1111-4111-8111-111111111111';
select public.shiye_enqueue_compute_job_v1(
  '44444444-4444-4444-8444-444444444444','44444444-4444-4444-8444-444444444444',
  'material-segmentation','sam2-tiny','{}',
  '10000000001/compute/44444444-4444-4444-8444-444444444444/input.png');
select set_config('request.jwt.claim.sub','10000000002',false);
select public.shiye_enqueue_compute_job_v1(
  '66666666-6666-4666-8666-666666666666','66666666-6666-4666-8666-666666666666',
  'material-feature-index','sift-v2','{"assetIds":["a2"]}',
  '10000000002/compute/66666666-6666-4666-8666-666666666666/index');
select set_config('request.jwt.claim.sub','10000000001',false);
update public.shiye_compute_jobs set status='completed' where user_id='10000000001';
insert into public.shiye_compute_jobs(id,user_id,request_id,kind,model,parameters,input_path,status)
  select id,'10000000001',id,'material-feature-index','sift-v2','{}',
    '10000000001/compute/'||id::text||'/index','completed'
  from (select gen_random_uuid() id from generate_series(1,96)) generated;
do $$ begin
  if (select count(*) from public.shiye_compute_jobs where user_id='10000000001')<>100 then
    raise exception 'fixture does not contain 100 jobs';
  end if;
  begin
    perform public.shiye_enqueue_compute_job_v1(
      '55555555-5555-4555-8555-555555555555','55555555-5555-4555-8555-555555555555',
      'material-recognition','sam2-small','{}',
      '10000000001/compute/55555555-5555-4555-8555-555555555555/input.png');
    raise exception 'daily job limit was not enforced';
  exception when sqlstate 'P0001' then
    if sqlerrm not like '过去 24 小时%' then raise; end if;
  end;
end $$;
select public.shiye_enqueue_compute_job_v1(
  '22222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222',
  'journal-material-match','sift-v2','{"materialsOnly":true}',
  '10000000001/compute/22222222-2222-4222-8222-222222222222/input.png');
