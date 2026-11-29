create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create schema storage;
create function auth.uid() returns text language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')
$$;
create table public.shiye_accounts(user_id text primary key);
create table public.shiye_records(user_id text,store text,id text,record jsonb,
  primary key(user_id,store,id));
create table storage.objects(bucket_id text,name text,primary key(bucket_id,name));
insert into public.shiye_accounts values ('10000000001'),('10000000002');
insert into public.shiye_records values
('10000000001','assets','a1','{"id":"a1","blobId":"b1","imageHash":"h1"}'),
('10000000001','blobs','b1','{"id":"b1","storageProvider":"cloudbase","storagePath":"10000000001/blob"}'),
('10000000002','assets','a2','{"id":"a2","blobId":"b2","imageHash":"h2"}'),
('10000000002','blobs','b2','{"id":"b2","storageProvider":"cloudbase","storagePath":"10000000002/blob"}');
