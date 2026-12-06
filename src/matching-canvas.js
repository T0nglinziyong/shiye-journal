import {addWorkPage,renewNodeIDs,workDisplayMode,workPageIDs,workPages} from './work-pages.js';

export function matchingCanvasPage(project){
  return project?.drafts?.find(page=>page.id===project.activeDraftID)||project?.drafts?.[0]||null;
}

export function canAddMatchingPage(notebook,page){
  const first=workPages(notebook)[0];
  return !!first&&!!page&&!notebook.isSnapshot&&!notebook.isDraft&&
    workDisplayMode(notebook)===page.pageMode&&first.pageRatio===page.pageRatio&&
    workPages(notebook).length<100;
}

export function copyMatchingPageToNotebook(notebook,source,{replaceFirst=false}={}){
  if(!canAddMatchingPage(notebook,source))throw Error('只能添加到尺寸及单双页规格相同的手帐本');
  const ids=workPageIDs(notebook);
  const shell=replaceFirst?workPages(notebook)[0]:addWorkPage(notebook,{afterID:ids.at(-1)});
  const page=structuredClone(source);
  page.id=shell.id;
  delete page.matchingTwoPageWorkspace;
  delete page.inactivePageDimmed;
  delete page.virtualRight;
  // Remap the entire scene at once so references between sibling roots still
  // point to the copied nodes after this page is added to a notebook.
  renewNodeIDs({id:'matching-copy-root',children:page.layers||[]});
  notebook.drafts=notebook.drafts.map(item=>item.id===shell.id?page:item);
  notebook.activeDraftID=page.id;
  notebook.activeLeafSide='page';
  (notebook.draftHistorySnapshots||={})[page.id]=structuredClone(page);
  return page;
}
