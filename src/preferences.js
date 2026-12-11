import {recognitionModeAllowed,recognitionPixelsAllowed,candidateDiscoveryAllowed} from './recognition-profiles.js';
import {seriesCoverMode} from './series-cover-layout.js';
const KEY='shiye-ui-preferences-v1',RECOGNITION_DEFAULTS_VERSION=6;
const defaults={
  paperSize:'a4',orientation:'auto',wholePaper:true,autoOrganize:true,autoOrganizeWorks:true,
  recognition:'auto',candidateDiscovery:'unified',recognitionPixels:900,materialColorMode:'auto',
  // New accounts start with the complete recognition pipeline enabled.
  balanceLight:true,
  recognitionDenoise:true,
  recognitionLocalContrast:true,
  recognitionChromaEdges:true,
  recognitionFillMaskHoles:true,
  recognitionShapeRegularization:true,
  recognitionApertures:true,
  samPointsPerSide:24,samCropNLayers:1,samGranularity:'balanced',
  customPaperWidth:210,customPaperHeight:297,display:'grid',backdrop:'auto',maxPageItems:0,seriesCoverLayout:'auto',
  markTapeUsedWithProject:false,matchDeductStockDefault:true
};
const migrateRecognition=value=>{
  if(recognitionModeAllowed(value))return value;
  // Preserve old local preferences after removing obsolete engines.
  if(value==='traditional')return 'grabcut';
  if(value==='active')return 'morphgac';
  if(value==='slimsam')return 'auto';
  return 'auto';
};
export function normalizePreferences(value={}){
  const {recognitionEdgePolish:_oldEdgePolish,recognitionCurveSmooth:_oldCurveSmooth,...current}=value||{};
  return {...defaults,...current,
    display:'grid',
    paperSize:value?.paperSize==='none'?'custom':value?.paperSize||defaults.paperSize,
    customPaperWidth:value?.paperSize==='none'?0:value?.customPaperWidth??defaults.customPaperWidth,
    customPaperHeight:value?.paperSize==='none'?0:value?.customPaperHeight??defaults.customPaperHeight,
    wholePaper:true,
    recognition:migrateRecognition(value?.recognition),
    candidateDiscovery:candidateDiscoveryAllowed(value?.candidateDiscovery)?value.candidateDiscovery:'unified',
    materialColorMode:value?.materialColorMode==='original'?'original':'auto',
    recognitionPixels:recognitionPixelsAllowed(value?.recognitionPixels)?Number(value.recognitionPixels):900,
    balanceLight:value?.balanceLight!==false,
    recognitionDenoise:value?.recognitionDenoise!==false,
    recognitionLocalContrast:value?.recognitionLocalContrast!==false,
    recognitionChromaEdges:value?.recognitionChromaEdges!==false,
    recognitionFillMaskHoles:value?.recognitionFillMaskHoles!==false,
    recognitionShapeRegularization:true,
    recognitionApertures:value?.recognitionApertures!==false,
    samPointsPerSide:[8,12,16,24,32].includes(Number(value?.samPointsPerSide))?Number(value.samPointsPerSide):24,
    samCropNLayers:[0,1,2].includes(Number(value?.samCropNLayers))?Number(value.samCropNLayers):1,
    samGranularity:['coarse','balanced','fine'].includes(value?.samGranularity)?value.samGranularity:'balanced',
    autoOrganize:value?.autoOrganize!==false,autoOrganizeWorks:value?.autoOrganizeWorks!==false,
    maxPageItems:0,
    seriesCoverLayout:seriesCoverMode(value?.seriesCoverLayout),
    markTapeUsedWithProject:value?.markTapeUsedWithProject===true,
    matchDeductStockDefault:value?.matchDeductStockDefault!==false
  };
}
export function migrateStoredPreferences(value={}){
  if(!Object.keys(value||{}).length)return {recognitionDefaultsVersion:RECOGNITION_DEFAULTS_VERSION};
  if(value?.recognitionDefaultsVersion===RECOGNITION_DEFAULTS_VERSION)return value;
  if(value?.recognitionDefaultsVersion===5){
    // Version 5 used false for absent switches. Only fresh accounts receive
    // the new all-on defaults; preserve existing accounts' saved choices.
    return {...value,balanceLight:value.balanceLight===true,
      recognitionDenoise:value.recognitionDenoise===true,
      recognitionLocalContrast:value.recognitionLocalContrast===true,
      recognitionFillMaskHoles:value.recognitionFillMaskHoles===true,
      recognitionShapeRegularization:value.recognitionShapeRegularization===true,
      recognitionApertures:value.recognitionApertures===true,
      recognitionDefaultsVersion:RECOGNITION_DEFAULTS_VERSION};
  }
  if(value?.recognitionDefaultsVersion===4){
    // Version 4 enabled contour edits by default. Reset those automatic
    // settings once so existing accounts receive the raw-mask default too.
    return {...value,balanceLight:value.balanceLight===true,
      recognitionDenoise:value.recognitionDenoise===true,
      recognitionLocalContrast:value.recognitionLocalContrast===true,
      recognitionFillMaskHoles:false,recognitionShapeRegularization:false,
      recognitionApertures:false,recognitionDefaultsVersion:RECOGNITION_DEFAULTS_VERSION};
  }
  if(value?.recognitionDefaultsVersion>=2){
    // The former automatic mode used legacy/physical candidate discovery.
    // Upgrade that automatic choice once; explicitly selected mask methods stay put.
    return {...value,balanceLight:value.balanceLight===true,
      recognitionDenoise:value.recognitionDenoise===true,
      recognitionLocalContrast:value.recognitionLocalContrast===true,
      candidateDiscovery:value.recognition==='auto'&&
      ['legacy','physical'].includes(value.candidateDiscovery)
      ?'unified':value.candidateDiscovery,recognitionFillMaskHoles:false,
      recognitionShapeRegularization:false,recognitionApertures:false,
      recognitionDefaultsVersion:RECOGNITION_DEFAULTS_VERSION};
  }
  // Recognition semantics changed substantially (new whole-page boxes +
  // MorphGAC defaults). Reset only recognition-related legacy values once so
  // old defaults such as 1200 px, preprocessing-on or chroma-off cannot leak
  // into the new pipeline. Unrelated UI/paper preferences are preserved.
  return {...value,
    recognition:'auto',candidateDiscovery:'unified',recognitionPixels:900,
    balanceLight:false,recognitionDenoise:false,recognitionLocalContrast:false,recognitionChromaEdges:true,
    recognitionFillMaskHoles:false,recognitionShapeRegularization:false,recognitionApertures:false,
    recognitionDefaultsVersion:RECOGNITION_DEFAULTS_VERSION
  };
}
export function loadPreferences(){
  try{return normalizePreferences(migrateStoredPreferences(JSON.parse(localStorage.getItem(KEY)||'{}')));}
  catch{return normalizePreferences(migrateStoredPreferences({}));}
}
export function savePreferences(value){
  const next={...normalizePreferences(value),recognitionDefaultsVersion:RECOGNITION_DEFAULTS_VERSION};
  localStorage.setItem(KEY,JSON.stringify(next));return next;
}
