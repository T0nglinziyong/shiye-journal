// Diagnostic on ten user-provided photos. One manually chosen source region
// per photo is a functional smoke test, not a full-material recall estimate.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import cvImport from '@techstark/opencv-js';
import {createCanvas,loadImage} from 'canvas';
import {prepareQuickPage,matchQuickTemplates,closeQuickPage} from '../src/quick-local-orb.js';
import {reliableJournalMatch} from '../src/journal-match-policy.js';

const directory=process.env.SHIYE_QUICK_USE_REAL_DIR;
if(!directory)throw Error('SHIYE_QUICK_USE_REAL_DIR is required');
const cv=await cvImport;
const sourceBoxes=[
  [490,210,215,200],[110,100,510,370],[180,165,300,230],[675,5,210,225],
  [810,40,230,240],[390,365,480,320],[440,230,180,180],[220,200,400,550],
  [245,290,170,170],[360,450,150,150]
];
const photos=[];
for(let index=1;index<=10;index++){
  const filename=path.join(directory,`${index}-照片-${index}.jpg`);
  assert.ok(fs.existsSync(filename),`photo ${index} is present`);
  const image=await loadImage(filename),scale=Math.min(1,1400/Math.max(image.width,image.height));
  const width=Math.round(image.width*scale),height=Math.round(image.height*scale),
    canvas=createCanvas(width,height),context=canvas.getContext('2d');
  context.drawImage(image,0,0,width,height);
  photos.push({canvas,context,width,height,scale});
}
for(let index=0;index<10;index++){
  const photo=photos[index],other=photos[(index+1)%10],
    [rawX,rawY,rawW,rawH]=sourceBoxes[index];
  const x=Math.round(rawX*photo.scale),y=Math.round(rawY*photo.scale),
    cropWidth=Math.round(rawW*photo.scale),cropHeight=Math.round(rawH*photo.scale),
    factor=Math.min(1,360/Math.max(cropWidth,cropHeight)),
    width=Math.round(cropWidth*factor),height=Math.round(cropHeight*factor),
    cutout=createCanvas(width,height),context=cutout.getContext('2d');
  context.drawImage(photo.canvas,x,y,cropWidth,cropHeight,0,0,width,height);
  const template={assetId:String(index+1),width,height,pixels:context.getImageData(0,0,width,height).data};
  try{
    prepareQuickPage(cv,{pixels:photo.context.getImageData(0,0,photo.width,photo.height).data,
      width:photo.width,height:photo.height});
    const found=matchQuickTemplates(cv,{templates:[template]}).matches[0];
    assert.ok(found,`photo ${index+1} has a local match`);
    assert.ok(Math.abs(found.polygon[0][0]-x)<8&&Math.abs(found.polygon[0][1]-y)<8,
      `photo ${index+1} location matches the selected source`);
    assert.ok(reliableJournalMatch({...found,localMargin:found.score}),
      `photo ${index+1} has reliable local evidence`);
    closeQuickPage();
    prepareQuickPage(cv,{pixels:other.context.getImageData(0,0,other.width,other.height).data,
      width:other.width,height:other.height});
    const negative=matchQuickTemplates(cv,{templates:[template]}).matches[0];
    assert.ok(!negative||!reliableJournalMatch({...negative,localMargin:negative.score}),
      `photo ${index+1} does not reliably match the next photo`);
    console.log(JSON.stringify({photo:index+1,score:found.score,method:found.matchSource,
      negativeScore:negative?.score||0}));
  }finally{closeQuickPage();}
}
