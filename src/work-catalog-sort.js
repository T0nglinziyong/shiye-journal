const timestamp=value=>{
  const time=Date.parse(value||'');
  return Number.isFinite(time)?time:0;
};

export function workCatalogTime(project,basis){
  if(basis==='updated')return timestamp(project.updatedAt||project.createdAt);
  const created=timestamp(project.createdAt);
  if(created)return created;
  // Older records may lack a notebook creation date. Their earliest page is
  // the best available creation evidence; an edit must never become one.
  const pages=(project.drafts||[]).map(page=>timestamp(page.createdAt)).filter(Boolean);
  return pages.length?Math.min(...pages):0;
}

export function compareWorksForCatalog(a,b,sort='created-desc'){
  const [basis,direction]=sort.split('-');
  const value=basis==='name'?a.title.localeCompare(b.title,'zh-CN'):
    workCatalogTime(a,basis)-workCatalogTime(b,basis);
  return (direction==='asc'?value:-value)||a.id.localeCompare(b.id);
}
