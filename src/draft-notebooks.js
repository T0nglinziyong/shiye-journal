import {project} from './domain.js';
import {paperPresets} from './paper-sizes.js';

export const draftNotebookKey=(ratio,mode)=>`${ratio}:${mode}`;

async function stableNotebookID(account,key){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`shiye:draft-book:${account}:${key}`));
  const hex=[...new Uint8Array(bytes).slice(0,16)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
}

export async function missingDraftNotebooks(account,existing){
  const keys=new Set(existing.filter(work=>work.isDraftNotebook)
    .map(work=>work.draftNotebookKey));
  const missing=[];
  for(const preset of paperPresets)for(const mode of ['single','spread']){
    const key=draftNotebookKey(preset.id,mode);
    if(keys.has(key))continue;
    const book=project(`${preset.name}${mode==='spread'?'双页':'单页'}手帐本`,
      {ratio:preset.id,mode});
    book.id=await stableNotebookID(account,key);
    book.isDraftNotebook=true;book.draftNotebookKey=key;
    book.pageDraftIDs=[book.activeDraftID];
    missing.push(book);
  }
  return missing;
}
