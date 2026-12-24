import {defineConfig} from 'vite';
import {cp} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

export default defineConfig(({mode})=>({
  // The preview files live under /test in the shared static host. Relative
  // assets also work when its custom domain rewrites / to that directory.
  base:process.env.VITE_SHIYE_SITE_MODE==='test'?'./':'/',
  plugins:[{
    // PDF.js resolves named resources at runtime, including CJK character maps.
    // Ship them locally with their licenses, outside the app's startup precache.
    name:'material-pdf-resources',apply:'build',
    async writeBundle({dir}){
      for(const part of ['cmaps','standard_fonts','wasm']){
        await cp(join('node_modules/pdfjs-dist',part),join(dir,'pdf-resources',part),
          {recursive:true,filter:path=>!path.includes('quickjs-eval')});
      }
    }
  },...(['ui-test','browser-test'].includes(mode)?[{
    name:'cloudbase-ui-fixture',enforce:'pre',
    resolveId(source,importer){
      if(source==='./cloud-session.js'&&importer?.includes('/src/'))
        return fileURLToPath(new URL(mode==='ui-test'?'./tests/fixtures/ui-cloud-session.js':'./tests/fixtures/browser-cloud-session.js',import.meta.url));
      if(mode==='browser-test'&&source==='./cloud-auth-ui.js'&&importer?.includes('/src/'))
        return fileURLToPath(new URL('./tests/fixtures/browser-cloud-auth.js',import.meta.url));
    }
  }]:[])],
  // ZIP is loaded by a dynamic import during backup/storage browser checks.
  // Pre-bundle it before Vite serves the page; otherwise first use triggers a
  // full dev-page reload in fresh CI, detaching the browser's CDP target.
  optimizeDeps:mode==='browser-test'?{include:['@zip.js/zip.js']}:undefined,
  // The Happy DOM suite evaluates a single classic entry without ES imports.
  build:{sourcemap:'hidden',rollupOptions:{input:mode==='ui-test'?'index.html':['index.html','tutorial.html']}},
  worker:{
    // The vision worker is intentionally a classic worker so official
    // OpenCV.js can be loaded with importScripts(), while our own recognition
    // modules are lazy-loaded with dynamic import(). Dynamic imports require
    // an ES chunk format even though the worker entry itself stays classic.
    format:'es'
  }
}));
