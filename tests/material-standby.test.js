import test from 'node:test';
import assert from 'node:assert/strict';
import {materialOnVisiblePage,standbyMaterialRows} from '../src/material-standby.js';

test('standby shows parked pieces on this page, while unused required sources remain in All',()=>{
 const assets=[{id:'required',title:'必用照片'},{id:'other',title:'其他'}];
 const draft={items:[{id:'parked',assetID:'other',isParked:true}]};
 assert.deepEqual(standbyMaterialRows(draft,assets).map(row=>[row.asset.id,row.item?.id||null]),
  [['other','parked']]);
 draft.items.push({id:'readded',assetID:'required',isParked:false});
 assert.deepEqual(standbyMaterialRows(draft,assets).map(row=>row.asset.id),['other']);
});

test('single-page view lists only pieces intersecting that physical leaf',()=>{
 const draft={pageMode:'spread',canvas:{width:1000,height:700},items:[
  {id:'left',assetID:'a',x:200,y:200,width:100,height:100},
  {id:'right',assetID:'a',x:800,y:200,width:100,height:100,isParked:true},
  {id:'crossing',assetID:'a',x:500,y:200,width:160,height:100,isParked:true}
 ]};
 const assets=[{id:'a',title:'素材'}];
 assert.deepEqual(draft.items.filter(item=>materialOnVisiblePage(draft,item,'left')).map(item=>item.id),
  ['left','crossing']);
 assert.deepEqual(standbyMaterialRows(draft,assets,'right').map(row=>row.item.id),
  ['right','crossing']);
 assert.deepEqual(standbyMaterialRows(draft,assets,'left').map(row=>row.item.id),
  ['crossing']);
});
