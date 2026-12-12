import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash,generateKeyPairSync,randomBytes,createCipheriv,publicEncrypt} from 'node:crypto';

const sha=value=>createHash('sha256').update(value).digest('hex');
test('independent encrypted migration backup verifies and rejects corruption',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'shiye-v3-backup-'));
 try{
  const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const keyPath=join(directory,'private.pem'),backupPath=join(directory,'backup.enc');
  await writeFile(keyPath,privateKey.export({type:'pkcs8',format:'pem'}),{mode:0o600});
  const original='[]\n',converted='[]\n',manifest={environment:'isolated',
   originalSHA256:sha(original),convertedSHA256:sha(converted),batches:0,
   summary:{total:0,changed:0}};
  const files={
   'original.json':Buffer.from(original).toString('base64'),
   'converted.json':Buffer.from(converted).toString('base64'),
   'manifest.json':Buffer.from(JSON.stringify(manifest)).toString('base64')};
  const payload=JSON.stringify(files),key=randomBytes(32),iv=randomBytes(12),
   cipher=createCipheriv('aes-256-gcm',key,iv);
  const encrypted=Buffer.concat([cipher.update(payload),cipher.final()]);
  const backup={format:'shiye-taxonomy-v3-encrypted-backup',version:1,
   algorithm:'AES-256-GCM/RSA-OAEP-SHA256',
   encryptedKey:publicEncrypt({key:publicKey,oaepHash:'sha256'},key).toString('base64'),
   iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),
   ciphertext:encrypted.toString('base64'),plaintextSHA256:sha(payload)};
  await writeFile(backupPath,JSON.stringify(backup));
  const run=()=>execFileSync(process.execPath,['scripts/material-taxonomy-v3/verify-backup.mjs',backupPath,keyPath],
   {encoding:'utf8',stdio:['ignore','pipe','pipe']});
  assert.equal(JSON.parse(run()).verified,true);
  backup.ciphertext=Buffer.from('corrupted').toString('base64');
  await writeFile(backupPath,JSON.stringify(backup));
  assert.throws(run);
 }finally{await rm(directory,{recursive:true,force:true});}
});
