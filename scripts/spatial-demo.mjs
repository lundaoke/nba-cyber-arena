// Build a self-contained court lab with the production engine and court renderer.
// The only build dependency is mobile's locked esbuild (npm ci in mobile).
import {createRequire} from 'node:module';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
const root=new URL('../',import.meta.url);
const {build}=createRequire(new URL('mobile/package.json',root))('esbuild');
const read=path=>readFileSync(new URL(path,root),'utf8');
const {outputFiles}=await build({entryPoints:['web/spatial-lab.js'],write:false,bundle:true,format:'iife',
  platform:'browser',target:'chrome100',charset:'utf8',minify:true});
const source=outputFiles[0].text.replaceAll('</script','<\\/script');
const page=read('web/spatial-lab.html').replace('/* shared */',()=>read('web/styles.css'))
 .replace('/* engine */',()=>source);
mkdirSync(new URL('outputs/',root),{recursive:true});
writeFileSync(new URL('outputs/Spatial-Court.html',root),page);
console.log('outputs/Spatial-Court.html',Buffer.byteLength(page),'bytes');
