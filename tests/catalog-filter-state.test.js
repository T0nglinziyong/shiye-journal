import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeStatusFilter,toggleCatalogFilter} from '../src/catalog-filter-state.js';

test('status choices exclude opposite values but keep independent facets',()=>{
  assert.equal(toggleCatalogFilter('all','used',{status:true}),'used');
  assert.equal(toggleCatalogFilter('used','unused',{status:true}),'unused');
  assert.equal(toggleCatalogFilter('unused','ready',{status:true}),'unused|ready');
  assert.equal(toggleCatalogFilter('unused|ready','pendingReview',{status:true}),'unused|pendingReview');
  assert.equal(toggleCatalogFilter('used|inStock','outOfStock',{status:true}),'used|outOfStock');
  assert.equal(toggleCatalogFilter('outOfStock','inStock',{status:true}),'inStock');
  assert.equal(toggleCatalogFilter('unused|pendingReview','all',{status:true}),'all');
  assert.equal(normalizeStatusFilter('ready|pendingReview|used|unused|inside|outside'),
    'pendingReview|unused|outside');
  assert.equal(toggleCatalogFilter('all','sticker'),'sticker');
  assert.equal(toggleCatalogFilter('sticker','photo'),'sticker|photo');
});
