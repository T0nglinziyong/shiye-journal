import {mkdirSync,chmodSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';

// Disposable local replica. The cloud version and visibility check is mandatory
// before reading any row. Only summaries and descriptors go to disk.
export function openJournalDisk(root,namespace,{maxBytes=512*1024*1024,now=Date.now}={}){
  if(!root)return null;
  let db;
  try{
    const {DatabaseSync}=createRequire(import.meta.url)('node:sqlite');
    mkdirSync(root,{recursive:true,mode:0o700});
    chmodSync(root,0o700);
    const name=createHash('sha256').update(namespace).digest('hex');
    db=new DatabaseSync(join(root,name+'.sqlite'));
    db.exec(`PRAGMA busy_timeout=150; PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
      CREATE TABLE IF NOT EXISTS assets(
        owner TEXT NOT NULL,id TEXT NOT NULL,rev TEXT NOT NULL,info TEXT NOT NULL,
        payload TEXT,seen INTEGER NOT NULL,size INTEGER NOT NULL,PRIMARY KEY(owner,id));
      CREATE INDEX IF NOT EXISTS by_age ON assets(seen);`);
    const list=db.prepare('SELECT id,rev,info FROM assets WHERE owner=?');
    const fetch=db.prepare('SELECT payload FROM assets WHERE owner=? AND id=? AND rev=?');
    const remove=db.prepare('DELETE FROM assets WHERE owner=? AND id=?');
    const save=db.prepare(`INSERT INTO assets(owner,id,rev,info,seen,size) VALUES(?,?,?,?,?,?)
      ON CONFLICT(owner,id) DO UPDATE SET rev=excluded.rev,info=excluded.info,
      payload=NULL,seen=excluded.seen,size=excluded.size`);
    const fill=db.prepare('UPDATE assets SET payload=?,size=length(info)+?,seen=? WHERE owner=? AND id=? AND rev=?');
    const size=db.prepare('SELECT coalesce(sum(size),0) AS n FROM assets');
    const oldest=db.prepare('DELETE FROM assets WHERE rowid IN (SELECT rowid FROM assets ORDER BY seen LIMIT 32)');
    const touch=db.prepare('UPDATE assets SET seen=? WHERE owner=? AND seen<?');
    const expire=db.prepare('DELETE FROM assets WHERE seen<?');
    const day=86400000;
    function trim(){
      expire.run(now()-7*day);
      while(size.get().n>maxBytes)oldest.run();
    }
    trim();
    function transaction(fn){
      db.exec('BEGIN IMMEDIATE');
      try{fn();trim();db.exec('COMMIT');}
      catch(e){db.exec('ROLLBACK');throw e;}
    }
    function safe(fn){
      if(!db)return;
      try{return fn();}catch{
        console.warn('Journal SSD cache unavailable; continuing with cloud');
        db.close();db=null;
      }
    }
    const cleanup=setInterval(()=>safe(trim),3600000);
    cleanup.unref();
    return {
      summaries:user=>safe(()=>new Map(list.all(user).map(r=>[r.id,{...JSON.parse(r.info),versionKey:r.rev}]))),
      sync:(user,map,previous)=>safe(()=>transaction(()=>{
        for(const id of previous.keys())if(!map.has(id))remove.run(user,id);
        for(const [id,r] of map){
          if(previous.get(id)?.versionKey===r.versionKey)continue;
          const info=JSON.stringify({asset_id:id,lab:r.lab,aspect:r.aspect,count:r.count,tokens:[...r.tokens]});
          save.run(user,id,r.versionKey,info,now(),Buffer.byteLength(info));
        }
        touch.run(now(),user,now()-day);
      })),
      read:(user,id,rev)=>safe(()=>JSON.parse(fetch.get(user,id,rev)?.payload||'null')),
      write:(user,rows)=>safe(()=>transaction(()=>{
        for(const {id,rev,feature} of rows){
          const json=JSON.stringify(feature);
          fill.run(json,Buffer.byteLength(json),now(),user,id,rev);
        }
      })),
      close(){clearInterval(cleanup);db?.close();db=null;}
    };
  }catch{
    db?.close();
    console.warn('Journal SSD cache disabled; check Node SQLite support and cache directory');
    return null;
  }
}
