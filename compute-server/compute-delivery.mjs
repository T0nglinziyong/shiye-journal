import {randomUUID} from 'node:crypto';

export const maxInlineBytes=65536;

// Only packed, self-contained results can skip storage. An opted-in worker
// can still serve older clients without changing their download protocol.
export async function finishPage({job,workerID,manifest,rpc,upload,stages,stage,inline=true}){
  const bytes=Buffer.from(JSON.stringify(manifest));
  const small=inline&&job.parameters?.inlineResult===true&&bytes.length<=maxInlineBytes&&
    // The inline RPC requires 1..250 objects. Empty pages use the normal
    // private result path so existing clients can also read the empty list.
    ((job.kind==='material-recognition'&&manifest.version===2&&manifest.objects.length>0)||
     (job.kind==='journal-material-match'&&manifest.version===1));
  const args={p_id:job.id,p_worker_id:workerID,p_attempt:job.attempts};
  const path=job.user_id+'/compute/'+job.id+'/result.json';
  stages.resultBytes=bytes.length;
  const start=performance.now();
  async function commit(input=true){
    stage('commit');
    const at=performance.now();
    const done=input?await rpc('shiye_finish_inline_v1',{...args,p_result:bytes.toString('utf8')}):
      await rpc('shiye_finish_compute_job_v1',{...args,p_result_path:path});
    if(done?.status!=='completed'||done.id!==job.id||done.user_id!==job.user_id)
      throw Error('Job completion not committed');
    stages.commitMs=Math.round(performance.now()-at);
    stages.inlineResult=input;
    return done;
  }
  if(small){
    stages.uploadMs=0;
    try{return await commit();}
    catch(error){
      // Only an explicitly absent RPC permits switching protocols. For an
      // ambiguous commit (timeout, lease change), never write a second result.
      if(error.status!==404)throw error;
    }
  }
  stage('upload');
  await upload(path,bytes,'application/json');
  stages.uploadMs=Math.round(performance.now()-start);
  return commit(false);
}

// MQTT hints carry no masks, paths, account fields or bearer credentials.
// The owner and task ID come exclusively from the committed database row.
export async function notifyCompletion({done,client,enabled,fallback,timeoutMs=350}){
  if(done?.status!=='completed'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(done.id))
    throw Error('Invalid completion identity');
  if(enabled&&client?.connected&&!client.disconnecting&&typeof done.user_id==='string'&&
    /^\d{10,22}$/.test(done.user_id)){
    const accepted=await new Promise(resolve=>{
      const timer=setTimeout(()=>resolve(false),timeoutMs);
      const finish=ok=>{clearTimeout(timer);resolve(ok);};
      try{
        client.publish('shiye/users/'+done.user_id+'/sync',
          JSON.stringify({type:'job_completed',jobId:done.id,eventId:randomUUID()}),
          {qos:1,retain:false,properties:{messageExpiryInterval:15}},
          // MQTT.js returns the stored publish packet on a successful QoS 1 ACK.
          (error,packet)=>finish(!error&&[0,16].includes(packet?.reasonCode??0)));
      }catch{finish(false);}
    });
    if(accepted)return 'mqtt';
  }
  await fallback(done.id);
  return 'function';
}
