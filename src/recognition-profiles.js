// Recognition method and analysis resolution are independent.
//
// Candidate discovery (legacy, physical or unified) and mask segmentation are
// independent user choices. Legacy+MorphGAC restores the historical flow;
// physical+physical restores the no-MorphGAC contour flow. 'hybrid' performs
// confidence-based selection and does not use the old MorphGAC+GrabCut hybrid.
// These small refiners are needed for every import. Keeping them in the entry
// avoids a long-open PWA requesting an obsolete lazy chunk after deployment.
import {
  refineCandidatesAuto,
  refineCandidatesWithMorphGAC,
  refineCandidatesPhysical,
  refineCandidatesAdaptive,
  refineCandidatesWithGrabCut
} from './recognition-refiners.js';
export const recognitionStrategies=Object.freeze([
  {
    id:'auto',
    label:'自动 · 推荐',
    description:'默认使用统一候选与轮廓判断；选择传统候选方式时使用对应的边缘细化方法。',
    refineCandidates:refineCandidatesAuto
  },
  {
    id:'morphgac',
    label:'MorphGAC · 原始分割',
    description:'严格使用旧版 MorphGAC 分割，不运行物理轮廓优先选择。',
    refineCandidates:refineCandidatesWithMorphGAC
  },
  {
    id:'physical',
    label:'物理轮廓 · 不使用 MorphGAC',
    description:'优先保留完整载体的实际外边界，无法获得可信边界时标记待检查。',
    refineCandidates:refineCandidatesPhysical
  },
  {
    id:'grabcut',
    label:'OpenCV · GrabCut',
    description:'按候选框用 GrabCut 分割；适合颜色差明显的素材。',
    refineCandidates:refineCandidatesWithGrabCut
  },
  {
    id:'hybrid',
    label:'混合 · Mask 可信度自适应',
    description:'物理轮廓优先，可信度不足才尝试 MorphGAC，并检查明显收缩。',
    refineCandidates:refineCandidatesAdaptive
  }
]);

export const recognitionPixelOptions=Object.freeze([
  [900,'900 px（推荐）'],
  [1200,'1200 px'],
  [1600,'1600 px']
]);
const strategiesByID=new Map(recognitionStrategies.map(strategy=>[strategy.id,strategy]));
const pixelValues=new Set(recognitionPixelOptions.map(([value])=>value));
export const recognitionOptions=recognitionStrategies.map(({id,label})=>[id,label]);
export const computeRecognitionOptions=Object.freeze([
  ['fastsam-sam2-small','FastSAM + SAM2 Small · 推荐'],
  ['sam2-tiny','分割模型 · 速度优先'],
  ['sam2-small','分割模型 · 均衡'],
  ['sam2-large','分割模型 · 精度优先']
]);
recognitionOptions.push(...computeRecognitionOptions);
export const isComputeRecognition=value=>computeRecognitionOptions.some(([id])=>id===value);
export const candidateDiscoveryOptions=Object.freeze([['legacy','原版 · 前景连通区域'],['physical','物理载体 · 多尺度边缘与颜色'],['unified','统一候选 · 物理载体与漏检补全']]);
export const candidateDiscoveryAllowed=value=>candidateDiscoveryOptions.some(([id])=>id===value);
export const recognitionMethodDetails=[...recognitionStrategies.map(({id,label,description})=>({id,label,description})),
  ...computeRecognitionOptions.map(([id,label])=>({id,label,description:id==='fastsam-sam2-small'
    ?'FastSAM 找候选，SAM2 Small 补充候选并在边界可信时精修 FastSAM 蒙版；候选位置与结果均可检查。'
    :'整页交由分割模型识别素材并生成透明边缘。'}))];
export const recognitionModeAllowed=value=>strategiesByID.has(value)||isComputeRecognition(value);
export const recognitionPixelsAllowed=value=>pixelValues.has(Number(value));

export function recognitionProfile(value='auto',analysisMaxDimension=900){
  if(isComputeRecognition(value))throw Error('分割模型须经云端任务流程运行，不能回退到本地识别');
  const mode=strategiesByID.has(value)?value:'auto';
  const pixels=recognitionPixelsAllowed(analysisMaxDimension)?Number(analysisMaxDimension):900;
  const {refineCandidates}=strategiesByID.get(mode);
  return {mode,analysisMaxDimension:pixels,refineCandidates};
}
