import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PNG} from 'pngjs';
import {detectTapeRepeat} from '../src/tape-repeat-detection.js';

function strip(width,height,colorAt){
  const bytes=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const index=(y*width+x)*4,color=colorAt(x,y);
    bytes.set([...color,255],index);
  }
  return bytes;
}

test('finds an actual repeated tape motif along the long axis',()=>{
  const width=240,height=18,period=40;
  const pixels=strip(width,height,(x,y)=>{
    const phase=x%period;
    return [(phase*53+y*17)%256,(phase*31+y*7)%256,(phase*11+y*23)%256];
  });
  const result=detectTapeRepeat(pixels,width,height);
  assert.ok(result);
  assert.ok(Math.abs(result.periodPx-period)<=1,JSON.stringify(result));
  assert.ok(result.confidence>=.83);
});

test('does not invent a repeat for a uniform strip',()=>{
  const pixels=strip(240,18,()=>[112,170,125]);
  assert.equal(detectTapeRepeat(pixels,240,18),null);
});

test('does not invent a repeat in nonperiodic texture',()=>{
  let seed=87;
  const pixels=strip(240,18,()=>{
    seed=(seed*1664525+1013904223)>>>0;
    return [seed&255,(seed>>>8)&255,(seed>>>16)&255];
  });
  assert.equal(detectTapeRepeat(pixels,240,18),null);
});

test('recognizes the existing sample tape without changing its pixels',()=>{
  const image=PNG.sync.read(readFileSync(new URL('../public/samples/demo-repeat-tape.png',import.meta.url)));
  const result=detectTapeRepeat(image.data,image.width,image.height);
  assert.equal(result?.periodPx,80);
});

test('uses the selected length direction for a vertical strip',()=>{
  const width=18,height=240,period=40;
  const pixels=strip(width,height,(x,y)=>{
    const phase=y%period;
    return [(phase*53+x*17)%256,(phase*31+x*7)%256,(phase*11+x*23)%256];
  });
  assert.equal(detectTapeRepeat(pixels,width,height,'y')?.periodPx,period);
});
