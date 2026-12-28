import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {createInterface} from 'node:readline';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const script=fileURLToPath(new URL('./sam-fast-daemon.py',import.meta.url));

export class SamDaemonClient{
  constructor(samRoot){this.samRoot=samRoot;this.child=null;this.pending=new Map();this.ready=null;
    this.isReady=false;this.fineEnabled=false;this.stopping=false;this.restartTimer=null;this.restartDelay=1000;}
  start(){
    if(this.child)return this.ready;
    this.stopping=false;
    if(this.restartTimer){clearTimeout(this.restartTimer);this.restartTimer=null;}
    let resolveReady,rejectReady;
    this.ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
    const child=spawn(path.join(this.samRoot,'.venv/bin/python'),
      [script,'--sam-root',this.samRoot],{cwd:this.samRoot,stdio:['pipe','pipe','pipe']});
    this.child=child;this.isReady=false;child.stderr.resume();
    const lines=createInterface({input:child.stdout});
    lines.on('line',line=>{
      let message;try{message=JSON.parse(line);}catch{return;}
      if(message.ready){
        this.fineEnabled=message.fineEnabled===true;
        if(process.env.SHIYE_FINE_WEIGHTS&&process.env.SHIYE_FAST_SPLIT!=='0'&&!this.fineEnabled)
          console.warn('细分功能未启用，请检查内核、权重和分割服务配置');
        this.isReady=true;this.restartDelay=1000;resolveReady();return;
      }
      const pending=this.pending.get(message.id);
      if(!pending)return;
      if(Array.isArray(message.orientationBoxes)){
        try{pending.onBoxes?.(message.orientationBoxes);}
        catch{/* Optional prepass. The final manifest remains authoritative. */}
        return;
      }
      this.pending.delete(message.id);clearTimeout(pending.timer);
      message.ok?pending.resolve(message):pending.reject(Error(message.error||'SAM 服务处理失败'));
    });
    const fail=error=>{
      if(this.child!==child)return;
      this.child=null;this.isReady=false;rejectReady(error);
      for(const pending of this.pending.values()){clearTimeout(pending.timer);pending.reject(error);}
      this.pending.clear();lines.close();
      if(!this.stopping&&!this.restartTimer){
        const delay=this.restartDelay;
        this.restartDelay=Math.min(30000,delay*2);
        this.restartTimer=setTimeout(()=>{
          this.restartTimer=null;
          void this.start().catch(()=>{});
        },delay);
        this.restartTimer.unref();
      }
    };
    child.on('error',fail);
    child.on('close',code=>fail(Error('SAM 服务退出：'+code)));
    return this.ready;
  }
  async run({onBoxes,...job}){
    await this.start();
    const id=randomUUID();
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.child?.kill('SIGKILL');reject(Error('SAM 服务超时'));},12*60_000);
      this.pending.set(id,{resolve,reject,timer,onBoxes});
      this.child.stdin.write(JSON.stringify({...job,id,earlyOrientation:!!onBoxes})+'\n',error=>{
        if(!error)return;
        clearTimeout(timer);this.pending.delete(id);reject(error);
      });
    });
  }
  stop(){this.stopping=true;this.isReady=false;
    if(this.restartTimer){clearTimeout(this.restartTimer);this.restartTimer=null;}
    const child=this.child;
    if(!child)return Promise.resolve();
    return new Promise(resolve=>{
      const force=setTimeout(()=>child.kill('SIGKILL'),10_000);
      force.unref();
      child.once('close',()=>{clearTimeout(force);resolve();});
      child.kill('SIGTERM');
    });}
}

// The second GPU lane is a burst worker. It loads its model only when the
// primary lane is already occupied, then frees its VRAM after a quiet period.
export class ElasticSamDaemonClient{
  constructor(createDaemon,{idleMs=120_000}={}){
    this.createDaemon=createDaemon;this.idleMs=idleMs;
    this.daemon=null;this.idleTimer=null;this.stopping=null;this.closed=false;
  }
  get isReady(){return this.daemon?.isReady===true;}
  get fineEnabled(){return this.daemon?.fineEnabled===true;}
  async warm(){
    await this.withDaemon(daemon=>daemon.start());
  }
  run(job){return this.withDaemon(daemon=>daemon.run(job));}
  async withDaemon(callback){
    if(this.closed)throw Error('SAM burst lane is closed');
    if(this.idleTimer){clearTimeout(this.idleTimer);this.idleTimer=null;}
    if(this.stopping)await this.stopping;
    if(this.closed)throw Error('SAM burst lane is closed');
    if(!this.daemon)this.daemon=this.createDaemon();
    try{return await callback(this.daemon);}
    finally{if(!this.closed){
      this.idleTimer=setTimeout(()=>{this.idleTimer=null;void this.retire();},this.idleMs);
      this.idleTimer.unref();
    }}
  }
  retire(){
    if(this.idleTimer){clearTimeout(this.idleTimer);this.idleTimer=null;}
    if(this.stopping)return this.stopping;
    const daemon=this.daemon;this.daemon=null;
    if(!daemon)return Promise.resolve();
    this.stopping=Promise.resolve(daemon.stop()).finally(()=>{this.stopping=null;});
    return this.stopping;
  }
  stop(){this.closed=true;return this.retire();}
}
