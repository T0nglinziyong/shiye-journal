import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('automatic A4 corner detection uses the selected physical width/height ratio',()=>{
  const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
  assert.match(app,/suggestPaperCorners\(bitmap,\(\(\)=>\{const \[pw,ph\]=paperDimensions\(\);return pw\/ph;\}\)\(\)\)/);
  assert.doesNotMatch(app,/suggestPaperCorners\(bitmap\)\.catch/);
});
