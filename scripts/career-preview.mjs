// A local review copy. Bundle exactly the shared career controller and card
// deck, so no server or npm installation is needed to try the resulting HTML.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {careerDeck} from '../src/career-deck.mjs';
import {database} from '../src/data.mjs';

const root=new URL('../',import.meta.url);
const read=name=>readFileSync(new URL(name,root),'utf8');
const {build}=createRequire(new URL('mobile/package.json',root))('esbuild');
const common={platform:'browser',format:'esm',target:'chrome100',bundle:true,write:false,charset:'utf8',minify:true};
const deck=careerDeck(database.players);
// Blob workers opened from file:// may not have an IndexedDB origin.
// Only the standalone preview runs the worker's dispatcher in the page.
const dispatcher=read('src/career-worker.mjs').split('self.onmessage=')[0]
 .replace("await (await fetch('/career-cards.json')).json()",()=>JSON.stringify(deck))
 .replace("'arena-legend'","'arena-legend-preview'")
 .replace('async function request(action)','export async function careerRequest(action)');
const entry=await build({...common,entryPoints:['web/career.js'],plugins:[{
 name:'local-worker',setup(ctx){
  ctx.onLoad({filter:/career-client\.js$/},()=>({
   contents:dispatcher,resolveDir:fileURLToPath(new URL('src/',root))
  }));
 }
}]});
const code=entry.outputFiles[0].text.replaceAll('</script','<\\/script');
const html=read('web/career.html')
 .replace(/<link rel="stylesheet" href="\/([^"]+)">/g,(_,name)=>'<style>'+read('web/'+name)+'</style>')
 .replace(/<a href="\/"[^>]*>[^<]+<\/a>/,'<span>单机预览</span>')
 .replace('<script type="module" src="/career.js"></script>',()=>'<script type="module">'+code+'</script>');
mkdirSync(new URL('outputs/',root),{recursive:true});
writeFileSync(new URL('outputs/LeBron-Career.html',root),html);
console.log('outputs/LeBron-Career.html',Buffer.byteLength(html),'bytes');
