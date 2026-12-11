import test from 'node:test';
import assert from 'node:assert/strict';
import {materialPreviewGeometry} from '../src/material-preview-geometry.js';

test('a rotated round material keeps its ruler on the visible contour',()=>{
  const outline=[];
  for(let angle=0;angle<360;angle+=2){const rad=angle*Math.PI/180;
    outline.push(120+100*Math.cos(rad),120+100*Math.sin(rad));}
  const bounds={width:240,height:240,x:20,y:20,visibleWidth:200,visibleHeight:200,outline};
  const normal=materialPreviewGeometry(bounds,360,260,0,5,5);
  const rotated=materialPreviewGeometry(bounds,360,260,45,5,5);
  assert.ok(Math.abs(normal.rulerX.width-rotated.rulerX.width)<2);
  assert.ok(Math.abs(rotated.rulerX.width-rotated.rulerY.height)<2);
  assert.ok(Math.abs(rotated.rulerX.left+rotated.rulerX.width/2-180)<1);
  assert.ok(Math.abs(rotated.rulerY.top+rotated.rulerY.height/2-130)<1);
  assert.ok(rotated.rulerX.tick>rotated.rulerX.width/5*.1);
});
