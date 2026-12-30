import {resolveTeamCores,validateTeamCores,applyTeamCorePlan} from './src/team-cores.mjs';
import {combinedHistoryList,expeditionHistoryId} from './src/expedition-history.mjs';
import {storyDeck} from './src/story-deck.mjs';
import {careerDeck} from './src/career-deck.mjs';
import {projectedShooter} from './src/shot-profile.mjs';
import {positionOrder} from './src/positions.mjs';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { randomUUID, randomBytes } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createLocalAvatars } from './src/avatars.mjs';
import { database } from './src/data.mjs';
import { playGame, summarize, normalizeSimulation } from './src/simulate.mjs';
import { normalizeRules } from './src/officiating.mjs';
import { ruleCoach, validatePlan } from './src/coach.mjs';
import { createDraft, getDraftView, pickPlayer, countryEligibility } from './src/draft.mjs';
import { generateCustomPlayer, publicCustomPlayer, rollCustomTalent, loadCustomPlayers, saveCustomPlayers } from './src/custom-player.mjs';
import { SKILLS, abilityLevel, abilityDisplay } from './web/scouting.js';
import { createHistoryStore } from './src/history-store.mjs';
import { npcCoach, npcPick } from './src/npc.mjs';
import { playerTraits, synergyCatalog } from './src/traits.mjs';
import { canCallPlays, courtBrain } from './src/playbook.mjs';
import { createExpeditionStore } from './src/expedition-store.mjs';
import { historicalCatalog,historicalMatchups,historicalDuelRosters } from './src/expedition.mjs';
import {reviewMatch} from './src/expedition-scout.mjs';
import { gameMvp,campaignMvp,openingEnergy } from './src/mode-awards.mjs';
import { MODE_STYLES,modeNpcCoach,modeNpcPick,npcTradeAccept } from './src/mode-coaches.mjs';
import {COACH_POOL,coachCard,coachBondsForRoster,createExpeditionCoach} from './src/expedition-coaches.mjs';
import {COACH_ATTRIBUTES,waltonBoostRoster} from './src/coach-attributes.mjs';
import {createAuction,getAuctionView,auctionAction,npcAuctionAction} from './src/auction.mjs';
import {resolveTrade} from './src/trade.mjs';
const assets = new Map([['/core-ui.js','core-ui.js'],['/mvp-ui.js','mvp-ui.js'],['/spatial-court.js','spatial-court.js'],['/expedition-charts.js','expedition-charts.js'],['/expedition-events.js','expedition-events.js'],['/','index.html'],['/index.html','index.html'],['/styles.css','styles.css'],['/app.js','app.js'],['/avatar-ui.js','avatar-ui.js'],['/scouting.js','scouting.js'],['/sound-ui.js','sound-ui.js'],['/custom-player-ui.js','custom-player-ui.js'],['/history-ui.js','history-ui.js'],['/history.css','history.css'],['/expedition','expedition.html'],['/expedition.html','expedition.html'],['/expedition.js','expedition.js'],['/expedition.css','expedition.css']]);
for(const file of ['story.html','story.js','story.css','story-client.js'])assets.set('/'+file,file);
for(const file of ['career.html','career.js','career.css','career-client.js'])assets.set('/'+file,file);
for(const name of ['career-season','career-growth','career-competition','career-league','career-rosters',
 'story-rosters','story-rosters-classics','story-rosters-2026'])
 assets.set('/story-engine/'+name+'.mjs','../src/'+name+'.mjs');
assets.set('/story-engine/career-worker.js','../src/career-worker.mjs');
// Only the public simulation modules needed by the offline story worker.
for(const name of ['story-season','mode-awards','core-tactics','coach','positions','simulate','energy','engine','traits','playbook','execution','passing','defense-response',
 'officiating','shot-profile','floor-balance','spatial','spatial-motion','spatial-post','spatial-reads','spatial-geometry','spatial-scenario'])
 assets.set('/story-engine/'+name+'.mjs','../src/'+name+'.mjs');
assets.set('/story-engine/story-worker.js','../src/story-worker.mjs');
assets.set('/src/positions.mjs','../src/positions.mjs');
const mime = {'html':'text/html; charset=utf-8','css':'text/css; charset=utf-8','js':'text/javascript; charset=utf-8','mjs':'text/javascript; charset=utf-8'};
const difficulties = new Set(['easy','normal','hard']);
const MAX_SESSIONS=32, MAX_BODY=128*1024;
const err=(message,status=400)=>Object.assign(new Error(message),{status});
const explainError=e=>({
 ENOENT:'本地授权存储不可用，请检查用户目录权限。',
 EACCES:'本地授权存储无权限，请检查用户目录权限。',
 EPERM:'本地授权存储无权限，请检查用户目录权限。',
 subscription_sharing_usage_limit_exceeded:'ChatGPT 订阅使用额度已达上限，请在 ChatGPT 设置 → Usage 检查额度。',
 subscription_sharing_user_not_eligible:'当前账号不具备订阅授权资格，请检查 Plus / Pro 权限。',
 subscription_sharing_usage_unavailable:'ChatGPT 订阅暂不可用，请稍后重试。',
 reauthorization_required:'ChatGPT 登录已过期，请重新授权。',
 consent_required:'未允许使用 ChatGPT 订阅额度，请重新授权。',
 not_connected:'ChatGPT 订阅尚未连接。',
 request_aborted:'模型请求已取消。',
 access_denied:'未授予 ChatGPT 权限，仍可使用 NPC。',
 invalid_state:'授权回调校验失败，请重新发起授权。',
 expired_attempt:'授权已经超时，请重新登录。'
}[e.code]??e.message??'服务器错误');
function modelConfig() {
 const location = new URL('./config/models.json', import.meta.url);
 if(!existsSync(location)) return {};
 const parsed=JSON.parse(readFileSync(location,'utf8'));
 return Array.isArray(parsed.seats)?Object.fromEntries(parsed.seats.map((x,i)=>[x.profile??'model-'+(i+1),x])):parsed.models??parsed;
}
function catalogItem(p) {
 p={...projectedShooter(p),pos:positionOrder(p)};
 const abilityGrades=Object.fromEntries(SKILLS.map(x=>[x.id,abilityDisplay(x.get(p)).label]));
 if(p.custom)return {...publicCustomPlayer(p,{includeValueScore:true}),abilityGrades,playmaker:canCallPlays(p),courtBrain:courtBrain(p),traits:playerTraits(p),countryEligible:countryEligibility(p)};
 return {id:p.n,n:p.n,canonicalId:p.canonicalId??p.n,portraitId:p.portraitId??null,playmaker:canCallPlays(p),courtBrain:courtBrain(p),traits:playerTraits(p),cn:p.cn,fullName:p.fullName??p.n,season:p.season,ageAtEvent:p.ageAtEvent??null,ratingNotice:p.ratingNotice??null,sourceSeason:p.sourceSeason??null,decade:p.decade??Math.floor(Number(p.yearEnd??p.season?.slice(0,4))/10)*10,basketballCountry:p.basketballCountry??null,nationalities:p.nationalities??[],birthCountry:p.birthCountry??null,countryBasis:p.countryBasis??null,countryEligible:countryEligibility(p),role:p.role??[...p.pos].map(i=>['控卫','分卫','小前锋','大前锋','中锋'][i]).join(' / '),nickname:p.nickname??p.nicknames??'',valueScore:p.valueScore??null,profile:p.profile??null,appearance:p.appearance??null,categories:p.categories??[],yearStart:p.yearStart,yearEnd:p.yearEnd,pos:p.pos,abilityGrades,abilityLevels:Object.fromEntries(SKILLS.map(x=>[x.id,abilityLevel(x.get(p)).id]))};
}
function publicDraft(d){return {...d,available:d.available.map(catalogItem),remainingPool:d.remainingPool?.map(catalogItem)??[]};}
function humanCoachView(v){return {...v,ownRoster:v.ownRoster.map(catalogItem),opponentRoster:v.opponentRoster.map(catalogItem)};}

function asPlayer(p,pool){return typeof p==='string'?pool[p]:p?.player??pool[p?.id]??pool[p?.n]??p}
function normalizeConfig(input, models, fixedRoster=false) {
 const {teamCount,rosterSize,mode='snake',budget,decades=[],groupCounts,rounds=1,seriesBestOf=0,pauseBetween=true,draftSeconds=0}=input;
 if(!Number.isInteger(teamCount)||teamCount<2||teamCount>4)throw err('参赛队伍必须为 2–4 支');
 if(!Number.isInteger(rosterSize)||rosterSize<5||rosterSize>12)throw err('每队人数必须为 5–12 人');
 if(!Number.isInteger(rounds)||rounds<1||rounds>3)throw err('每对球队交锋次数必须为 1–3');
 if(![0,3,5,7].includes(seriesBestOf)||seriesBestOf&&teamCount!==2)throw err('系列赛仅支持两队三/五/七场制');
 if(typeof pauseBetween!=='boolean'||![0,15,30,60].includes(draftSeconds))throw err('暂停或限时选秀参数无效');
 if(seriesBestOf&&input.conquest===true)throw err('系列赛固定阵容，不支持夺将');
 if(!['snake','alternate','grouped','budget','auction'].includes(mode))throw err('未知选秀模式');
 if(['budget','auction'].includes(mode)&&(!Number.isFinite(budget)||budget<=0||budget*2%1!==0||budget>10*rosterSize))throw err('球队预算应为 0.5 的倍数，且不得超过人数×10');
 const eraValid=x=>Number.isInteger(x)&&x>=1940&&x<=2030&&x%10===0;
 if(!Array.isArray(decades)||decades.some(x=>!eraValid(x)))throw err('年代非法');
 if(!Array.isArray(input.seats)||input.seats.length!==teamCount)throw err('必须配置每支队伍');
 const seats=input.seats.map((seat,i)=>{
  if(!seat||!['human','npc','llm'].includes(seat.type))throw err('无效教练类型');
  const difficulty=seat.difficulty??'normal';
  if(!difficulties.has(difficulty))throw err('无效 NPC 难度');
  if(seat.type==='llm'&&(!seat.model||!Object.hasOwn(models,seat.model)))throw err('模型未在本机配置');
  const coachModel=seat.coachModel??undefined,coachDifficulty=seat.coachDifficulty??'normal',coachId=seat.coachId??undefined,coachFocus=seat.coachFocus??null;
  if(coachModel!==undefined&&(seat.type!=='human'||typeof coachModel!=='string'||!Object.hasOwn(models,coachModel)))throw err('主教练模型未在本机配置');
  if(!difficulties.has(coachDifficulty))throw err('无效主教练难度');
  if(coachId!==undefined&&(!(seat.type==='human'||fixedRoster&&seat.type==='npc')||coachModel!==undefined||!COACH_POOL.some(c=>c.id===coachId&&c.id!=='grandma')))throw err('无效历史主教练');
  if(coachFocus!==null&&(seat.type!=='human'||!COACH_ATTRIBUTES.some(a=>a.id===coachFocus)))throw err('无效教练机动强化方向');
  const countryPool=seat.countryPool??'all';if(!['all','usa','international'].includes(countryPool))throw err('球员池非法');
  return {countryPool,name:String(seat.name||'第'+(i+1)+'队').slice(0,30),type:seat.type,difficulty,model:seat.type==='llm'?seat.model:undefined,...(seat.type==='human'?{coachModel,coachDifficulty,coachId,coachFocus}:fixedRoster&&seat.type==='npc'&&coachId?{coachId}:{}),style:MODE_STYLES.includes(seat.style)?seat.style:'balanced',era:countryPool==='international'?null:eraValid(seat.era)?seat.era:null};
 });
 if(input.conquest===true&&seats.some(x=>x.countryPool!=='all'))throw err('国籍限定阵容不支持跨队夺将');
 if(mode==='auction'&&(decades.length||seats.some(x=>x.era||x.countryPool!=='all')||input.conquest===true))throw err('拍卖选秀暂只支持不限制年代或国籍的全球池，且不支持夺将');
 return {teamCount,rosterSize,rounds,seriesBestOf,pauseBetween,draftSeconds,mode,budget:['budget','auction'].includes(mode)?budget:undefined,decades,groupCounts,seats,conquest:input.conquest===true,rules:normalizeRules(input.rules),simulation:normalizeSimulation(input.simulation)};
}
export function createArenaServer({pool=database.players,models=modelConfig(),planFactory,customPlayerFile=null,historyDirectory=null,expeditionDirectory=null,avatarDir,avatarOverrideDir=fileURLToPath(new URL('./web/custom-avatars/',import.meta.url))}={}) {
 models={...models};
 let planRuntime,planInit,authNotice=null,authPending=false,authExpires=0;
 const sessions=new Map(),stockPool={...pool},talentRolls=new Map();
 let expeditionStore=null;
 try{expeditionStore=createExpeditionStore({directory:expeditionDirectory,stock:stockPool})}catch{}
 let historyStore=null,historyError=null;
 if(historyDirectory){try{historyStore=createHistoryStore({directory:historyDirectory})}catch{historyError='本地历史目录无法打开，现有战绩未修改；请检查目录权限后重启。'}}
 let customPlayers={},customStoreError=null,items,avatars;
 if(customPlayerFile){try{customPlayers=loadCustomPlayers(customPlayerFile);if(Object.keys(customPlayers).some(id=>Object.hasOwn(stockPool,id)))throw Error('duplicate ID')}catch{customPlayers={};customStoreError='自定义球员存档读取失败，已保留原文件；请检查本地存档后重启。';}}
 function rebuildCatalog(){
  pool={...stockPool,...customPlayers};items=Object.values(pool).map(catalogItem);
  avatars=avatarDir?createLocalAvatars(avatarDir,pool):createLocalAvatars(avatarOverrideDir,pool,fileURLToPath(new URL('./web/avatars/',import.meta.url)),fileURLToPath(new URL('./data/portraits/',import.meta.url)));
 }
 rebuildCatalog();
 const customEnabled=()=>!!customPlayerFile&&!customStoreError;
 function checkCustomEdit(){
  if(!customEnabled())throw err(customStoreError??'本地自定义存档未开启',409);
  if([...sessions.values()].some(s=>!s.cancelled&&!['finished','error'].includes(s.phase)))throw err('请先结束当前赛事再修改球员库',409);
 }
 function saveCustom(next){
  try{saveCustomPlayers(customPlayerFile,next)}catch{throw err('本地自定义球员保存失败，未改变原数据',500)}
  customPlayers=next;rebuildCatalog();
 }
 function purgeRolls(){
  const now=Date.now();for(const [id,roll] of talentRolls)if(roll.expiresAt<=now)talentRolls.delete(id);
  while(talentRolls.size>=64)talentRolls.delete(talentRolls.keys().next().value);
 }

 const planModelIds=new Set();
 const resetPlanModels=()=>{for(const id of planModelIds)delete models[id];planModelIds.clear()};
 const modelFor=(s,i)=>({...s.modelConfigs[s.config.seats[i].coachModel??s.config.seats[i].model],profile:'team-'+(i+1),coachStyle:s.config.seats[i].style,coachFocus:s.config.seats[i].coachFocus,signal:s.abort.signal});
 const setPlanModels=async runtime=>{
  const profileId=(await runtime.getSession())?.id;
  const entries=await runtime.listModels({profileId});if(!Array.isArray(entries))throw err('无法读取订阅可用模型');
  resetPlanModels();
  for(const m of entries){const slug=typeof m==='string'?m:m.slug??m.id;if(!slug||typeof slug!=='string')continue;
   const id='chatgpt-plan:'+slug;
   const label=typeof m==='string'?m:m.display_name??m.displayName??m.name??m.label??slug;
   models[id]={provider:'chatgpt-plan',model:slug,label:'ChatGPT 订阅 · '+label,planClient:{streamResponse:args=>runtime.streamResponse({...args,profileId})},timeoutMs:120000,retries:1};planModelIds.add(id);
  }
 };
 const activePlanGames=()=>[...sessions.values()].some(s=>!s.cancelled&&s.phase!=='finished'&&s.phase!=='error'&&(s.config.seats.some(x=>s.modelConfigs[x.coachModel??x.model]?.provider==='chatgpt-plan')||s.expansion?.seats?.some(x=>models[x.coachModel??x.model]?.provider==='chatgpt-plan')));
 const requireNoPlanGame=()=>{if(activePlanGames())throw err('请先结束正在使用 ChatGPT 订阅的赛事',409)};
 async function getPlan(req){
  if(planRuntime)return planRuntime;
  if(!planInit)planInit=(async()=>{
   const port=server.address()?.port;if(!port)throw err('服务未启动');
   const factory=planFactory??(await import('./src/chatgpt-plan.mjs')).createChatGPTPlan;
   planRuntime=await factory({redirectUri:'http://127.0.0.1:'+port+'/auth/callback',...(process.env.NBA_CHATGPT_STORAGE_DIR?{storageDir:process.env.NBA_CHATGPT_STORAGE_DIR}:{})});
   return planRuntime;
  })().finally(()=>{planInit=null});
  return planInit;
 }
 const publicSession=async runtime=>{
   if(authPending&&authExpires<=Date.now())authPending=false;
   const x=await runtime.getSession();
   return {connected:x?.connected===true,sharing:x?.sharing===true,email:x?.email??x?.identity?.email??null,profileId:x?.profileId??x?.id??null,notice:authNotice,pending:authPending};
 };

 function baseDraftView(s){return s.config.mode==='auction'?getAuctionView(s.draft):getDraftView(s.draft)}
 function draftView(s) {
  if(s.historical)return {mode:'historical',teamCount:2,rosterSize:s.config.rosterSize,teams:s.historical.ids,available:[],remainingPool:[],remainingBudgets:[null,null],complete:true,currentTeam:null,cursor:s.historical.ids.flat().length};
  return s.expandedTeams?{...baseDraftView(s),teams:s.expandedTeams,countryPools:s.expandedTeams.map(()=> 'all'),remainingBudgets:s.expandedTeams.map(()=>null),available:[],complete:true,currentTeam:null}:baseDraftView(s);
 }
 function coreRoster(s,i){return (s.currentTeams?.[i]??draftView(s).teams[i]??[]).map(id=>s.playerPool[id]).filter(Boolean)}
 function coreView(s,i){return resolveTeamCores(coreRoster(s,i),s.coreConfigs?.[i]??null)}
 function view(s) {
  const seriesWins=s.config.seriesBestOf?[0,1].map(side=>s.matches.filter(m=>m.pair[m.result.winner]===side).length):null;
  const winner=seriesWins?.findIndex(w=>w>=Math.ceil(s.config.seriesBestOf/2));
  return {id:s.id,config:s.config,teamCores:s.config.seats.map((_,i)=>coreView(s,i)),coachCards:s.config.seats.map((seat,i)=>seat.coachId?{...coachCard(seat.coachId,seat.coachFocus??null),rosterBonds:coachBondsForRoster(seat.coachId,(s.currentTeams?.[i]??draftView(s).teams[i]??[]).map(id=>s.playerPool[id]).filter(Boolean))}:null),phase:s.phase,draftDeadline:s.draftDeadline??null,rosterCards:s.historical?Object.values(s.playerPool).map(p=>({...catalogItem(p),...avatars.info(p.portraitId??p.n)})):null,series:seriesWins?{wins:seriesWins,target:Math.ceil(s.config.seriesBestOf/2),winner:winner>=0?winner:null,mvp:winner>=0?campaignMvp(s.matches,winner):null}:null,botBusy:s.botBusy,error:s.error??null,draft:publicDraft(draftView(s)),expansion:s.expansion?{...s.expansion,resolve:undefined}:null,expansionHistory:s.expansionHistory??[],matches:s.matches,live:s.live??null,currentTeams:s.currentTeams??null,trades:s.trades??[],conquest:s.conquest?{id:s.conquest.id,winner:s.conquest.winner,loser:s.conquest.loser,stage:s.conquest.stage,options:s.conquest.options,stealId:s.conquest.stealId,releaseId:s.conquest.releaseId}:null,transfers:s.transfers,standings:standings(s),pending:[...s.requests.values()].map(({id,team,view,defaultPlan})=>({id,team,view:humanCoachView(view),defaultPlan}))};
 }
 function clearDraftTimer(s){if(s.draftTimer)clearTimeout(s.draftTimer);s.draftTimer=null;s.draftDeadline=null}
 function armDraftTimer(s){
  clearDraftTimer(s);if(!s.config.draftSeconds||s.cancelled||s.phase!=='draft'||s.error)return;const v=baseDraftView(s),seat=s.config.seats[v.currentTeam];if(v.complete||seat?.type!=='human')return;
  s.draftDeadline=Date.now()+s.config.draftSeconds*1000;const stamp=s.draftDeadline,revision=v.auction?.revision??v.cursor;
  s.draftTimer=setTimeout(()=>{if(s.cancelled||s.phase!=='draft'||s.botBusy||s.draftDeadline!==stamp)return;const now=baseDraftView(s);if((now.auction?.revision??now.cursor)!==revision)return;clearDraftTimer(s);try{if(now.mode==='auction'){auctionAction(s.draft,now.auction.stage==='bid'?{type:'pass',revision:now.auction.revision}:npcAuctionAction(s.draft,'normal',seat.style))}else pickPlayer(s.draft,modeNpcPick(s.draft,'normal',seat.style));void runDraft(s)}catch(e){s.error='限时选秀自动处理失败：'+explainError(e)}},s.config.draftSeconds*1000);s.draftTimer.unref?.();
 }
 function standings(s) {
  const rows=s.config.seats.map((x,i)=>({team:i,name:x.name,wins:0,losses:0,for:0,against:0,net:0}));
  for(const {pair,result} of s.matches) if(result) pair.forEach((id,i)=>{
   const r=rows[id];r.wins+=result.winner===i?1:0;r.losses+=result.winner===i?0:1;r.for+=result.score[i];r.against+=result.score[1-i];r.net=r.for-r.against;
  });
  return rows.sort((a,b)=>b.wins-a.wins||b.net-a.net||b.for-a.for||a.team-b.team);
 }
 async function runDraft(s) {
  if(s.botBusy||s.phase!=='draft')return;
  clearDraftTimer(s);s.botBusy=true;s.error=null;
  try {
   while(!s.cancelled&&!baseDraftView(s).complete){
    const dv=baseDraftView(s), seat=s.config.seats[dv.currentTeam];
    if(!seat)throw Error('选秀引擎返回了未知球队');
    if(seat.type==='human')break;
    if(dv.mode==='auction'){
      if(seat.type==='llm'){
       const {createLLMAgent}=await import('./src/llm.mjs'),agent=createLLMAgent(modelFor(s,dv.currentTeam));
       const chosen=await agent({task:'auction',view:dv,system:'Nominate one legal playerId with type nominate when stage nominate. In stage bid return {type:"bid",amount} within maxBid/minBid or {type:"pass"}. Respect budget and future roster slots. JSON only.',validate:x=>{const a={...x,revision:dv.auction.revision};auctionAction(structuredClone(s.draft),a);return a}});
       auctionAction(s.draft,chosen);
      }else auctionAction(s.draft,npcAuctionAction(s.draft,seat.difficulty,seat.style));
    }else if(seat.type==='llm'){
      const {createLLMDraftAgent}=await import('./src/llm.mjs');
      const agent=createLLMDraftAgent(modelFor(s,dv.currentTeam));
      const id=await agent({...dv,ownRoster:dv.teams[dv.currentTeam].map(id=>s.playerPool[id]).filter(Boolean)});
      pickPlayer(s.draft,typeof id==='string'?id:id.playerId);
    } else {
      const pick=modeNpcPick(s.draft,seat.difficulty,seat.style);
      if(typeof pick==='string')pickPlayer(s.draft,pick);
    }
    await new Promise(resolve=>setImmediate(resolve));
   }
   if(baseDraftView(s).complete)s.phase='ready';
  }catch(e){s.error='选秀未完成：'+explainError(e);}finally{s.botBusy=false;armDraftTimer(s);}
 }
 async function coachFor(s,team,manual){
  const seat=s.config.seats[team];
  if(seat.type==='llm'||seat.coachModel){
   const {createLLMCoach}=await import('./src/llm.mjs');
   return createLLMCoach(modelFor(s,team));
  }
  if(seat.type==='npc'&&!seat.coachId){const base=modeNpcCoach(seat.difficulty,seat.style);return async v=>applyTeamCorePlan(await base(v),v,{preferTactics:['balanced','star'].includes(seat.style)});}
  const directive={space:'three',post:'paint',defense:'defensive','twin-towers':'paint',creator:'teamwork',star:'star',balanced:'trust'}[seat.style]??'trust';
  const fallback=seat.coachId?createExpeditionCoach(seat.coachId,directive,null,seat.coachFocus??null):modeNpcCoach(seat.coachDifficulty??'normal',seat.style,seat.coachFocus??null);
  if(seat.type==='npc')return async v=>applyTeamCorePlan(await fallback(v),v,{preferTactics:['balanced','star'].includes(seat.style)});
  return async v=>{
   const p=applyTeamCorePlan(await fallback(v),v,{preferTactics:['balanced','star'].includes(seat.style)});
   s.live={...s.live,quarter:v.quarter,clock:v.clock,score:v.score,recent:v.recent};
   if(!manual||s.cancelled)return p;
   return new Promise(resolve=>{
    const id=randomUUID();
    s.requests.set(id,{id,team,view:v,defaultPlan:p,resolve});
   });
  };
 }
 async function processConquest(s,pair,winnerSide){
  const pool=s.playerPool;
  const {resolveConquest}=await import('./src/conquest.mjs');
  const winner=pair[winnerSide],loser=pair[1-winnerSide],teams=s.currentTeams;
  const budgets=s.config.mode==='budget'?Array(teams.length).fill(s.config.budget):null;
  const used=new Set(teams.flat()),free=Object.keys(pool).filter(id=>!used.has(id));
  const score=id=>pool[id]?.valueScore??0;
  const byValue=(a,b)=>score(b)-score(a)||a.localeCompare(b);
  const validate=(stealId,releaseId,refillId)=>resolveConquest({teams,winner,loser,stealId,releaseId,refillId,pool,budgets});
  const options=[];
  for(const stealId of [...teams[loser]].sort(byValue))for(const releaseId of [...teams[winner]].sort((a,b)=>byValue(b,a))){
   const refills=[...new Set([...free,releaseId])].sort(byValue).filter(refillId=>{
     try{validate(stealId,releaseId,refillId);return true}catch{return false}
   });
   if(refills.length)options.push({stealId,releaseId,refills});
  }
  if(!options.length){s.transfers.push({winner,loser,skipped:true,reason:'没有满足预算约束的合法夺将方案'});return}
  const waitChoice=(stage,publicFields)=>new Promise(resolve=>{
   s.conquest={id:randomUUID(),winner,loser,stage,resolve,...publicFields};
  });
  const aiChoose=async(team,task,publicView,validate)=>{
   const {createLLMAgent}=await import('./src/llm.mjs');
   const agent=createLLMAgent(modelFor(s,team));
   return agent({task,view:publicView,system:task==='conquest-winner'?'Choose a legal {stealId,releaseId} pair, or {skip:true}. Consider tactical fit. Return JSON only.':'Choose exactly one legal {refillId}. Return JSON only.',validate});
  };
  let chosen=options[0];
  if(s.config.seats[winner].type==='llm'){
   const pick=await aiChoose(winner,'conquest-winner',{ownRoster:teams[winner].map(id=>pool[id]),opponentRoster:teams[loser].map(id=>pool[id]),options:options.map(({stealId,releaseId})=>({stealId,releaseId}))},p=>{
    if(p.skip===true)return {skip:true};
    if(!options.some(x=>x.stealId===p.stealId&&x.releaseId===p.releaseId))throw Error('Illegal conquest transfer');
    return p;
   });
   if(pick.skip){s.transfers.push({winner,loser,skipped:true});return}
   chosen=options.find(x=>x.stealId===pick.stealId&&x.releaseId===pick.releaseId);
  }
  if(s.config.seats[winner].type==='human'){
   const answer=await waitChoice('winner',{options:options.map(x=>({stealId:x.stealId,releaseId:x.releaseId,refillCount:x.refills.length}))});
   if(!answer||answer.skip||s.cancelled){s.conquest=null;s.transfers.push({winner,loser,skipped:true});return}
   chosen=options.find(x=>x.stealId===answer.stealId&&x.releaseId===answer.releaseId);
  }
  let refill=chosen.refills[0];
  if(s.config.seats[loser].type==='llm'){
   const pick=await aiChoose(loser,'conquest-loser',{ownRoster:teams[loser].filter(id=>id!==chosen.stealId).map(id=>pool[id]),available:chosen.refills.map(id=>pool[id])},p=>{
    if(!chosen.refills.includes(p.refillId))throw Error('Illegal conquest refill');return p;
   });
   refill=pick.refillId;
  }
  if(s.config.seats[loser].type==='human'){
   const answer=await waitChoice('loser',{stealId:chosen.stealId,releaseId:chosen.releaseId,options:chosen.refills});
   if(!answer||s.cancelled){s.conquest=null;return;}
   refill=answer.refillId;
  }
  if(s.cancelled)return;
  const result=validate(chosen.stealId,chosen.releaseId,refill);
  s.currentTeams=result.teams;for(const [i,c] of Object.entries(s.coreConfigs??{})){if(c){const {primary,auxiliary}=coreView(s,Number(i));s.coreConfigs[i]={primary,auxiliary}}}s.conquest=null;
  s.transfers.push({winner,loser,stolen:result.stolen,released:result.released,refill:result.refill});
 }
 async function runExpansion(s,seat,target,freeCount){
  const pool=s.playerPool;
  const initial=draftView(s).teams.map(t=>[...t]),oldCount=initial.length,oldSeats=s.config.seats;
  const seats=[...oldSeats,seat], protectedByTeam=[],freePicks=[],steals=[],refills=[],working=initial.map(t=>[...t]);working.push([]);
  const byValue=(a,b)=>(pool[b].valueScore??0)-(pool[a].valueScore??0)||a.localeCompare(b);
  const free=()=>Object.keys(pool).filter(id=>!working.flat().includes(id)).sort(byValue);
  const choose=async(team,stage,options,count=1,from=null)=>{
    if(s.cancelled)throw Error('扩军已取消');
    const p={id:randomUUID(),stage,team,from,options,count,seats,teams:working.map(t=>[...t]),protectedByTeam:structuredClone(protectedByTeam),target,freeCount};
    const validate=x=>{
      if(!Array.isArray(x?.playerIds)||x.playerIds.length!==count||new Set(x.playerIds).size!==count||x.playerIds.some(id=>!options.includes(id)))throw err('请选择规定数量的合法球员');
      return x.playerIds;
    };
    if(seats[team].type==='human'){
      const result=await new Promise(resolve=>{s.expansion={...p,resolve};});s.expansion=null;
      if(!result||s.cancelled)throw Error('扩军已取消');return validate(result);
    }
    if(seats[team].type==='llm'){
      const {createLLMAgent}=await import('./src/llm.mjs');
      const agent=createLLMAgent({...models[seats[team].model],profile:"team-"+(team+1),coachStyle:seats[team].style,signal:s.abort.signal});s.expansion={...p,thinking:true};
      try{return await agent({task:'expansion-'+stage,system:'Choose exactly '+count+' legal player IDs in {playerIds:[...]}. Consider fit and value. Return JSON only.',view:{stage,team,from,ownRoster:working[team].map(id=>pool[id]),protectedByTeam,options:options.map(id=>pool[id])},validate});}
      finally{s.expansion=null;}
    }
    return options.slice().sort(byValue).slice(0,count);
  };
  try{
   for(let i=0;i<oldCount;i++)protectedByTeam.push(await choose(i,'protect',working[i],3));
   for(let j=0;j<freeCount;j++){const [id]=await choose(oldCount,'free',free());freePicks.push(id);working[oldCount].push(id);}
   // The new team chooses which existing club to raid first. Select a player
   // from the combined unprotected pool; the next raid must be from another club.
   const remaining=new Set(initial.map((_,i)=>i));
   while(remaining.size){const options=[...remaining].flatMap(i=>working[i].filter(id=>!protectedByTeam[i].includes(id)));
    const [id]=await choose(oldCount,'steal',options);const from=[...remaining].find(i=>working[i].includes(id));
    remaining.delete(from);steals.push({from,playerId:id});working[from]=working[from].filter(x=>x!==id);working[oldCount].push(id);
   }
   const order=[...steals.map(x=>x.from),oldCount];
   while(working.some(t=>t.length<target))for(const i of order)if(working[i].length<target){
    const [id]=await choose(i,'refill',free());working[i].push(id);refills.push({team:i,playerId:id});
   }
   if(s.cancelled)return;
   const {resolveExpansion}=await import('./src/conquest.mjs');
   const result=resolveExpansion({teams:initial,pool,protectedByTeam,freePicks,steals,refills,rosterSize:target});
   if(seat.type==='llm'||seat.coachModel)s.modelConfigs[seat.coachModel??seat.model]=models[seat.coachModel??seat.model];
   s.expandedTeams=result.teams;s.config={...s.config,seats,teamCount:seats.length,rosterSize:target};
   (s.expansionHistory??=[]).push({protectedByTeam,freePicks,steals,refills,refillOrder:result.refillOrder});
  }catch(e){if(!s.cancelled)s.error='扩军未完成，原阵容未改变：'+explainError(e);}
  finally{s.expansion=null;s.phase='ready';}
 }
 async function runLeague(s,seed,manual){
  const pool=s.playerPool;
  try{
   const dv=draftView(s);
   s.currentTeams=dv.teams.map(team=>[...team]);for(const [i,c] of Object.entries(s.coreConfigs??{})){if(c){const {primary,auxiliary}=coreView(s,Number(i));s.coreConfigs[i]={primary,auxiliary}}}
   let n=0;
   games: for(let round=0;round<(s.config.seriesBestOf||s.config.rounds);round++)for(let a=0;a<s.currentTeams.length;a++)for(let b=a+1;b<s.currentTeams.length;b++){
    if(s.cancelled)return;
    const pair=[a,b], gameSeed=((seed-1+n++*2654435761)%0xffffffff)+1;
    const coaches=await Promise.all(pair.map(team=>coachFor(s,team,manual)));
    s.live={pair,quarter:1,clock:720,score:[0,0],recent:[],coachPlans:[null,null]};
    const gameRosters=pair.map(i=>{const roster=s.currentTeams[i].map(id=>asPlayer(id,pool));return s.config.seats[i].coachId==='walton'?waltonBoostRoster(roster,gameSeed):roster});
    const initialEnergyByPlayer=Object.fromEntries(pair.flatMap((team,i)=>gameRosters[i].map(p=>{
     const prior=s.matches.filter(m=>m.pair.includes(team)).map(m=>{const k=m.pair.indexOf(team);return {...m,teams:[m.teams[k]],result:{...m.result,seconds:[m.result.seconds[k]]}}});
     return [p.n,openingEnergy(prior,p)];
    })));
    const responseLevels=pair.map(i=>{
     const seat=s.config.seats[i];
     if(seat.type==='llm'||seat.coachModel||manual&&seat.type!=='npc')return null;
     return seat.coachId?createExpeditionCoach(seat.coachId,'trust',null,seat.coachFocus??null).responseLevel:
      seat.difficulty??seat.coachDifficulty??'normal';
    });
    const result=await playGame({teams:gameRosters,seed:gameSeed,rules:s.config.rules,simulation:s.config.simulation,initialEnergyByPlayer,responseLevels,coaches:coaches.map((c,i)=>async v=>{
     s.live={...s.live,pair,quarter:v.quarter,clock:v.clock,score:v.score,recent:v.recent};
     const team=pair[i];
     v={...v,teamCores:coreView(s,team)};
     if(s.config.seriesBestOf)v={...v,seriesHistory:s.matches.map(m=>({score:m.result.score,winner:m.result.winner,teamStats:m.teamStats,ownStats:m.result.stats[i],opponentStats:m.result.stats[1-i],mvp:m.mvp}))};
     s.coachViews[team]={pair:[...pair],view:structuredClone(v),previousDecision:s.coachViews[team]?.decision??null,decision:null};
     const plan=await (s.cancelled?ruleCoach('balanced')(v):c(v));
     const validated=validatePlan(plan,v);s.coachViews[team].decision=validated;
      const {pace,emphasis,playFocus,defense,doubleTarget,crash,handler,secondary,lineup,matchups,reason}=validated;
      if(s.live?.coachPlans)s.live.coachPlans[i]={pace,emphasis,playFocus,defense,doubleTarget,crash,handler,secondary,lineup,matchups,reason};return plan;
    })});
    if(s.cancelled)return;
    const match={pair,result,teams:gameRosters.map(t=>t.map(p=>({id:p.n,n:p.n,cn:p.cn,fullName:p.fullName,canonicalId:p.canonicalId,coachPerk:p.coachPerk??null}))),initialEnergyByPlayer,teamStats:summarize(result),playedAt:new Date().toISOString(),historyId:null};match.mvp=gameMvp(match);
    if(historyStore){
     try{
      match.historyId=historyStore.save({sessionId:s.id,matchIndex:s.matches.length,playedAt:match.playedAt,teams:pair.map((i,j)=>({name:s.config.seats[i].name,players:gameRosters[j].map(p=>({n:p.n,cn:p.cn,season:p.season,fullName:p.fullName,basketballCountry:p.basketballCountry}))})),config:s.config,result,pair}).id;
     }catch{match.historyWarning='本场比分与统计有效，但本地战绩保存失败。请检查历史目录权限。';s.error=match.historyWarning;}
    }else if(historyError){match.historyWarning=historyError;s.error=historyError;}
    // Polling and series calculations only need the possession log. The full
    // court recording is fetched by historyId; retain it here if saving failed.
    if(match.historyId&&result.simulation==='spatial'){
      match.result={...result,history:result.history.map(({spatial,...possession})=>possession)};
    }
    s.matches.push(match);
    if(s.config.conquest){s.live=null;await processConquest(s,pair,result.winner);}
    if(s.config.seriesBestOf){const wins=s.matches.filter(m=>m.pair[m.result.winner]===pair[result.winner]).length;if(wins>=Math.ceil(s.config.seriesBestOf/2))break games;
     if(s.config.pauseBetween){s.live=null;s.phase='between';const go=await new Promise(resolve=>{s.seriesWait=resolve});s.seriesWait=null;if(!go||s.cancelled)return;s.phase='playing'}
    }
   }
   s.live=null;s.phase='finished';
  }catch(e){s.conquest=null;s.error='比赛中断：'+explainError(e);s.phase='error';}
 }
 async function body(req){
  let length=0,chunks=[];
  for await(const x of req){length+=x.length;if(length>MAX_BODY)throw err('请求体过大',413);chunks.push(x);}
  try{return JSON.parse(Buffer.concat(chunks).toString()||'{}')}catch{throw err('无效 JSON')}
 }
 const json=(res,data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data))};
 const server=http.createServer(async(req,res)=>{
  try{
    if(!/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/.test(req.headers.host??''))throw err('不允许非本机主机名',403);
    const url=new URL(req.url,'http://localhost'), path=url.pathname;
    // Browser requests can mutate state only from the same origin, no CORS access.
    if(req.method==='POST'){
      if(req.headers.origin && req.headers.origin!=='http://'+req.headers.host)throw err('不允许跨站请求',403);
      if(!req.headers['content-type']?.startsWith('application/json'))throw err('需要 JSON 格式',415);
    }
    if(req.method==='GET'&&path==='/license.txt'){
      const content=readFileSync(new URL('./LICENSE',import.meta.url));
      res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','X-Content-Type-Options':'nosniff'});res.end(content);return;
    }
    if(req.method==='GET'&&path==='/story-cards.json')return json(res,storyDeck(database.players));
    if(req.method==='GET'&&path==='/career-cards.json')return json(res,careerDeck(database.players));
    if(req.method==='GET'&&assets.has(path)){
      const name=assets.get(path);
      const content=readFileSync(new URL('./web/'+name,import.meta.url));
      res.writeHead(200,{'Content-Type':mime[name.split('.').at(-1)],'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"});res.end(content);return;
    }
    if(req.method==='GET'&&path.startsWith('/avatars/')){
      const file=path.slice('/avatars/'.length);
      const data=avatars.read(file);
      if(!data)throw err('头像文件不存在',404);
      res.writeHead(200,{'Content-Type':'image/webp','Content-Length':data.length,'Cache-Control':'private, max-age=300','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});res.end(data);return;
    }
    if(path==='/auth/callback'&&req.method==='GET'){
      const runtime=await getPlan(req);
      try{
        if(!authPending)throw err('当前没有待处理的授权');
        await runtime.completeSignIn('http://127.0.0.1:'+server.address().port+req.url);
        authNotice='已返回授权，请确认订阅权限并选择模型。';resetPlanModels();authPending=false;
      }catch(e){authNotice='授权未完成：'+explainError(e);if(e.code!=='invalid_state')authPending=false;}
      res.writeHead(303,{Location:'/', 'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});return res.end();
    }
    if(path.startsWith('/api/chatgpt/')){
      const runtime=await getPlan(req),action=path.slice('/api/chatgpt/'.length);
      if(action==='status'&&req.method==='GET')return json(res,await publicSession(runtime));
      if(req.method!=='POST')throw err('方法不支持',405);
      const data=await body(req);
      if(action==='signin'){
        requireNoPlanGame();
        const result=await runtime.beginSignIn({profileId:typeof data.profileId==='string'?data.profileId:undefined,reconsent:data.reconsent===true,newProfile:data.newProfile===true});
        authPending=true;authExpires=result.expiresAt;authNotice=null;return json(res,{authorizationUrl:result.authorizationUrl,expiresAt:result.expiresAt});
      }
      if(action==='models'){
        if(authPending)throw err('请先完成授权',409);
        if(!(await runtime.getSession())?.sharing)throw err('尚未授予 ChatGPT 订阅使用权限',403);
        if(!activePlanGames())await setPlanModels(runtime);
        return json(res,{models:[...planModelIds].map(id=>({id,label:models[id].label,usingPlan:true}))});
      }
      if(action==='signout'){
        requireNoPlanGame();authPending=false;const result=await runtime.signOut();resetPlanModels();
        authNotice=result?.remoteRevocationConfirmed===true?'已退出并撤销授权':'已清除本地登录。远程撤销状态请在 ChatGPT 设置确认。';
        return json(res,await publicSession(runtime));
      }
      if(action==='profiles')return json(res,{profiles:(await runtime.listProfiles()).map(x=>({id:x.id,label:x.label,email:x.email,connected:x.connected,sharing:x.sharing,active:x.active}))});
      if(action==='select'){
        requireNoPlanGame();if(authPending)throw err('请先完成授权',409);
        if(typeof data.profileId!=='string')throw err('未知登录账户');
        await runtime.selectProfile(data.profileId);resetPlanModels();return json(res,await publicSession(runtime));
      }
      throw err('页面不存在',404);
    }
    if(path==='/api/history'&&req.method==='GET'){
     const offset=Number(url.searchParams.get('offset')??0),limit=Number(url.searchParams.get('limit')??20);
     if(!Number.isSafeInteger(offset)||offset<0||offset>1e6||!Number.isInteger(limit)||limit<1||limit>100)throw err('历史分页参数无效');
     const merged=await combinedHistoryList(historyStore,expeditionStore,{offset,limit});
     return json(res,{...merged,...(!merged.enabled?{error:historyError}:{}),...(!historyStore&&historyError&&expeditionStore?{sourceWarning:historyError}:{})});
    }
    if(path.startsWith('/api/history/')&&req.method==='GET'){
     const id=decodeURIComponent(path.slice('/api/history/'.length)),exp=expeditionHistoryId(id);
     if(exp){if(!expeditionStore)throw err('征途战绩不可用',409);return json(res,await expeditionStore.historyRecord(exp.runId,exp.index));}
     if(!historyStore)throw err(historyError??'历史战绩未启用',409);
     const record=historyStore.get(id);if(!record)throw err('没有该场可读历史战绩',404);
     return json(res,record);
    }
    if(path==='/api/custom-players'&&req.method==='GET')return json(res,{enabled:customEnabled(),error:customStoreError,players:Object.values(customPlayers).map(p=>publicCustomPlayer(p,{includeValueScore:true}))});
    if(path.startsWith('/api/custom-players')&&req.method==='POST'){
     checkCustomEdit();
     const data=await body(req);
     if(path==='/api/custom-players/roll'){
      purgeRolls();const seed=randomBytes(4).readUInt32LE(0)||1,rollId=randomUUID(),expiresAt=Date.now()+15*60*1000;
      const {tier,valueScore}=rollCustomTalent({pool:stockPool,seed});talentRolls.set(rollId,{seed,expiresAt});
      return json(res,{rollId,talentTier:tier,valueScore,expiresAt},201);
     }
     if(path==='/api/custom-players'){
      const roll=talentRolls.get(data.rollId);if(!roll||roll.expiresAt<=Date.now())throw err('天赋抽取已失效，请重新抽取',409);
      if(!data.player||typeof data.player!=='object'||Array.isArray(data.player))throw err('需要球员配置');
      if(Object.keys(customPlayers).length>=1000)throw err('自定义球员数量超过上限');
      const card=generateCustomPlayer(data.player,{pool:stockPool,seed:roll.seed,existingIds:Object.keys(pool)});
      saveCustom({...customPlayers,[card.n]:card});talentRolls.delete(data.rollId);
      return json(res,{player:publicCustomPlayer(card,{includeValueScore:true}),count:Object.keys(customPlayers).length},201);
     }
     if(path==='/api/custom-players/remove'){
      if(typeof data.id!=='string'||!Object.hasOwn(customPlayers,data.id))throw err('没有该自定义球员',404);
      const next={...customPlayers};delete next[data.id];saveCustom(next);return json(res,{removed:true,count:Object.keys(next).length});
     }
    }
    if(path==='/api/expedition-bosses'&&req.method==='GET')return json(res,historicalCatalog({duels:true}));
    if(path==='/api/historical-matchups'&&req.method==='GET')return json(res,historicalMatchups());
    if(path==='/api/expedition-hall'&&req.method==='GET'){
     if(!expeditionStore)throw err('征途存档目录不可用，未修改原存档',409);
     return json(res,await expeditionStore.hall());
    }
    if(path==='/api/expeditions'&&['GET','POST'].includes(req.method)){
     if(!expeditionStore)throw err('征途存档目录不可用，未修改原存档',409);
     if(req.method==='GET')return json(res,expeditionStore.list());
     const data=await body(req);return json(res,expeditionStore.create({...data,seed:data.seed??(randomBytes(4).readUInt32LE(0)||1)}),201);
    }
    const expeditionMatch=path.match(/^\/api\/expeditions\/([a-f0-9-]+)(?:\/(action|matches)(?:\/([0-9]+))?)?$/);
    if(expeditionMatch){
     if(!expeditionStore)throw err('征途存档目录不可用',409);
     const [,id,operation,index]=expeditionMatch;
     if(req.method==='GET'&&!operation)return json(res,expeditionStore.get(id));
     if(req.method==='GET'&&operation==='matches'&&index!=null){const m=expeditionStore.match(id,Number(index));return json(res,{...m,scoutingReview:m.scoutingReview??reviewMatch(m)});}
     if(req.method==='POST'&&operation==='action'&&index==null)return json(res,await expeditionStore.action(id,await body(req)));
     throw err('不支持的征途请求',405);
    }
    if(path==='/api/catalog'&&req.method==='GET')return json(res,{players:items.map(p=>({...p,...avatars.info(p.id)})),decades:[...new Set(items.map(p=>p.decade).filter(Number.isFinite))].sort(),models:Object.keys(models).map(id=>({id,label:models[id].label??id,usingPlan:planModelIds.has(id)})),databaseNotice:database.notice,countryNotice:database.countryNotice,synergyCatalog:synergyCatalog(),coachPool:COACH_POOL.filter(c=>c.id!=='grandma').map(c=>coachCard(c.id)),coachAttributes:COACH_ATTRIBUTES});
    if(path==='/api/historical-sessions'&&req.method==='POST'){
     if(sessions.size>=MAX_SESSIONS)throw err('本机已达到会话上限，请重启服务',409);
     const data=await body(req),historic=historicalDuelRosters(data.ids,stockPool);
     if(!Array.isArray(data.seats)||data.seats.length!==2)throw err('请选择两支球队的教练');
     const config=normalizeConfig({...data,mode:'snake',teamCount:2,rosterSize:Math.max(...historic.teams.map(t=>t.length)),seats:data.seats.map((seat,i)=>({...seat,name:historic.names[i],era:null,countryPool:'all'})),conquest:false,decades:[],rounds:1,draftSeconds:0},models,true);
     if(authPending&&config.seats.some(x=>planModelIds.has(x.coachModel??x.model)))throw err('请先完成订阅授权',409);
     config.mode='historical';
     const playerPool=Object.fromEntries(historic.teams.flat().map(p=>[p.n,p]));
     const s={id:randomUUID(),config,historical:{ids:historic.teams.map(t=>t.map(p=>p.n))},playerPool,abort:new AbortController(),modelConfigs:Object.fromEntries(config.seats.filter(x=>x.type==='llm'||x.coachModel).map(x=>[x.coachModel??x.model,models[x.coachModel??x.model]])),phase:'ready',matches:[],requests:new Map(),transfers:[],coachViews:{},botBusy:false};
     sessions.set(s.id,s);return json(res,view(s),201);
    }
    if(path==='/api/sessions'&&req.method==='POST'){
     if(sessions.size>=MAX_SESSIONS)throw err('本机已达到会话上限，请重启服务',409);
     const config=normalizeConfig(await body(req),models);
     if(authPending&&config.seats.some(x=>planModelIds.has(x.coachModel??x.model)))throw err('请先完成订阅授权',409);
     const draft=config.mode==='auction'?createAuction({pool,teamCount:config.teamCount,rosterSize:config.rosterSize,budget:config.budget}):createDraft({pool,teamCount:config.teamCount,rosterSize:config.rosterSize,mode:config.mode,budget:config.budget,decades:config.seats.some(x=>x.era)?Object.fromEntries(config.seats.map((x,i)=>[i,x.era?[x.era]:config.decades.length?config.decades:null])):config.decades.length?{all:config.decades}:null,groupCounts:config.groupCounts,countryPools:config.seats.map(x=>x.countryPool)});
     const s={id:randomUUID(),config,draft,playerPool:pool,abort:new AbortController(),modelConfigs:Object.fromEntries(config.seats.filter(x=>x.type==='llm'||x.coachModel).map(x=>[x.coachModel??x.model,models[x.coachModel??x.model]])),phase:'draft',matches:[],requests:new Map(),transfers:[],coachViews:{},botBusy:false};
     sessions.set(s.id,s);void runDraft(s);return json(res,view(s),201);
    }
    const match=path.match(/^\/api\/sessions\/([a-f0-9-]+)(?:\/(pick|start|coach|retry|cancel|conquest|interview|expand|expansion-pick|next|auction|trade|strategy|team-cores))?$/);
    if(match){
     const s=sessions.get(match[1]);if(!s)throw err('没有该会话',404);
     const action=match[2];
     if(!action&&req.method==='GET')return json(res,view(s));
     if(req.method!=='POST')throw err('方法不支持',405);
     const data=await body(req);
     if(action==='cancel'){s.cancelled=true;s.abort.abort();clearTimeout(s.draftTimer);s.seriesWait?.(false);for(const p of s.requests.values())p.resolve(p.defaultPlan);s.requests.clear();s.conquest?.resolve(null);s.expansion?.resolve(null);s.conquest=null;s.expansion=null;sessions.delete(s.id);return json(res,{cancelled:true});}
     if(action==='pick'){
      if(s.phase!=='draft'||s.botBusy||s.config.mode==='auction')throw err('当前无法选人',409);
      if(s.config.draftSeconds&&data.cursor!==baseDraftView(s).cursor)throw err('签位已变化，请刷新',409);
      if(s.config.seats[baseDraftView(s).currentTeam]?.type!=='human')throw err('尚未轮到真人',409);
      pickPlayer(s.draft,data.playerId);clearDraftTimer(s);void runDraft(s);return json(res,view(s));
     }
     if(action==='auction'){
      if(s.phase!=='draft'||s.botBusy||s.config.mode!=='auction')throw err('当前无法拍卖',409);
      const v=baseDraftView(s);if(s.config.seats[v.currentTeam]?.type!=='human')throw err('尚未轮到真人拍卖',409);
      auctionAction(s.draft,data);clearDraftTimer(s);void runDraft(s);return json(res,view(s));
     }
     if(action==='trade'){
      if(s.phase!=='ready'||s.historical||s.config.mode==='auction')throw err('仅允许在普通选秀完成且开赛前交易',409);
      const {from,to,offerId,requestId}=data,source=s.config.seats[from],target=s.config.seats[to];
      if(source?.type!=='human'||!['human','npc'].includes(target?.type)||data.confirm!==true)throw err('需由真人发起并确认交易，对方支持真人或内置NPC',409);
      const p=s.playerPool[offerId],q=s.playerPool[requestId];
      if(target.type==='npc'&&(!p||!q||p.valueScore+0.5<q.valueScore))throw err('NPC拒绝该交易：未达到同等价值',409);
      const eligibility=(team,p)=>{const seat=s.config.seats[team],country=seat.countryPool;const decade=p.decade??Math.floor(p.yearEnd/10)*10;return (country==='all'||countryEligibility(p)[country])&&(!seat.era||decade===seat.era)&&(country==='international'||seat.era||!s.config.decades.length||s.config.decades.includes(decade))};
      const result=resolveTrade({teams:draftView(s).teams,from,to,offerId,requestId,pool:s.playerPool,budgets:s.config.mode==='budget'?s.config.budget:null,eligibility});
      if(target.type==='npc'&&!npcTradeAccept(draftView(s).teams[to].map(id=>s.playerPool[id]),result.teams[to].map(id=>s.playerPool[id]),target.style))throw err('NPC拒绝该交易：阵容适配度或能力下降',409);
      if(s.expandedTeams)s.expandedTeams=result.teams;else s.draft.teams=result.teams;
      (s.trades??=[]).push({from,to,offerId,requestId});return json(res,view(s));
     }
     if(action==='retry'){if(s.phase!=='draft'||s.botBusy)throw err('当前无法重试',409);void runDraft(s);return json(res,view(s));}
     if(action==='expand'){
      if(s.phase!=='ready'||s.config.seriesBestOf||s.historical||s.config.mode==='auction'||s.config.teamCount>=4)throw err('仅可在开赛前将两队或三队扩军',409);
      if(s.config.mode==='budget'||s.config.decades.length||s.config.seats.some(x=>x.era||x.countryPool!=='all'))throw err('扩军模式仅支持无年代、国籍限制且无预算的自由选秀');
      const target=data.rosterSize??s.config.rosterSize;
      if(!Number.isInteger(target)||target<s.config.rosterSize||target>12)throw err('扩军目标人数不得少于原阵容且最多12人');
      const freeCount=data.freeCount??Math.max(0,target-s.config.teamCount-1);
      if(!Number.isInteger(freeCount)||freeCount<0||freeCount+s.config.teamCount>target)throw err('新队自由选秀数量不合法');
      if(Object.keys(s.playerPool).length<(s.config.teamCount+1)*target)throw err('球员库人数不足');
      const planned=normalizeConfig({...s.config,teamCount:s.config.teamCount+1,rosterSize:target,seats:[...s.config.seats,data.seat]},models);
      const seat=planned.seats.at(-1);if(seat.era||seat.countryPool!=='all')throw err('扩军球队不可限定年代或国籍');
      s.error=null;s.phase='expanding';void runExpansion(s,seat,target,freeCount);return json(res,view(s),202);
     }
     if(action==='expansion-pick'){
      const p=s.expansion;if(s.phase!=='expanding'||!p||p.thinking||p.id!==data.requestId||!p.resolve)throw err('扩军请求已失效',409);
      if(!Array.isArray(data.playerIds)||data.playerIds.length!==p.count||new Set(data.playerIds).size!==p.count||data.playerIds.some(id=>!p.options.includes(id)))throw err('请选择规定数量的合法球员');
      s.expansion=null;p.resolve(data);return json(res,view(s));
     }
     if(action==='next'){if(s.phase!=='between'||!s.seriesWait)throw err('当前不处于系列赛间隔',409);const resolve=s.seriesWait;s.seriesWait=null;s.phase='playing';resolve(true);return json(res,view(s),202);}
     if(action==='team-cores'){
      if(!['ready','between'].includes(s.phase))throw err('仅可在开赛前或系列赛场间调整核心球员',409);
      const team=data.team;
      if(!Number.isInteger(team)||s.config.seats[team]?.type!=='human')throw err('仅可设置玩家管理队伍');
      let cores;try{cores=validateTeamCores(coreRoster(s,team),data.cores)}catch(e){throw err(e.message)}
      s.coreConfigs??={};s.coreConfigs[team]=cores;return json(res,view(s));
     }
     if(action==='strategy'){
      if(!['ready','between'].includes(s.phase))throw err('仅可在开赛前或系列赛场间调整战略',409);
      const team=data.team,style=data.style,focus=data.focus;
      if(!Number.isInteger(team)||s.config.seats[team]?.type!=='human'||!MODE_STYLES.includes(style))throw err('仅可为玩家管理的球队设置有效战略');
      if(focus!==undefined&&focus!==null&&!COACH_ATTRIBUTES.some(a=>a.id===focus))throw err('无效教练机动强化方向');
      s.config.seats[team].style=style;if(focus!==undefined)s.config.seats[team].coachFocus=focus;return json(res,view(s));
     }
     if(action==='start'){
      if(s.phase!=='ready')throw err('请先完成选秀',409);
      const seed=data.seed??12345;if(!Number.isInteger(seed)||seed<1||seed>0xffffffff)throw err('随机种子应为 1–4294967295 的整数');
      s.phase='playing';void runLeague(s,seed,data.manual===true);return json(res,view(s),202);
     }
     if(action==='conquest'){
      const p=s.conquest;if(!p||p.id!==data.requestId)throw err('夺将请求已失效',409);
      if(p.stage==='winner'){
       if(data.skip!==true&&!p.options.some(x=>x.stealId===data.stealId&&x.releaseId===data.releaseId))throw err('请选择合法的获得与释放球员组合');
      }else if(!p.options.includes(data.refillId))throw err('请选择合法的替补球员');
      s.conquest=null;p.resolve(data);return json(res,view(s));
     }
     if(action==='interview'){
      const team=data.team,question=data.question;
      if(!Number.isInteger(team)||team<0||team>=s.config.seats.length)throw err('未知采访球队');
      const seat=s.config.seats[team];
      if(seat.type!=='llm'&&!seat.coachModel)throw err('采访功能仅支持 LLM 教练；内置 NPC 的实际战术原因已在教练决策记录中给出');
      if(typeof question!=='string'||!question.trim()||question.length>1000)throw err('请输入 1–1000 字的问题');
      const latest=s.coachViews[team];
      const recentGame=[...s.matches].reverse().find(m=>m.pair.includes(team));
      const dv=draftView(s),draftRoster=dv.teams[team];
      if(!draftRoster.length&&!latest&&!recentGame)throw err('球队尚未选人或比赛，无可供采访的事实',409);
      const context={team:seat.name,phase:s.phase,draft:{mode:s.config.mode,ownRoster:draftRoster.map(id=>s.playerPool[id]),remainingBudget:dv.remainingBudgets[team],complete:dv.complete},latestCheckpoint:latest?{pair:latest.pair.map(i=>s.config.seats[i].name),view:latest.view,decision:latest.decision,previousDecision:latest.previousDecision}:null};
      if(recentGame){const {pair,result,teamStats}=recentGame,side=pair.indexOf(team);context.latestCompletedGame={pair:pair.map(i=>s.config.seats[i].name),score:result.score,winner:pair[result.winner]===team,quarters:result.quarters,ownTeamStats:teamStats[side],ownPlayerStats:result.stats[side],ownDecisions:result.decisions.map(d=>({reason:d.reason,quarter:d.quarter,clock:d.clock,score:d.score,plan:d.plans[side]}))};}
      const {createLLMInterview}=await import('./src/llm.mjs');
      const interview=createLLMInterview(modelFor(s,team));
      const response=await interview({question:question.trim(),context});
      return json(res,{team,answer:response.answer});
     }
     if(action==='coach'){
      const pending=s.requests.get(data.requestId);if(!pending)throw err('该教练决策已经失效',409);
      const plan=validatePlan(data.plan??pending.defaultPlan,pending.view);
      s.requests.delete(pending.id);pending.resolve(plan);return json(res,view(s));
     }
    }
    throw err('页面不存在',404);
  }catch(e){json(res,{error:explainError(e)},e.status??400)}
 });
 server.on('close',()=>{for(const s of sessions.values()){clearDraftTimer(s);s.seriesWait?.(false)}});
 return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const port=Number(process.env.PORT||3000);
 createArenaServer({customPlayerFile:process.env.NBA_CUSTOM_PLAYER_FILE||fileURLToPath(new URL('./data-local/custom-players.json',import.meta.url)),historyDirectory:process.env.NBA_HISTORY_DIR||fileURLToPath(new URL('./data-local/history/',import.meta.url)),expeditionDirectory:process.env.NBA_EXPEDITION_DIR||fileURLToPath(new URL('./data-local/expeditions/',import.meta.url))}).listen(port,'127.0.0.1',()=>console.log('NBA Cyber Arena: http://127.0.0.1:'+port));
}
