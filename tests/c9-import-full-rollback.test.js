import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';

const source=name=>readFile(new URL('../src/'+name,import.meta.url));
const expected={
  'manual-import-recognition.js':'bc83bd2f7e0d572c9fb7c0d3acc724a238385133',
  // Reviewed change: use the first sustained paper edge and antialias model-size A4 warps.
  'perspective.js':'c26acc961d4a5e413b6aafc793558d594800cdec',
  'material-color-restoration.js':'4be602eab1a8d3d1281ba6c455c1ad80055da1c3',
  // Reviewed change: React owns catalog controls, import queue, candidate controls and review menus;
  // recognition and segmentation code remains unchanged.
  'styles.css':'c6b7945ba3ffeb4373dbe38f97bc96dbfd9e5178',
  'responsive.css':'207ce161bab800ed6847e3fd1bff1d0b42622a68',
  // Reviewed change: editable work keeps candidate frames without the redundant full photo;
  // library materials no longer copy sourceRegion; import sheets keep explicit batch/page/item ordering.
  // Recognition and segmentation are unchanged. Imported work and snapshot
  // titles now use the shared readable-name helper before metadata is saved.
  // SAM preview cutouts are resolved against the high-resolution source before
  // this file stores them; the established import transaction stays atomic.
  // Material metadata now records taxonomy v2 and field provenance; image
  // processing, mask bytes, and commit behavior remain unchanged.
  // Reviewed change: a confirmed import records its selected pieces as checked.
  // Keep an explicit user review choice through cloud reclassification.
  // Reviewed rollback: work import again stores only the cutouts explicitly
  // selected for the work. Library matching and inventory updates are a
  // separate flow, so unverified OCR and geometric marks cannot alter it.
  // Reviewed change: an explicit per-material import quantity becomes its
  // initial stock count. Segmentation, masks and atomic writes are unchanged.
  // Reviewed change: prepare final storage bytes in the background and reuse
  // them at commit. The mask format and atomic local batch remain unchanged.
  // Reviewed change: archive the corrected sheet and immutable first stock quantity
  // with each imported material; recognition and segmentation remain unchanged.
  // Reviewed change: mark newly imported materials for cloud-resumable automatic
  // organization in the existing atomic transaction; mask bytes stay unchanged.
  // Newly imported materials stay pending until cloud classification succeeds;
  // the import transaction and stored mask bytes remain unchanged.
  // Reviewed change: material imports now atomically store the selected
  // pieces and their shared intake records. Recognition and masks are unchanged.
  // Reviewed change: a network-resource intake marks only its imported materials
  // non-consumable in the same atomic transaction. Recognition and masks are unchanged.
  // Reviewed change: directly imported full photos skip redundant corrected-sheet
  // storage, and explicit digital material labels default to non-consumable.
  // The existing atomic import transaction and mask storage remain unchanged.
  // Reviewed change: custom backgrounds with zero dimensions keep imported
  // materials unmeasured; positive dimensions still calibrate every cutout.
  // Saved image bytes and the atomic import transaction remain unchanged.
  // Stock metadata now accepts hundredths and defaults new seals to non-consumable.
  // No changes to recognition, mask data or the import transaction.
  'import-save.js':'6fe11adc929d9ecf0e8177493f1cabe1b3c2519c',
  'vision-runtime.js':'3817687ab32df7fb19c308c83902a6b123aabee1'
};
for(const [name,sha] of Object.entries(expected)){
  test('c9 recognition core or approved manual UI version: '+name,async()=>{
    const bytes=await source(name);
    const actual=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    assert.equal(actual,sha);
  });
}
test('research recognizer preserves the explicit classical rollback route',async()=>{
  const [image,paper,refiners,profiles]=await Promise.all([
    'image.js','paper-analysis.js','recognition-refiners.js','recognition-profiles.js'
  ].map(async name=>(await source(name)).toString()));
  assert.match(image,/candidateDiscovery='unified'/);
  assert.match(paper,/if\(candidateDiscovery!=='physical'\)return legacy/);
  assert.match(paper,/visionTask\('boxes-research'/);
  assert.match(refiners,/candidateDiscovery==='unified'/);
  assert.match(refiners,/method:'morphgac'/);
  assert.match(profiles,/\['legacy','原版/);
  assert.match(profiles,/\['unified','统一候选/);
  const raster=(await source('recognition-raster.js')).toString();
  assert.match(raster,/if\(research&&/);
  assert.match(raster,/const image=decode\(bytes,/);
});
test('import page uses stable automatic paper and manual cutout controls',async()=>{
  const app=(await source('app.js')).toString();
  const page=(await source('react-routes.jsx')).toString();
  assert.match(app,/async function switchImportRecord\(index,skipSave=false\)/);
  assert.match(app,/async function previewCorrection\(\)/);
  assert.match(app,/async function applyPaperPreview\(\)/);
  assert.match(app,/async function previewCrop\(\)/);
  assert.match(app,/const plans=manual\?await refineManualBoxes\(regions,previous/);
  assert.match(app,/visionTask\('process-material-boxes'/);
  assert.match(app,/const manualRegion=manualPhysicalRegion\(box,aw,ah\)/);
  assert.match(app,/boxes:\[manualRegion\]/);
  assert.match(app,/if\(!candidate\?\.mask\?\.alpha\?\.length\|\|candidate\.segmentationFailed\)/);
  assert.match(app,/await detectPaperCandidates\(source,b,6/);
  assert.match(app,/async function receiveImportPhotos\(files,\{cameraCorners=\[\],pages=\[\]\}=\{\}\)\{const images=\[\.\.\.files\]\.filter\(f=>f\.type\.startsWith\('image\/'\)\)/);
  assert.match(page,/export function ImportInspectionPage/);
  assert.match(page,/manual-import-box/);
  assert.match(page,/import-confirm-photo/);
});
test('material recognition stays stable while A4 quad logic may evolve independently',async()=>{
  const app=(await source('app.js')).toString();
  const worker=(await source('opencv-worker.js')).toString();
  assert.doesNotMatch(app,/requiresManualPaperConfirmation|onAnalysisRaster|segmentManualOrFallback|installDesktopImageDrop/);
  assert.doesNotMatch(app,/from '\.\/toast\.js'/);
  assert.doesNotMatch(worker,/detectWhitePaperQuad|HoughLinesP/);
  assert.match(worker,/if\(operation==='quad'\)return detectPaperQuadOptimized\(cv,p,own\)/);
  assert.doesNotMatch(worker,/fallbackPaperQuad400|detectPaperQuadMultiScale/);
  assert.match(worker,/if\(operation==='process-material-boxes'\)/);
  assert.match(app,/setTimeout\(\(\)=>el\.classList\.remove\('show'\),3500\)/);
});
