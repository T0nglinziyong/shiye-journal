import test from 'node:test';
import assert from 'node:assert/strict';
import {materialSources,fileURL,downloadMaterial,readSelection} from '../src/material-files.js';

test('material links distinguish file URLs from social and marketplace shares',()=>{
  assert.equal(fileURL('图片 https://example.org/x.png?token=123 分享').search,'?token=123');
  for(const host of ['xhslink.com','www.xiaohongshu.com','e.tb.cn','item.taobao.com','detail.tmall.com'])
    assert.throws(()=>fileURL('链接 https://'+host+'/item'),/保存/);
  for(const url of ['file:///private','javascript:alert(1)','http://local/','https://user:pass@example.com'])assert.throws(()=>fileURL(url));
});

test('direct file reads omit credentials and reject HTML instead of importing a page',async t=>{
  const signal=new AbortController().signal;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');
    return new Response('test',{headers:{'Content-Type':url.pathname.endsWith('pdf')?'application/pdf':'text/html'}});
  });
  assert.equal((await downloadMaterial('https://example.org/file.pdf',signal)).type,'application/pdf');
  await assert.rejects(downloadMaterial('https://example.org/item',signal),/无法读取/);
});

test('archive or image errors do not submit a partial batch',async()=>{
  await assert.rejects(materialSources([new File(['text'],'unknown.txt')]),/未找到/);
  const src=await materialSources([new File(['not an image'],'bad.png')]);
  await assert.rejects(readSelection(src.items,new AbortController().signal,()=>{}),/图片格式/);
  await src.close();
  await assert.rejects(readSelection([{bytes:67_108_865}],new AbortController().signal,()=>{}),/64 MB/);
});
