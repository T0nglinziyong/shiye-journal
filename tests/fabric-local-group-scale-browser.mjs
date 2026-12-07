import assert from 'node:assert/strict';
import {browserHarness} from './browser-harness.mjs';

const b=await browserHarness('shiye-local-group-scale',
  (process.env.SHIYE_TEST_URL||'http://127.0.0.1:5173')+'/tests/fixtures/fabric-preview.html');
try{
  await b.wait('.upper-canvas');
  const before=await b.evaluate(`(async()=>{
    const {groupSceneLayers}=await import('/src/scene-v2.js');
    const {draft,refresh}=window.__fabricFixture;
    groupSceneLayers(draft,['paper-material','paper-text'],{id:'local-scale-group',allowReorder:true});
    const group=draft.layers.find(node=>node.id==='local-scale-group');
    refresh();
    return {material:group.children.find(node=>node.type==='material').width,
      font:group.children.find(node=>node.type==='text').fontSize,
      positions:group.children.map(node=>[node.x,node.y])};
  })()`);
  await b.evaluate(`window.__fabricFixture.select(['local-scale-group'])`);
  for(let i=0;i<80;i++){
    if(await b.evaluate(`window.__fabricCanvas.getActiveObject()?.sceneID==='local-scale-group'`))break;
    await b.sleep(25);
  }
  const controls=await b.evaluate(`(()=>{const group=window.__fabricCanvas.getActiveObject();
    return {id:group?.sceneID,keys:Object.keys(group?.controls||{}).sort(),locked:[group?.lockScalingX,group?.lockScalingY]};})()`);
  assert.equal(controls.id,'local-scale-group');
  assert.deepEqual(controls.keys,['br','mb','mr']);
  assert.deepEqual(controls.locked,[false,false]);
  await b.evaluate(`(()=>{const canvas=window.__fabricCanvas,group=canvas.getActiveObject();
    group.set({scaleX:1.35,scaleY:1.35});group.setCoords();
    canvas.fire('object:modified',{target:group});})()`);
  const after=await b.evaluate(`(()=>{const group=window.__fabricFixture.draft.layers.find(node=>node.id==='local-scale-group');
    return {material:group.children.find(node=>node.type==='material').width,
      font:group.children.find(node=>node.type==='text').fontSize,
      positions:group.children.map(node=>[node.x,node.y]),frame:group.layoutBox.width};})()`);
  assert.ok(after.material>before.material*1.34,JSON.stringify({before,after}));
  assert.ok(after.font>before.font*1.34,JSON.stringify({before,after}));
  assert.ok(Math.abs(after.positions[0][0]-after.positions[1][0])>
    Math.abs(before.positions[0][0]-before.positions[1][0])*1.34);
  await b.evaluate(`(()=>{const canvas=window.__fabricCanvas,group=canvas.getActiveObject();
    group.set({scaleX:1.2,scaleY:1});group.setCoords();
    canvas.fire('object:modified',{target:group});})()`);
  const stretched=await b.evaluate(`(()=>{const group=window.__fabricFixture.draft.layers.find(node=>node.id==='local-scale-group');
    return {font:group.children.find(node=>node.type==='text').fontSize,
      positions:group.children.map(node=>[node.x,node.y])};})()`);
  assert.equal(stretched.font,after.font,'edge stretch must preserve text size');
  assert.ok(Math.abs(stretched.positions[0][0]-stretched.positions[1][0])>
    Math.abs(after.positions[0][0]-after.positions[1][0])*1.19,
  'edge stretch moves text with the arrangement');
  console.log('PASS: framed material group scales its material, relative positions and text font together');
}finally{await b.close();}
