// Offline PostgreSQL plan, no credentials or network. Execute only after checking target and reviewing SQL.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {plan,parseSafe,digest} from './migrate-v3.mjs';
const literal=s=>"convert_from(decode('"+Buffer.from(s,'utf8').toString('hex')+"','hex'),'UTF8')";
const table='public.shiye_material_taxonomy_v3_backup';
export const ddl=`CREATE TABLE IF NOT EXISTS ${table} (
 run_id text NOT NULL, user_id text NOT NULL, store text NOT NULL, id text NOT NULL,
 original jsonb NOT NULL, converted jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(run_id,user_id,store,id));
ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE ${table} FROM PUBLIC;
`;
export const query=`SELECT r.user_id,r.store,r.id,r.record,v.revision::text AS revision,v.account_epoch::text AS account_epoch
FROM public.shiye_records r LEFT JOIN public.shiye_revisions v ON r.user_id=v.user_id
WHERE r.store='assets' OR (r.store='trash' AND r.record->>'kind'='asset')
ORDER BY r.user_id,r.store,r.id;`;
function batchSql(group,ops,run,revision,reverse){
 const {user,epoch}=group;
 const keys=ops.map(({store,id})=>({store,id,action:'put'}));
 const list=reverse?keys:ops;
 const decode=x=>literal(JSON.stringify(x))+'::jsonb';
 const payload=decode(list), event=decode(keys);
 const read=reverse?`
   SELECT b.original,b.converted INTO new_doc,expected_doc FROM ${table} b
    WHERE b.user_id=uid AND b.run_id=rid AND b.store=(op->>'store') AND b.id=(op->>'id');
   IF NOT FOUND THEN RAISE EXCEPTION 'missing backup'; END IF;`:`
   expected_doc:=op->'original'; new_doc:=op->'converted';`;
 const backup=reverse?'':`
   INSERT INTO ${table}(run_id,user_id,store,id,original,converted)
    VALUES (rid,uid,op->>'store',op->>'id',old_doc,new_doc);`;
 return `DO $shiye_v3$
 DECLARE uid text:=${literal(user)}; rid text:=${literal(run)}; op jsonb; old_doc jsonb;
  expected_doc jsonb; new_doc jsonb; rev bigint; ep text;
 BEGIN
  SELECT v.revision,v.account_epoch::text INTO rev,ep FROM public.shiye_revisions v WHERE v.user_id=uid FOR UPDATE;
  IF NOT FOUND OR ep IS DISTINCT FROM ${literal(epoch)} OR rev IS NULL${reverse?'':' OR rev <> '+revision}
    THEN RAISE EXCEPTION 'changed revision or account'; END IF;
  FOR op IN SELECT value FROM jsonb_array_elements(${payload}) LOOP${read}
   SELECT r.record INTO old_doc FROM public.shiye_records r
    WHERE r.user_id=uid AND r.store=(op->>'store') AND r.id=(op->>'id') FOR UPDATE;
   IF NOT FOUND OR old_doc IS DISTINCT FROM expected_doc THEN RAISE EXCEPTION 'record conflict'; END IF;${backup}
   UPDATE public.shiye_records r SET record=new_doc WHERE r.user_id=uid AND r.store=(op->>'store') AND r.id=(op->>'id');
   IF NOT FOUND THEN RAISE EXCEPTION 'update failed'; END IF;
   IF NOT EXISTS (SELECT 1 FROM public.shiye_records r WHERE r.user_id=uid AND r.store=(op->>'store')
     AND r.id=(op->>'id') AND r.record=new_doc) THEN RAISE EXCEPTION 'verification failed'; END IF;
  END LOOP;
  UPDATE public.shiye_revisions v SET revision=rev+1 WHERE v.user_id=uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'revision update failed'; END IF;
  INSERT INTO public.shiye_changes(user_id,revision,keys) VALUES(uid,rev+1,${event});
 END $shiye_v3$;\n`;
}
export function buildSql(data,run){
 const {rows,report}=plan(data);
 if(report.blocked||!data.length)throw Error('输入为空或存在阻断项，请先运行 --dry-run');
 const groups=new Map();
 for(const [i,r] of data.entries()){
  if(!r.user_id||typeof r.user_id!=='string'||!['assets','trash'].includes(r.store)||
    !r.id||r.id!==r.record?.id||typeof r.revision!=='string'||!/^\d+$/.test(r.revision)||
    typeof r.account_epoch!=='string'||!r.account_epoch)throw Error('数据库导出字段不完整，版本和 epoch 必须是字符串');
  if(!groups.has(r.user_id))groups.set(r.user_id,{user:r.user_id,epoch:r.account_epoch,revision:r.revision,ops:[]});
  const g=groups.get(r.user_id);
  if(g.epoch!==r.account_epoch||g.revision!==r.revision)throw Error('同账号导出版本不一致');
  if(r.record!==rows[i].record && JSON.stringify(r.record)!==JSON.stringify(rows[i].record))
    g.ops.push({store:r.store,id:r.id,original:r.record,converted:rows[i].record});
 }
 const batches=[];
 for(const g of groups.values()){
  for(let j=0;j<g.ops.length;j+=40){
   const ops=g.ops.slice(j,j+40),rev=String(BigInt(g.revision)+BigInt(j/40));
   batches.push({apply:batchSql(g,ops,run,rev,false),rollback:batchSql(g,ops,run,rev,true)});
  }
 }
 return {batches,report};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [input,out]=process.argv.slice(2);
 if(!out||process.argv.length!==4)throw Error('node db-plan.mjs input.json 新目录');
 const raw=readFileSync(input,'utf8'),run=digest(raw),{batches,report}=buildSql(parseSafe(raw),run);
 mkdirSync(out,{mode:0o700});
 const put=(name,data)=>writeFileSync(join(out,name),data,{mode:0o600,flag:'wx'});
 put('report.json',JSON.stringify({...report,run,batches:batches.length},null,2));
 if(batches.length)put('000000-backup.sql',ddl);
 batches.forEach((batch,i)=>{for(const key of ['apply','rollback'])put(String(i+1).padStart(6,'0')+'-'+key+'.sql',batch[key])});
 console.log({batches:batches.length,changed:report.changed,review:report.needsReview});
}
