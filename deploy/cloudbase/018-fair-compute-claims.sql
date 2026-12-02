-- Apply after 017, with the normal verified database backup and migration test.
-- MQTT remains a wake-up hint; the database is the durable fair queue.
begin;
create index if not exists shiye_compute_jobs_runnable_created
  on public.shiye_compute_jobs(status,created_at,id)
  where status in ('queued','running');

create or replace function public.shiye_claim_compute_job_v1(p_worker_id text,p_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare row public.shiye_compute_jobs%rowtype; failed_ids jsonb;
begin
  if p_worker_id<>'shiye-compute-01' then raise exception '计算服务器编号无效' using errcode='22023'; end if;
  -- Two GPU lanes may claim simultaneously. Serialize only these short claim
  -- transactions so both cannot choose the same user's queued jobs while
  -- another user is waiting.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('shiye-compute-scheduler', 731));
  with expired as (
    update public.shiye_compute_jobs set status='failed',lease_until=null,
      error_code='WORKER_LEASE_EXPIRED',updated_at=pg_catalog.now()
      where status='running' and attempts>=3 and lease_until<pg_catalog.now()
      returning id
  ) select coalesce(pg_catalog.jsonb_agg(id),'[]'::jsonb) into failed_ids from expired;
  select candidate.* into row from public.shiye_compute_jobs as candidate
    where (p_id is null or candidate.id=p_id) and
      ((candidate.status='queued' and (candidate.lease_until is null or candidate.lease_until<pg_catalog.now())) or
       (candidate.status='running' and candidate.lease_until<pg_catalog.now())) and candidate.attempts<3
    order by
      -- Prefer an account without a running job, but use spare GPU capacity
      -- for a second photo from the same account when no other account waits.
      (select pg_catalog.count(*) from public.shiye_compute_jobs as active
        where active.user_id=candidate.user_id and active.status='running'
          and active.lease_until>=pg_catalog.now()) asc,
      -- Manual correction is responsive; old background work cannot starve.
      case when candidate.created_at<pg_catalog.now()-interval '10 seconds' then 0
           when candidate.kind='material-segmentation' then 0
           when candidate.kind in ('material-recognition','journal-material-match') then 1
           else 2 end,
      candidate.created_at,candidate.id
    for update of candidate skip locked limit 1;
  if not found then return pg_catalog.jsonb_build_object('failed_ids',failed_ids); end if;
  update public.shiye_compute_jobs set status='running',attempts=attempts+1,
    worker_id=p_worker_id,lease_until=pg_catalog.now()+interval '15 minutes',updated_at=pg_catalog.now()
    where id=row.id;
  return pg_catalog.jsonb_build_object('id',row.id,'user_id',row.user_id,'kind',row.kind,
    'model',row.model,'parameters',row.parameters,'input_path',row.input_path,'attempts',row.attempts+1,
    'queued_ms',greatest(0,pg_catalog.floor(
      extract(epoch from pg_catalog.now()-row.created_at)*1000)),
    'failed_ids',failed_ids);
end $$;
revoke all on function public.shiye_claim_compute_job_v1(text,uuid) from public,anon,authenticated;
grant execute on function public.shiye_claim_compute_job_v1(text,uuid) to service_role;
commit;
