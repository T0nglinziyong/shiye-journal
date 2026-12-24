import test from 'node:test';
import assert from 'node:assert/strict';
import {materialSources,readSelection} from '../src/material-files.js';

test('archive or image errors do not submit a partial batch',async()=>{
  await assert.rejects(materialSources([new File(['text'],'unknown.txt')]),/未找到/);
  const src=await materialSources([new File(['not an image'],'bad.png')]);
  await assert.rejects(readSelection(src.items,new AbortController().signal,()=>{}),/图片格式/);
  await src.close();
  await assert.rejects(readSelection([{bytes:67_108_865}],new AbortController().signal,()=>{}),/64 MB/);
});
