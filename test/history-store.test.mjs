import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHistoryStore } from '../src/history-store.mjs';
import { loadRosters } from '../src/data.mjs';
import { playGame,summarize } from '../src/simulate.mjs';
import { describeHistoryEvent } from '../web/history-ui.js';

const rosters=loadRosters();
const game=await playGame({teams:rosters,seed:711083});
const SID='11111111-2222-4333-8444-555555555555';
const input=(matchIndex=0,playedAt='2026-01-02T10:00:00.000Z')=>({sessionId:SID,matchIndex,playedAt,pair:[0,1],teams:rosters.map((players,i)=>({name:'测试队 '+(i+1),players})),
  config:{mode:'snake',rosterSize:10,teamCount:2,rounds:1,decades:[],seats:[{name:'测试队 1',type:'npc'},{name:'测试队 2',type:'llm',difficulty:'normal',style:'space'}]},result:structuredClone(game)});
async function withDirectory(run){
 const root=mkdtempSync(join(tmpdir(),'nba-history-test-')),dir=join(root,'local-history');
 try{await run(dir,root);}finally{rmSync(root,{recursive:true,force:true});}
}
test('real playGame history persists full detail, paginated summary and restart',async()=>withDirectory(dir=>{
 let store=createHistoryStore({directory:dir});
 const a=store.save(input(0));assert.equal(a.created,true);assert.equal(a.id,SID+'-0');
 assert.equal(a.record.result.history.length,game.history.length);
 assert.deepEqual(summarize(a.record.result),summarize(game));assert.deepEqual(a.record.result.score,game.score);
 assert.deepEqual(a.record.result.decisions,game.decisions);
 assert.deepEqual(a.record.result.history,game.history);
 assert.deepEqual(a.record.result.stats,game.stats);
 assert.deepEqual(a.record.result.quarters,game.quarters);
 const b=store.save(input(1,'2026-01-03T09:00:00.000Z'));assert.equal(b.created,true);
 const c=store.save(input(2,'2026-01-02T09:00:00.000Z'));assert.equal(c.created,true);
 assert.equal(readdirSync(dir).length,3);
 store=createHistoryStore({directory:dir});
 assert.deepEqual(store.get(a.id),a.record);
 const first=store.list({offset:0,limit:2});
 assert.deepEqual(first.items.map(x=>x.id),[b.id,a.id]);assert.equal(first.total,3);assert.equal(first.skipped,0);
 assert.equal(first.items[0].teams[0].name,'测试队 1');assert.ok(!('result' in first.items[0]));
 assert.deepEqual(store.list({offset:2,limit:2}).items.map(x=>x.id),[c.id]);
 assert.deepEqual(store.list({offset:3,limit:2}).items,[]);
 assert.deepEqual(store.list({offset:0,limit:2}),first);
}));
test('history preserves optional pass, double-team and switch details alongside old events',async()=>withDirectory(dir=>{
 const x=input(),plans=x.result.decisions[0].plans;
 const [handler,receiver,entryHandler]=plans[1].lineup,[def,helper]=plans[0].lineup;
 Object.assign(plans[0],{defense:'double',doubleTarget:handler});
 plans[1].defense='switchAll';
 const shot={event:'shot',p:receiver,def,subtype:'勾手',made:true,points:2,handler,receiver,
  doubleTarget:handler,helper,leftOpen:receiver,passRoute:'低位喂球',passRisk:0.0234,expectedReturn:1.234};
 const turnover={event:'to',p:def,receiver:helper,passRoute:'横传',switchFrom:handler,switchTo:receiver,
  passRisk:0.0456,expectedReturn:0.987};
 const relay={...shot,entryHandler,entryRoute:'弧顶传球',entryRisk:0.0123};
 const failedRelay={event:'to',p:handler,handler,receiver,entryHandler,entryRoute:'弧顶传球',entryRisk:0.0123,
  doubleTarget:handler,helper,leftOpen:receiver,passRoute:'低位喂球'};
 const old={event:'to',p:def,reason:'传球路线被破坏'};
 const h=x.result.history.findIndex(row=>row.events?.length);
 x.result.history[h].events=[shot,turnover,{...old,helper:{raw:'hidden'},internalRatings:[93]},relay,failedRelay];
 const {id}=createHistoryStore({directory:dir}).save(x);
 const saved=createHistoryStore({directory:dir}).get(id);
 assert.equal(saved.schemaVersion,1);
 assert.deepEqual(saved.result.decisions[0].plans,plans);
 const events=saved.result.history[h].events;
 assert.deepEqual(events,[shot,turnover,old,relay,failedRelay]);
 const names=new Map([[handler,'控卫'],[receiver,'中锋'],[entryHandler,'分卫'],[def,'侧翼'],[helper,'大前锋']]);
 const lines=events.map(e=>describeHistoryEvent(e,id=>names.get(id)));
 assert.match(lines[0],/大前锋 上前包夹 控卫.*漏出 中锋.*低位喂球.*中锋 勾手/);
 assert.match(lines[1],/控卫 与 中锋 换防.*横传.*传球目标 大前锋.*侧翼 失误/);
 assert.equal(lines[2],'侧翼 失误 · 传球路线被破坏');
 assert.match(lines[3],/分卫 传给 控卫（弧顶传球）.*大前锋 上前包夹 控卫.*控卫 再传给 中锋（低位喂球）/);
 assert.match(lines[4],/分卫 传给 控卫（弧顶传球）.*控卫 尝试再传给 中锋（低位喂球）.*控卫 失误/);
 assert.doesNotMatch(lines.join(' '),/0\.0123|0\.0234|1\.234|0\.0456|0\.987|undefined/);
}));

test('existing stable history ID never replaced; invalid and duplicate saves do not add files',async()=>withDirectory(dir=>{
 const store=createHistoryStore({directory:dir});
 const a=store.save(input());
 const changed=input();changed.teams[0].name='not persisted';
 const before=readFileSync(join(dir,a.id+'.json'),'utf8');
 const b=store.save(changed);assert.equal(b.created,false);assert.deepEqual(b.record,a.record);
 assert.equal(readFileSync(join(dir,a.id+'.json'),'utf8'),before);
 assert.equal(readdirSync(dir).length,1);
 const bad=input(1);bad.result.score[0]++;assert.throws(()=>store.save(bad));
 assert.throws(()=>store.save({...input(2),sessionId:'../../escape'}));
 assert.throws(()=>store.save({...input(2),playedAt:'no date'}));
 assert.equal(readdirSync(dir).length,1);
}));
test('secrets, full rosters, model prompts and unknown nested data are not persisted',async()=>withDirectory(dir=>{
 const x=input();
 x.config.apiKey='SECRET_MARKER';x.config.models={key:'SECRET_MARKER'};
 x.config.seats[1].model={token:'SECRET_MARKER'};
 x.config.seats[1].prompt='SECRET_MARKER';
 x.teams[0].players[0]={...x.teams[0].players[0],private:'SECRET_MARKER'};
 x.result.rawPrompt='SECRET_MARKER';
 x.result.decisions[0].sentPrompt='SECRET_MARKER';
 x.result.decisions[0].plans[0].internal={secret:'SECRET_MARKER'};
 x.result.decisions[0].plans[0].playerTactics={[rosters[0][0].n]:{role:'balanced',usage:'normal',secret:'SECRET_MARKER'}};
 x.result.history[0].secret='SECRET_MARKER';
 x.result.history.find(h=>h.events?.length).events[0].raw={prompt:'SECRET_MARKER'};
 const store=createHistoryStore({directory:dir}),a=store.save(x),raw=readFileSync(join(dir,a.id+'.json'),'utf8');
 assert.ok(!raw.includes('SECRET_MARKER'));
 assert.ok(!('r' in a.record.teams[0].players[0]));assert.ok(!('d' in a.record.teams[0].players[0]));
 assert.deepEqual(a.record.result.decisions[0].plans[0].playerTactics[rosters[0][0].n],{role:'balanced',usage:'normal'});
}));
test('invalid IDs, corrupt and unknown-version files are isolated without deleting or following symlinks',async t=>withDirectory((dir,root)=>{
 const store=createHistoryStore({directory:dir}),a=store.save(input());
 const corruptedId=SID+'-4',futureId=SID+'-5',copiedWrongId=SID+'-6';
 writeFileSync(join(dir,corruptedId+'.json'),'{broken');
 writeFileSync(join(dir,futureId+'.json'),JSON.stringify({...a.record,id:futureId,schemaVersion:999}));
 writeFileSync(join(dir,copiedWrongId+'.json'),JSON.stringify(a.record));
 let linked=false;const linkId=SID+'-8';
 try{symlinkSync(join(dir,a.id+'.json'),join(dir,linkId+'.json'),'file');linked=true;}catch(e){if(!['EPERM','ENOSYS','EACCES'].includes(e.code))throw e;t.diagnostic('OS prevented symlink creation');}
 let result=store.list();
 assert.equal(result.total,1);assert.equal(result.skipped,3+(linked?1:0));assert.equal(store.get(corruptedId),null);
 assert.equal(store.get(futureId),null);
 if(linked){assert.equal(store.get(linkId),null);assert.throws(()=>store.save(input(8)));}
 assert.throws(()=>store.get('../data/players.json'));assert.throws(()=>store.get('/'+a.id));assert.throws(()=>store.list({limit:0}));assert.throws(()=>store.list({offset:-1}));
 assert.throws(()=>store.save(input(4)));assert.equal(readFileSync(join(dir,corruptedId+'.json'),'utf8'),'{broken');
 assert.deepEqual(result.items.map(x=>x.id),[a.id]);
 // Changing a previously cached record must not return old data afterwards.
 writeFileSync(join(dir,a.id+'.json'),'invalid now');
 result=store.list();assert.equal(result.total,0);assert.equal(result.skipped,4+(linked?1:0));
 if(linked){const rootLink=join(root,'alias');symlinkSync(dir,rootLink,'dir');assert.throws(()=>createHistoryStore({directory:rootLink}));}
}));
