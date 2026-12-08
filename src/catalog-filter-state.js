const exclusiveStatusGroups=[
  ['ready','pendingReview','unready'],
  ['used','unused'],
  ['consumable','nonConsumable'],
  ['inStock','outOfStock'],
  ['inside','outside']
];

export function catalogFilterChoices(value){
  return [...new Set(String(value||'all').split('|').filter(Boolean))];
}

export function normalizeStatusFilter(value){
  const selected=[];
  for(const choice of catalogFilterChoices(value)){
    if(choice==='all'){selected.length=0;continue;}
    if(choice==='preset'){selected.length=0;selected.push(choice);continue;}
    const group=exclusiveStatusGroups.find(options=>options.includes(choice));
    for(let index=selected.length-1;index>=0;index--)
      if(selected[index]==='preset'||group?.includes(selected[index]))selected.splice(index,1);
    selected.push(choice);
  }
  return selected.length?selected.join('|'):'all';
}

export function toggleCatalogFilter(value,choice,{status=false}={}){
  if(choice==='all')return 'all';
  const selected=catalogFilterChoices(status?normalizeStatusFilter(value):value)
    .filter(item=>item!=='all');
  if(selected.includes(choice)){
    const remaining=selected.filter(item=>item!==choice);
    return remaining.length?remaining.join('|'):'all';
  }
  if(!status)return [...selected,choice].join('|');
  return normalizeStatusFilter([...selected,choice].join('|'));
}
