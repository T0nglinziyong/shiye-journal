import {resolveV2} from './material-taxonomy-v3-mappings.js';
import {validateMaterialClassification} from './material-classification.js';

export function convertMaterialTaxonomyV2(record){
  if(!record||typeof record!=='object'||record.classificationVersion!==2||typeof record.id!=='string'||!record.id)
    throw Error('仅支持完整的 V2 素材记录');
  const mapped=resolveV2(record.kind,record.kindDetail);
  if(record.categoryEvidence!=null&&(typeof record.categoryEvidence!=='object'||Array.isArray(record.categoryEvidence)))
    throw Error('分类证据结构异常');
  const categoryEvidence={...record.categoryEvidence};
  for(const key of ['kind','kindDetail']){
    const original=record[key]??null;
    if(original===mapped[key])continue;
    const prior=categoryEvidence[key]??{};
    if(typeof prior!=='object'||prior===null||Array.isArray(prior))throw Error('分类证据字段异常');
    categoryEvidence[key]={source:prior.source==='user'?'user':'migration',originalId:original,priorEvidence:prior};
  }
  return validateMaterialClassification({...record,kind:mapped.kind,kindDetail:mapped.kindDetail,
    classificationVersion:3,categoryEvidence});
}
