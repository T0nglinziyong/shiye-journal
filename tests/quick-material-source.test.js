import test from 'node:test';
import assert from 'node:assert/strict';
import {loadQuickMaterialBlob} from '../src/quick-material-source.js';

const image=new Blob(['image'],{type:'image/png'});
test('Quick Use prefers a local material image without a database read',async()=>{
  let remote=0;
  const found=await loadQuickMaterialBlob('material',{
    localBlob:async()=>image,
    previewBlob:async()=>{remote++;return image;},
    originalBlob:async()=>{remote++;return image;}
  });
  assert.equal(found,image);
  assert.equal(remote,0);
});

test('Quick Use reads a database preview when the local cache is empty',async()=>{
  let original=0;
  const found=await loadQuickMaterialBlob('material',{
    localBlob:async()=>null,
    previewBlob:async()=>image,
    originalBlob:async()=>{original++;return image;}
  });
  assert.equal(found,image);
  assert.equal(original,0);
});

test('Quick Use falls back to the original when the preview is unavailable',async()=>{
  const found=await loadQuickMaterialBlob('material',{
    localBlob:async()=>null,
    previewBlob:async()=>{throw Error('no preview');},
    originalBlob:async()=>image
  });
  assert.equal(found,image);
});
