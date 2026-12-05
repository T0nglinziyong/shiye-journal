import {project} from './domain.js';
import {paperPresets} from './paper-sizes.js';
import {addWorkPage,setWorkDisplayMode,workPageIDs,workPages,workLeafEntries} from './work-pages.js';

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

export function appendMatchingDraftPage(notebook,draft){
  if(!notebook||!draft||!['single','spread'].includes(draft.pageMode))
    throw Error('搭配草稿页面不可用');
  if(workPages(notebook)[0]?.pageRatio!==draft.pageRatio)
    throw Error('搭配草稿与手帐本尺寸不一致');
  if(workLeafEntries(notebook).length+(draft.pageMode==='spread'?2:1)>100)
    throw Error('单个手帐本最多 100 页');
  setWorkDisplayMode(notebook,draft.pageMode);
  const last=workPageIDs(notebook).at(-1);
  // A matching composition is a new page (or spread), even when the
  // notebook ends with a temporary empty half.
  const created=addWorkPage(notebook,{afterID:last,fillVirtualRight:false});
  const page={...structuredClone(draft),id:created.id};
  delete page.virtualRight;
  // Replace the shell rather than assigning onto it: a virtual spread shell
  // carries virtualRight, which would cover half of a real matching spread.
  notebook.drafts=notebook.drafts.map(item=>item.id===created.id?page:item);
  (notebook.draftHistorySnapshots||={})[page.id]=structuredClone(page);
  notebook.activeDraftID=page.id;
  notebook.activeLeafSide=draft.pageMode==='spread'?'left':'page';
  return page;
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
