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
select public.shiye_enqueue_compute_job_v1(
  '44444444-4444-4444-8444-444444444444','44444444-4444-4444-8444-444444444444',
  'material-segmentation','sam2-tiny','{}',
  '10000000001/compute/44444444-4444-4444-8444-444444444444/input.png');
do $$ begin
  if (select count(*) from public.shiye_compute_jobs where user_id='10000000001' and status='queued')<>4 then
    raise exception 'queued jobs should have no per-user active limit';
  end if;
  if (select count(*) from public.shiye_compute_daily_usage where user_id='10000000001')<>2 then
    raise exception 'only segmentation and recognition should use the quota';
  end if;
end $$;
-- 198 more submissions reach the rolling limit even if finished job rows are removed.
insert into public.shiye_compute_daily_usage(user_id,request_id)
  select '10000000001',gen_random_uuid() from generate_series(1,198);
delete from public.shiye_compute_jobs where id='11111111-1111-4111-8111-111111111111';
do $$ begin
  begin
    perform public.shiye_enqueue_compute_job_v1(
      '11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111',
      'material-recognition','sam2-small','{}',
      '10000000001/compute/11111111-1111-4111-8111-111111111111/input.png');
    raise exception 'a cleaned task ID bypassed the ledger';
  exception when sqlstate '22023' then
    if sqlerrm not like '该任务编号已完成%' then raise; end if;
  end;
  begin
    perform public.shiye_enqueue_compute_job_v1(
      '55555555-5555-4555-8555-555555555555','55555555-5555-4555-8555-555555555555',
      'material-recognition','sam2-small','{}',
      '10000000001/compute/55555555-5555-4555-8555-555555555555/input.png');
    raise exception 'rolling quota was not enforced';
  exception when sqlstate 'P0001' then
    if sqlerrm not like '过去 24 小时分割或识别任务已达 200 次%' then raise; end if;
  end;
end $$;
-- A retry of an existing task and unrelated feature indexing remain allowed.
select public.shiye_enqueue_compute_job_v1(
  '44444444-4444-4444-8444-444444444444','44444444-4444-4444-8444-444444444444',
  'material-segmentation','sam2-tiny','{}',
  '10000000001/compute/44444444-4444-4444-8444-444444444444/input.png');
select public.shiye_enqueue_compute_job_v1(
  '22222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222',
  'journal-material-match','sift-v2','{"materialsOnly":true}',
  '10000000001/compute/22222222-2222-4222-8222-222222222222/input.png');
select set_config('request.jwt.claim.sub','10000000002',false);
select public.shiye_enqueue_compute_job_v1(
  '66666666-6666-4666-8666-666666666666','66666666-6666-4666-8666-666666666666',
  'material-feature-index','sift-v2','{"assetIds":["a2"]}',
  '10000000002/compute/66666666-6666-4666-8666-666666666666/index');
