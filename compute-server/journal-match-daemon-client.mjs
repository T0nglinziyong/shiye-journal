import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';

const script=fileURLToPath(new URL('./match-journal-materials.py',import.meta.url));

export class JournalMatchDaemonClient{
  constructor(python,{scriptPath=script}={}){
    this.python=python;this.scriptPath=scriptPath;
    this.child=null;this.ready=null;this.pending=new Map();this.queue=Promise.resolve();
  }
  start(){
    if(this.child)return this.ready;
    let resolveReady,rejectReady;
    this.ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
    const child=spawn(this.python,[this.scriptPath,'--serve'],{stdio:['pipe','pipe','pipe']});
    this.child=child;
    let stderr='';child.stderr.on('data',chunk=>{stderr=(stderr+chunk.toString()).slice(-1000);});
    const timer=setTimeout(()=>child.kill('SIGKILL'),120000);
    const lines=createInterface({input:child.stdout});
    lines.on('line',line=>{
      let message;try{message=JSON.parse(line);}catch{return;}
      if(message.ready){clearTimeout(timer);resolveReady();return;}
      const pending=this.pending.get(message.id);
      if(!pending)return;
      this.pending.delete(message.id);clearTimeout(pending.timer);
      message.ok?pending.resolve():pending.reject(Error('Journal matcher failed: '+String(message.error||'unknown').slice(-300)));
    });
    const fail=error=>{
      if(this.child!==child)return;
      clearTimeout(timer);this.child=null;this.ready=null;
      const failure=Error(`${error.message}: ${stderr.slice(-300)}`);
      rejectReady(failure);
      for(const pending of this.pending.values()){
        clearTimeout(pending.timer);pending.reject(failure);
      }
      this.pending.clear();lines.close();
    };
    child.on('error',fail);
    child.on('close',code=>fail(Error('Journal matcher exited: '+code)));
    return this.ready;
  }
  run(args){
    const operation=this.queue.then(()=>this.send(args));
    this.queue=operation.catch(()=>{});
    return operation;
  }
  async send(args){
    await this.start();
    const id=randomUUID();
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.child?.kill('SIGKILL');reject(Error('Journal matcher timed out'));},10*60_000);
      this.pending.set(id,{resolve,reject,timer});
      this.child.stdin.write(JSON.stringify({id,args})+'\n',error=>{
        if(!error)return;
        clearTimeout(timer);this.pending.delete(id);reject(error);
      });
    });
  }
  stop(){
    const child=this.child;
    if(!child)return Promise.resolve();
    return new Promise(resolve=>{
      child.once('close',resolve);
      child.kill('SIGTERM');
    });
  }
}
