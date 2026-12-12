import {readFile} from 'node:fs/promises';
import {createHash,createDecipheriv,privateDecrypt} from 'node:crypto';

const sha=data=>createHash('sha256').update(data).digest('hex');
const [backupPath,keyPath]=process.argv.slice(2);
if(!backupPath||!keyPath)throw Error('Usage: node verify-backup.mjs backup.enc private-key.pem');
const backup=JSON.parse(await readFile(backupPath,'utf8'));
if(backup.format!=='shiye-taxonomy-v3-encrypted-backup'||backup.version!==1||
 backup.algorithm!=='AES-256-GCM/RSA-OAEP-SHA256')throw Error('备份格式不符');
const key=privateDecrypt({key:await readFile(keyPath),oaepHash:'sha256'},
 Buffer.from(backup.encryptedKey,'base64'));
const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(backup.iv,'base64'));
decipher.setAuthTag(Buffer.from(backup.tag,'base64'));
const payload=Buffer.concat([decipher.update(Buffer.from(backup.ciphertext,'base64')),decipher.final()]);
if(sha(payload)!==backup.plaintextSHA256)throw Error('加密备份内容校验失败');
const files=JSON.parse(payload.toString('utf8'));
const decode=name=>{
 if(typeof files[name]!=='string')throw Error('备份缺少 '+name);
 return Buffer.from(files[name],'base64');
};
const manifest=JSON.parse(decode('manifest.json').toString('utf8'));
if(sha(decode('original.json'))!==manifest.originalSHA256||
 sha(decode('converted.json'))!==manifest.convertedSHA256)
 throw Error('原始资料或转换结果校验失败');
const original=JSON.parse(decode('original.json').toString('utf8'));
const converted=JSON.parse(decode('converted.json').toString('utf8'));
if(!Array.isArray(original)||!Array.isArray(converted)||original.length!==converted.length||
 original.length!==manifest.summary.total)throw Error('备份行数不符');
console.log(JSON.stringify({verified:true,environment:manifest.environment,
 rows:original.length,changed:manifest.summary.changed,batches:manifest.batches,
 originalSHA256:manifest.originalSHA256,backupSHA256:sha(await readFile(backupPath))}));
