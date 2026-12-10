import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {compatibleCreativeResources,computeHotfixPaths} from './resource-compat.mjs';

const hash=value=>createHash('sha256').update(value).digest('hex');
function manifest(entries){
  const files=Object.entries(entries).sort(([a],[b])=>a.localeCompare(b))
    .map(([path,value])=>({path,sha256:hash(value)}));
  return {format:'shiye-creation-resources-v1',version:hash(JSON.stringify(files)),
    fonts:[{family:'test',version:'one'}],files};
}

test('published creative jobs accept only scheduling-file changes',()=>{
  const site=manifest({'src/scene.js':'scene',
    'compute-server/worker.mjs':'old worker',
    'creative-agent/runtime/resources.mjs':'old check'});
  const compatible=manifest({'src/scene.js':'scene',
    'compute-server/worker.mjs':'new worker',
    'creative-agent/runtime/resources.mjs':'new check',
    'compute-server/resource-compat.mjs':'check'});
  assert.equal(compatibleCreativeResources(compatible,site),true);
  assert.equal(compatibleCreativeResources(manifest({'src/scene.js':'new scene',
    'compute-server/worker.mjs':'new worker'}),site),false);
  assert.equal(compatibleCreativeResources({...compatible,version:'0'.repeat(64)},site),false);
  assert.equal(compatibleCreativeResources({...compatible,fonts:[]},site),false);
  assert.equal(computeHotfixPaths.has('compute-server/sam-fast-daemon.py'),false);
  assert.equal(computeHotfixPaths.has('compute-server/sam-daemon-client.mjs'),true);
  assert.equal(computeHotfixPaths.has('compute-server/match-journal-materials.py'),true);
});
