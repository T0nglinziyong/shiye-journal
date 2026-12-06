import test from 'node:test';
import assert from 'node:assert/strict';
import {compareWorksForCatalog,workCatalogTime} from '../src/work-catalog-sort.js';

test('recent creation uses notebook creation, while recent modification uses edits',()=>{
  const older={id:'older',title:'旧手帐',createdAt:'2025-01-01T00:00:00Z',updatedAt:'2026-12-06T00:00:00Z'};
  const newer={id:'newer',title:'新手帐',createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:00:00Z'};
  assert.deepEqual([older,newer].sort((a,b)=>compareWorksForCatalog(a,b,'created-desc')).map(x=>x.id),['newer','older']);
  assert.deepEqual([older,newer].sort((a,b)=>compareWorksForCatalog(a,b,'updated-desc')).map(x=>x.id),['older','newer']);
});

test('legacy creation never falls back to a later modification',()=>{
  const project={id:'legacy',title:'旧手帐',updatedAt:'2026-12-06T00:00:00Z',drafts:[
    {createdAt:'2024-06-01T00:00:00Z'},{createdAt:'2024-01-01T00:00:00Z'}]};
  assert.equal(workCatalogTime(project,'created'),Date.parse('2024-01-01T00:00:00Z'));
  assert.equal(workCatalogTime({id:'unknown',title:'未知',updatedAt:project.updatedAt},'created'),0);
});
