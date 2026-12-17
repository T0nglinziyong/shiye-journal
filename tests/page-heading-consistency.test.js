import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const load=name=>readFile(new URL('../src/'+name,import.meta.url),'utf8');

test('materials use compact navigation, notebooks lead with covers and matching retains its heading',async()=>{
 const [react,css]=await Promise.all([
   load('react-routes.jsx'),load('page-heading.css')
 ]);
 assert.match(react,/view-head unified-page-heading/);
 assert.match(react,/unified-heading-copy/);
 assert.match(react,/FROM YOUR DESK TO YOUR PAGES/);
 assert.match(react,/<LibraryHeader browser=\{browser\}/);
 const shelf=react.slice(react.indexOf('export function WorksPage('),react.indexOf('const sortAscending='));
 assert.match(shelf,/<header className="shelf-head">[\s\S]*?id="work-create"[\s\S]*?list.length/);
 assert.doesNotMatch(shelf,/<h1>/);
 assert.match(shelf,/work-book-gallery/);
 assert.doesNotMatch(shelf,/MaterialTopbar|CatalogControls|ReactSelectionTray|work-search/);
 assert.match(react,/<h1>素材搭配<\/h1>/);
 assert.match(css,/\.unified-page-heading \.unified-heading-copy h1/);
 assert.match(css,/--shiye-heading-title-size:32px/);
 assert.match(css,/@media \(max-width:699px\)/);
 assert.match(css,/--shiye-heading-title-size:27px/);
});
test('series detail, import and settings share typography without replacing mobile layout',async()=>{
 const [react,css,responsive]=await Promise.all([
   load('react-routes.jsx'),load('page-heading.css'),load('responsive.css')
 ]);
 assert.match(react,/series-contents[\s\S]*?\{header\}/);
 assert.match(css,/\.series-heading \.series-copy h1/);
 assert.match(css,/\.import-review > h1/);
 assert.match(css,/\.settings-page > h1/);
 assert.match(responsive,/@media\s*\(max-width:699px\)/);
});
