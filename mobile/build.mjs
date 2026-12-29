import {build} from 'esbuild';
import {readFileSync,writeFileSync,mkdirSync,copyFileSync,rmSync} from 'node:fs';
import {dirname,resolve,join,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildCatalog,buildSessions} from './build-sessions.mjs';
import {database} from '../src/data.mjs';
import {storyDeck} from '../src/story-deck.mjs';
import {careerDeck} from '../src/career-deck.mjs';
import {createLocalAvatars} from '../src/avatars.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const root=resolve(here,'..'),out=join(here,'www');
const read=file=>readFileSync(resolve(root,file),'utf8').replaceAll('\r\n','\n');
const write=(file,text)=>writeFileSync(join(out,file),text);
function replace(source,anchor,code){
  const segments=source.split(anchor);
  if(segments.length!==2)throw Error('Mobile adapter: missing/ambiguous boundary '+anchor);
  return segments.join(code);
}
function before(source,anchor){
  if(!source.includes(anchor))throw Error('Mobile adapter: missing boundary '+anchor);
  return source.slice(0,source.indexOf(anchor));
}
// Do not copy the project tree, user models, personal photos or data-local.
rmSync(out,{recursive:true,force:true});
mkdirSync(join(out,'avatars'),{recursive:true});
copyFileSync(join(root,'LICENSE'),join(out,'license.txt'));
for(const file of ['story.html','story.js','story.css','story-client.js'])copyFileSync(join(root,'web',file),join(out,file));
write('story-cards.json',JSON.stringify(storyDeck(database.players)));
for(const file of ['career.html','career.js','career.css','career-client.js'])copyFileSync(join(root,'web',file),join(out,file));
write('career-cards.json',JSON.stringify(careerDeck(database.players)));
await build({entryPoints:[join(root,'src/career-worker.mjs')],bundle:true,platform:'browser',format:'esm',
 target:'chrome98',outfile:join(out,'story-engine/career-worker.js'),charset:'utf8'});
await build({entryPoints:[join(root,'src/story-worker.mjs')],bundle:true,platform:'browser',format:'esm',
 target:'chrome98',outfile:join(out,'story-engine/story-worker.js'),charset:'utf8'});
const avatars=createLocalAvatars(join(out,'avatars'),database.players,null,join(root,'data/portraits'));
const portraits=Object.create(null);
for(const id of Object.keys(database.players)){
  const {avatarFile}=avatars.info(id),bytes=avatars.read(avatarFile);
  if(bytes){write('avatars/'+avatarFile,bytes);portraits[id]=avatarFile}
}

// Scouting shares position preferences with the engine. Bundle the module
// here so the mobile page needs no independent source tree at runtime.
await build({entryPoints:[join(root,'web/scouting.js')],bundle:true,platform:'browser',format:'esm',
 target:'chrome98',outfile:join(out,'scouting.js'),charset:'utf8'});
for(const file of ['core-ui.js','mvp-ui.js','styles.css','expedition.css','expedition-charts.js','expedition-events.js','history.css','spatial-court.js','sound-ui.js','avatar-ui.js','custom-player-ui.js']){
  copyFileSync(join(root,'web',file),join(out,file));
}
for(const file of ['mobile.css','mobile-ui.js','back-navigation.js','bridge.js','model.js']){
  copyFileSync(join(here,'ui',file),join(out,file));
}
for(const file of ['index.html','expedition.html','story.html','career.html']){
  const compact=['index.html','expedition.html'].includes(file);
  let page=read('web/'+file);
  if(compact)page=replace(page,'initial-scale=1','initial-scale=1, viewport-fit=cover');
  page=replace(page,'</head>',(compact?'<link rel="stylesheet" href="/mobile.css">':'')+'<script type="module" src="/mobile-ui.js"></script></head>');
  if(file==='index.html'){
    page=replace(page,'href="/expedition"','href="/expedition.html"');
    const desktop=page.match(/<section class="panel" id="chatgpt-plan-panel">[\s\S]*?<\/section>/)?.[0];
    if(!desktop)throw Error('Missing desktop provider panel');
    page=replace(page,desktop,read('mobile/ui/model.html')).replace(/<dialog id="plan-welcome"[\s\S]*?<\/dialog>/,'');
  }
  write(file,page);
}
for(const file of ['app.js','expedition.js','history-ui.js']){
  let source=read('web/'+file);
  if(file==='app.js'){
    // Desktop OpenAI account authorization has no mobile token store.
    source=before(source,'let planBusy=')+source.slice(source.lastIndexOf('try{catalog=await api('));
    source=replace(source,'void refreshPlan({models:true});','initModelSettings(api,refreshCustomCatalog);');
    // Finished matches already live in IndexedDB. Don't transfer the full
    // play-by-play back to a backgrounded or finished page every 450ms.
    source=replace(source,'poll=setInterval(refresh,450)',
      "poll=setInterval(()=>{if(!document.hidden&&session?.phase!=='finished')void refresh()},450)");
    source="import { initModelSettings } from './model.js';\n"+source;
  }
  write(file,"import { apiFetch as fetch } from './bridge.js';\n"+source);
}

// Replace only desktop I/O. Game logic, validation, coaching and the expedition
// state machine are bundled directly from the same modules used by Node.
const prompts=Object.fromEntries(['COACH','team-1','team-2','team-3','team-4'].map(n=>[n,read('agents/'+n+'.md')]));
const adapter={
  name:'arena-android',
  setup(ctx){
    ctx.onResolve({filter:/^(node:crypto|arena:portraits)$/},args=>({path:args.path,namespace:'arena'}));
    ctx.onLoad({filter:/.*/,namespace:'arena'},({path})=>({resolveDir:here,contents:
      path==='arena:portraits'?'export default '+JSON.stringify(portraits):read('mobile/runtime/crypto.mjs')}));
    ctx.onLoad({filter:/[\\/]runtime[\\/](sessions|catalog)\.mjs$/},({path})=>({
      resolveDir:dirname(path),contents:basename(path)==='sessions.mjs'?buildSessions():buildCatalog()
    }));
    ctx.onLoad({filter:/[\\/]src[\\/](data|expedition|custom-player|history-store|llm)\.mjs$/},({path})=>{
      const name=basename(path);
      let src=read(path).replace(/import\s*\{[^}]*\}\s*from ['"]node:(fs|path)['"];\n/g,'');
      if(name==='data.mjs'){
        src=replace(src,"const json = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));",
          "import players from '../data/players.json';import rosters from '../data/rosters.json';import seedsData from '../data/seeds.json';"+
          "const json=path=>({'../data/players.json':players,'../data/rosters.json':rosters,'../data/seeds.json':seedsData})[path];");
      }
      if(name==='expedition.mjs'){
        src=replace(src,"const read=name=>JSON.parse(readFileSync(new URL('../data/'+name,import.meta.url),'utf8'));",
          "import teams from '../data/historical-teams.json';import awards from '../data/award-cohorts.json';"+
          "const read=name=>({'historical-teams.json':teams,'award-cohorts.json':awards})[name];");
      }
      if(name==='history-store.mjs')src=before(src,'const pathEqual=');
      if(name==='custom-player.mjs')src=before(src,'const MAX_FILE=');
      if(name==='llm.mjs'){
        src=before(src,'export function readModelConfig(')+src.slice(src.indexOf('export function createLLMAgent('));
        src='const prompts='+JSON.stringify(prompts)+';\n'+src;
        src=replace(src,"readFileSync(new URL('../agents/COACH.md',import.meta.url),'utf8')",'prompts.COACH');
        src=replace(src,"readFileSync(new URL('../agents/'+profile+'.md',import.meta.url),'utf8')",'prompts[profile]');
        src=replace(src,'config.env??process.env','config.env??{}');
        src=replace(src,"Buffer.concat(chunks).toString('utf8')","await new Blob(chunks).text()");
      }
      if(/node:(fs|path)|\b(readFileSync|Buffer|process)\b/.test(src))throw Error('Unexpected Node boundary: '+name);
      return {resolveDir:dirname(path),contents:src};
    });
  }
};
const bundle=await build({
  entryPoints:[join(here,'runtime/worker.mjs')],bundle:true,platform:'browser',format:'iife',
  target:'chrome98',outfile:join(out,'arena-worker.js'),charset:'utf8',metafile:true,plugins:[adapter]
});
for(const item of Object.keys(bundle.metafile.inputs)){
  if(/data-local|config[\\/]models|chatgpt-plan|\.env$/.test(item))throw Error('Unexpected input '+item);
}
console.log('Bundled',Object.keys(database.players).length,'players and',Object.keys(portraits).length,'portraits.');
