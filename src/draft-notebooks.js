import {project} from './domain.js';
import {paperPresets} from './paper-sizes.js';

// The paper size defines a draft notebook. Single and facing-page views are
// presentation choices inside that notebook, including for legacy spreads.
export const draftNotebookKey=ratio=>`${ratio}:pages`;

export function draftNotebookForSize(works,ratio){
  return works.find(work=>work.isDraftNotebook&&!work.mergedDraftNotebookInto&&
    work.draftNotebookKey===draftNotebookKey(ratio))||
    works.find(work=>work.isDraftNotebook&&!work.mergedDraftNotebookInto&&
      work.draftNotebookKey===`${ratio}:single`)||
    works.find(work=>work.isDraftNotebook&&!work.mergedDraftNotebookInto&&
      work.draftNotebookKey===`${ratio}:spread`)||null;
}

export function mergeDraftNotebookPages(primary,legacy){
  const known=new Set(primary.drafts.map(page=>page.id));
  const sourceIDs=legacy.pageDraftIDs?.length?legacy.pageDraftIDs:[legacy.activeDraftID];
  const incoming=sourceIDs.filter(id=>!known.has(id))
    .map(id=>legacy.drafts.find(page=>page.id===id)).filter(Boolean);
  primary.drafts.push(...incoming.map(page=>structuredClone(page)));
  primary.pageDraftIDs=[...(primary.pageDraftIDs||[primary.activeDraftID]),...incoming.map(page=>page.id)];
  for(const page of incoming)if(legacy.draftHistorySnapshots?.[page.id])
    (primary.draftHistorySnapshots||={})[page.id]=structuredClone(legacy.draftHistorySnapshots[page.id]);
  legacy.mergedDraftNotebookInto=primary.id;
  return incoming.length;
}

async function stableNotebookID(account,key){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`shiye:draft-book:${account}:${key}`));
  const hex=[...new Uint8Array(bytes).slice(0,16)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
}

export async function missingDraftNotebooks(account,existing){
  const keys=new Set(existing.filter(work=>work.isDraftNotebook)
    .map(work=>work.draftNotebookKey));
  const missing=[];
  for(const preset of paperPresets){
    const key=draftNotebookKey(preset.id);
    if(keys.has(key)||keys.has(`${preset.id}:single`)||keys.has(`${preset.id}:spread`))continue;
    const book=project(`${preset.name}手帐本`,{ratio:preset.id,mode:'single'});
    book.id=await stableNotebookID(account,key);
    book.isDraftNotebook=true;book.draftNotebookKey=key;
    book.pageDraftIDs=[book.activeDraftID];
    missing.push(book);
  }
  return missing;
}
