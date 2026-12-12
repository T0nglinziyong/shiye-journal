const sealName=/(?:印章|印戳|邮戳|印鉴|图章|戳记)/u;

export function convertMaterialTaxonomyV2(record){
  if(!record||typeof record!=='object')throw Error('素材记录无效');
  const {kind,kindDetail}=record;
  let nextKind=kind,nextDetail=kindDetail;
  if(kind==='background'){
    nextKind='paper';nextDetail=null;
  }else if(kind==='stamp'){
    if(kindDetail==='stamp.postmark'||kindDetail==='stamp.seal'||kindDetail==='stamp.imprint'){
      nextKind='seal';nextDetail=`seal.${kindDetail.slice(6)}`;
    }else if(kindDetail==null&&sealName.test(`${record.title||''} ${(record.tags||[]).join(' ')}`)){
      nextKind='seal';nextDetail=null;
    }
  }
  if(nextKind===kind&&nextDetail===kindDetail)return null;
  const categoryEvidence={...record.categoryEvidence};
  if(nextKind!==kind)categoryEvidence.kind={...categoryEvidence.kind,
    source:categoryEvidence.kind?.source==='user'?'user':'migration',originalId:kind};
  if(nextDetail!==kindDetail)categoryEvidence.kindDetail={...categoryEvidence.kindDetail,
    source:categoryEvidence.kindDetail?.source==='user'?'user':'migration',originalId:kindDetail??null};
  return {...record,kind:nextKind,kindDetail:nextDetail,categoryEvidence};
}
