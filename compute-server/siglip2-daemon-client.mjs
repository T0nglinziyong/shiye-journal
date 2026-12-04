import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';

const script=fileURLToPath(new URL('./siglip2-daemon.py',import.meta.url));

export class Siglip2DaemonClient{
  constructor(python){this.python=python;this.child=null;this.ready=null;this.pending=new Map();}
  start(){
    if(this.child)return this.ready;
    let resolveReady,rejectReady;
    this.ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
    const child=spawn(this.python,[script],{stdio:['pipe','pipe','pipe']});
    this.child=child;
    const startupTimer=setTimeout(()=>{
      child.kill('SIGKILL');
      fail(Error('SigLIP 2 加载超时'));
    },120000);
    let stderr='';child.stderr.on('data',chunk=>{stderr=(stderr+chunk).slice(-500);});
    const lines=createInterface({input:child.stdout});
    lines.on('line',line=>{
      let message;try{message=JSON.parse(line);}catch{return;}
      if(message.ready){clearTimeout(startupTimer);resolveReady();return;}
      const pending=this.pending.get(message.id);
      if(!pending)return;
      this.pending.delete(message.id);clearTimeout(pending.timer);
      message.ok?pending.resolve(message.items):pending.reject(Error(message.error||'SigLIP 2 编码失败'));
    });
    const fail=error=>{
      if(this.child!==child)return;
      clearTimeout(startupTimer);
      this.child=null;this.ready=null;
      rejectReady(Error(`${error.message}: ${stderr}`));
      for(const pending of this.pending.values()){clearTimeout(pending.timer);pending.reject(error);}
      this.pending.clear();lines.close();
    };
    child.on('error',fail);
    child.on('close',code=>fail(Error('SigLIP 2 服务退出：'+code)));
    return this.ready;
  }
  async encode(entries){
    await this.start();
    const id=randomUUID();
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.child?.kill('SIGKILL');reject(Error('SigLIP 2 编码超时'));},300000);
      this.pending.set(id,{resolve,reject,timer});
      this.child.stdin.write(JSON.stringify({id,entries})+'\n',error=>{
        if(!error)return;
        clearTimeout(timer);this.pending.delete(id);reject(error);
      });
    });
  }
  stop(){this.child?.kill('SIGTERM');}
}
