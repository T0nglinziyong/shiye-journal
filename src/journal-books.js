import {paperDimensions} from './paper-sizes.js';

export const JOURNAL_BOOK_PREFIX='journal-book:';

export function journalBookRecords(meta=[]){
  return meta.filter(row=>row?.kind==='journalBook'&&
    typeof row.id==='string'&&row.id.startsWith(JOURNAL_BOOK_PREFIX)&&
    typeof row.title==='string'&&['single','spread'].includes(row.pageMode)&&
    paperDimensions(row.pageRatio)&&Array.isArray(row.projectIDs));
}

export function createJournalBook({title,pageMode,pageRatio},id=crypto.randomUUID()){
  if(!title?.trim())throw Error('请填写手账本名称');
  if(!['single','spread'].includes(pageMode)||!paperDimensions(pageRatio))
    throw Error('请选择手账本的单双页和纸张尺寸');
  const now=new Date().toISOString();
  return {id:JOURNAL_BOOK_PREFIX+id,kind:'journalBook',title:title.trim(),pageMode,
    pageRatio,projectIDs:[],createdAt:now,updatedAt:now};
}

export function bookAcceptsProject(book,project){
  if(!book||!project||project.isSnapshot||project.isDraft)return false;
  const page=project.drafts?.find(item=>item.id===project.activeDraftID)||project.drafts?.[0];
  const actual=paperDimensions(page?.pageRatio),required=paperDimensions(book.pageRatio);
  return page?.pageMode===book.pageMode&&!!actual&&!!required&&
    Math.abs(actual.width-required.width)<.1&&Math.abs(actual.height-required.height)<.1;
}

export function moveProjectToBook(books,project,bookID){
  const target=books.find(book=>book.id===bookID)||null;
  if(bookID&&(!target||!bookAcceptsProject(target,project)))
    throw Error('作品的单双页或纸张尺寸与手账本不一致');
  const now=new Date().toISOString();
  const changed=books.filter(book=>book.projectIDs.includes(project.id)||book.id===bookID)
    .map(book=>({...book,projectIDs:book.projectIDs.filter(id=>id!==project.id),updatedAt:now}));
  if(target){const next=changed.find(book=>book.id===target.id);
    next.projectIDs.push(project.id);}
  return {books:changed,project:{...project,bookID:bookID||null,updatedAt:now}};
}

export function reorderBookPage(book,projectID,toIndex){
  if(!book.projectIDs.includes(projectID))throw Error('这页不在手账本中');
  const ids=book.projectIDs.filter(id=>id!==projectID);
  ids.splice(Math.max(0,Math.min(ids.length,toIndex)),0,projectID);
  return {...book,projectIDs:ids,updatedAt:new Date().toISOString()};
}
