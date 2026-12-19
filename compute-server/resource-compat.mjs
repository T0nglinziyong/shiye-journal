import {createHash} from 'node:crypto';

// These files change scheduling and process lifetime, not creative instructions,
// rendering, segmentation weights, or the job package sent by the published app.
const compatiblePaths=new Set([
  'compute-server/resource-pool.mjs',
  'compute-server/job-lane-pool.mjs',
  'compute-server/work-signals.mjs',
  'compute-server/cleanup.mjs',
  'compute-server/matching-profiles.mjs',
  'compute-server/sam-daemon-client.mjs',
  'compute-server/siglip2-daemon-client.mjs',
  'compute-server/test-siglip2-daemon-client.mjs',
  'compute-server/resource-compat.mjs',
  'compute-server/test-resource-compat.mjs',
  'compute-server/worker.mjs',
  'compute-server/journal-feature-cache.mjs',
  'compute-server/journal-disk-cache.mjs',
  'compute-server/match-journal-materials.py',
  'creative-agent/runtime/resources.mjs'
]);
export const computeHotfixPaths=new Set([...compatiblePaths,
  'compute-server/README.md',
  'compute-server/test_match_manual.py',
  'tests/compute-resource-pool.test.js',
  'scripts/sync-compute-release.mjs']);

function entries(manifest){
  if(manifest?.format!=='shiye-creation-resources-v1'||
    !Array.isArray(manifest.files)||!Array.isArray(manifest.fonts)||
    !/^[a-f0-9]{64}$/.test(manifest.version))return null;
  const byPath=new Map();
  for(const item of manifest.files){
    if(typeof item?.path!=='string'||!/^[a-f0-9]{64}$/.test(item.sha256)||
      byPath.has(item.path))return null;
    byPath.set(item.path,item.sha256);
  }
  const hash=createHash('sha256').update(JSON.stringify(manifest.files)).digest('hex');
  return hash===manifest.version?byPath:null;
}

export function compatibleCreativeResources(local,site){
  const localFiles=entries(local),siteFiles=entries(site);
  if(!localFiles||!siteFiles||JSON.stringify(local.fonts)!==JSON.stringify(site.fonts))return false;
  for(const path of new Set([...localFiles.keys(),...siteFiles.keys()])){
    if(localFiles.get(path)!==siteFiles.get(path)&&!compatiblePaths.has(path))return false;
  }
  return true;
}
