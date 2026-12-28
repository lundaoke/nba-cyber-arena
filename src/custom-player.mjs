/** Hidden server-side custom-player generation; never serialize complete cards
 * to the browser. Value is selected from the current estimated top-20 pool.
 */
import { createHash, randomBytes } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, openSync, writeFileSync, closeSync, fsyncSync, renameSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { database } from './data.mjs';
import { APPEARANCE_OPTIONS, normalizeAppearance } from '../web/avatar-ui.js';
import { SKILLS, abilityLevel } from '../web/scouting.js';

export const CUSTOM_PREFERENCE_KEYS=Object.freeze(['rim','midrange','three','post','perimeterDefense','postDefense','rimDefense','helpDefense','passing','handling','rebounding','stamina','freeThrow','foulDrawing']);
export const CUSTOM_PREFERENCE_LABELS=Object.freeze({rim:'攻筐',midrange:'中投',three:'三分',post:'背身',perimeterDefense:'外线防守',postDefense:'低位防守',rimDefense:'护筐',helpDefense:'协防与压迫',passing:'组织传球',handling:'控球',rebounding:'篮板',stamina:'体能',freeThrow:'罚球',foulDrawing:'造犯规'});
export const CUSTOM_APPEARANCE=APPEARANCE_OPTIONS;
const appearanceColors=['skinColor','hairColor','jerseyColor','trimColor'];
export const CUSTOM_PREFERENCE_LEVELS=Object.freeze(['focus','balanced','weak']);
const preferenceWeight={focus:1.85,balanced:1,weak:.48};
const dimensions=CUSTOM_PREFERENCE_KEYS.length;
const lower=[35,25,15,18,35,35,30,35,35,35,30,65,42,35];
const upper=[99,99,99,99,99,99,99,99,99,99,99,99,98,99];
const posWeights=[
 [1.1,1.13,1.2,.55,1.3,.63,.55,1.2,1.4,1.45,.64,1.1,1.15,1],
 [1.22,1.25,1.25,.8,1.25,.8,.72,1.15,.96,1.2,.79,1.15,1.1,1.13],
 [1.23,1.15,1.12,1.08,1.14,1.12,1.08,1.11,1.03,1.02,1.05,1.12,1,1.1],
 [1.3,.99,.79,1.3,.93,1.3,1.3,1,0.86,.81,1.32,1.05,.88,1.18],
 [1.45,.84,.53,1.4,.71,1.45,1.5,.9,.8,.7,1.45,1,.78,1.2]
];
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const validId=x=>typeof x==='string'&&/^custom_[a-f0-9]{24}(?:_[1-9][0-9]{0,5})?$/.test(x);
const idOf=p=>p.n??p.id;
const fail=m=>{throw new Error('Custom player: '+m)};
function strictFields(x,known,label){if(!plain(x)||Object.keys(x).some(k=>!known.includes(k)))fail('invalid '+label)}
function str(v,label,max,{optional=false}={}){
 if(v===undefined&&optional)return '';
 if(typeof v!=='string'||!v.trim()||v.trim().length>max||/[\u0000-\u001f\u007f<>]/.test(v))fail('invalid '+label);
 return v.trim().normalize('NFC');
}
function country(v){if(typeof v!=='string'||!(/^[A-Z]{3}$/.test(v)))fail('country must be a three-letter uppercase code');return v;}
function season(v){
 if(typeof v!=='string')fail('invalid season');
 const m=v.trim().match(/^(\d{4})[-–—/](\d{2}|\d{4})$/);
 if(!m)fail('season must be YYYY-YY or YYYY-YYYY');
 const start=Number(m[1]),end=m[2].length===2?start+1:Number(m[2]);
 if(start<1940||start>2089||end!==start+1||(m[2].length===2&&Number(m[2])!==end%100))fail('season must span consecutive years');
 return {season:start+'–'+(start%100===99?end:String(end%100).padStart(2,'0')),yearStart:start,yearEnd:end,decade:Math.floor(end/10)*10,era:Math.floor(end/10)*10+'s'};
}
function normalizeInput(input){
 strictFields(input,['name','cn','nicknameZh','nicknameEn','basketballCountry','nationalities','season','positions','preferences','appearance'],'input fields');
 const fullName=str(input.name,'name',80),cn=input.cn===undefined?fullName:str(input.cn,'Chinese name',80);
 const nicknameZh=str(input.nicknameZh,'Chinese nickname',60,{optional:true}),nicknameEn=str(input.nicknameEn,'English nickname',60,{optional:true});
 const basketballCountry=country(input.basketballCountry);
 const nationalities=input.nationalities??[basketballCountry];
 if(!Array.isArray(nationalities)||nationalities.length<1||nationalities.length>3||new Set(nationalities).size!==nationalities.length||nationalities.some(n=>typeof n!=='string'||!(/^[A-Z]{3}$/.test(n))))fail('invalid nationalities');
 const positions=input.positions;
 if(!Array.isArray(positions)||positions.length<1||positions.length>3||new Set(positions).size!==positions.length||positions.some(p=>!Number.isInteger(p)||p<0||p>4))fail('choose 1–3 distinct positions');
 const preferences=input.preferences??{};strictFields(preferences,CUSTOM_PREFERENCE_KEYS,'preferences');
 for(const key of Object.keys(preferences))if(!CUSTOM_PREFERENCE_LEVELS.includes(preferences[key]))fail('invalid preference level: '+key);
 const levels=Object.fromEntries(CUSTOM_PREFERENCE_KEYS.map(k=>[k,preferences[k]??'balanced']));
 const appearance=input.appearance??{};strictFields(appearance,[...appearanceColors,...Object.keys(CUSTOM_APPEARANCE)],'appearance');
 for(const [k,v] of Object.entries(appearance))if(appearanceColors.includes(k)?typeof v!=='string'||!/^#[0-9a-fA-F]{6}$/.test(v):!CUSTOM_APPEARANCE[k].includes(v))fail('invalid appearance: '+k);
 return {fullName,cn,nicknameZh,nicknameEn,basketballCountry,nationalities:[...nationalities],...season(input.season),pos:[...positions],preferences:levels,appearance:Object.fromEntries(Object.keys(appearance).sort().map(k=>[k,appearanceColors.includes(k)?appearance[k].toUpperCase():appearance[k]]))};
}
function ratings(p){return [...p.r,...p.d,p.pass,p.handle,p.reb,p.stam,Math.round(p.ft*100),p.draw]}
export function customAbilityTotal(p){const a=ratings(p);return a.reduce((s,v)=>s+v,0)}
function top20(pool){
 const cards=Array.isArray(pool)?pool:Object.values(pool);
 const sorted=cards.filter(p=>!p.custom&&Number.isFinite(p.valueScore)&&Number.isInteger(p.valueScore*2)&&p.valueScore>=0&&p.valueScore<=10)
  .sort((a,b)=>b.valueScore-a.valueScore).slice(0,20);
 if(sorted.length!==20||sorted.some(p=>!Array.isArray(p.r)||p.r.length!==4||!Array.isArray(p.d)||p.d.length!==4||ratings(p).length!==dimensions||ratings(p).some(v=>!Number.isFinite(v)||v<0||v>100)))fail('reference pool requires 20 valid historical cards');
 return sorted;
}
function rng(seed){if(!Number.isInteger(seed)||seed<1||seed>0xffffffff)fail('seed must be nonzero uint32');let state=seed>>>0;return ()=>{state^=state<<13;state^=state>>>17;state^=state<<5;state>>>=0;return state/4294967296}}
function freshSeed(){let s;while(!s)s=randomBytes(4).readUInt32LE();return s}
const sum=a=>a.reduce((s,x)=>s+x,0);
/** Allocate exactly the sampled integer budget under per-skill caps.
 * Weighted water filling honors relative preferences, redistributing capped
 * surplus. All focus/all weak have the same relative priorities as balanced;
 * a preference is not a way to gain budget. Jitter is seeded and independent.
 */
function allocate(target,weights){
 const min=sum(lower),max=sum(upper);
 if(!Number.isInteger(target)||target<min||target>max)fail('reference total outside allocation range');
 const capacity=upper.map((n,i)=>n-lower[i]);
 let remain=target-min,amount=Array(dimensions).fill(0),open=weights.map((_,i)=>i);
 while(remain>1e-8&&open.length){
  const totalWeight=sum(open.map(i=>weights[i]));
  const saturated=open.filter(i=>remain*weights[i]/totalWeight>=capacity[i]-1e-10);
  if(!saturated.length){for(const i of open)amount[i]=remain*weights[i]/totalWeight;remain=0;break}
  for(const i of saturated){amount[i]=capacity[i];remain-=capacity[i]}
  open=open.filter(i=>!saturated.includes(i));
 }
 const out=amount.map((v,i)=>Math.floor(v+1e-9)+lower[i]);
 let missing=target-sum(out);
 const order=amount.map((v,i)=>[i,v-Math.floor(v)]).sort((a,b)=>b[1]-a[1]||a[0]-b[0]);
 for(const [i] of order)if(missing>0&&out[i]<upper[i]){out[i]++;missing--}
 if(missing!==0||sum(out)!==target)fail('allocation failed');
 return out;
}
function shotWeights(r,pos,rand){
 const tendency=[
  [1.1,1.12,1.24,.45],[1.22,1.15,1.2,.68],[1.2,1.05,1.02,.95],[1.3,.95,.78,1.25],[1.45,.7,.45,1.5]
 ][pos[0]];
 const raw=r.map((n,i)=>Math.max(.25,((n/99)**2)*tendency[i])*(.88+rand()*.24));
 const exact=raw.map(x=>x/sum(raw)*96);
 const w=exact.map(x=>Math.floor(x)+1);let remain=100-sum(w);
 for(const [i] of exact.map((x,i)=>[i,x-Math.floor(x)]).sort((a,b)=>b[1]-a[1]))if(remain>0){w[i]++;remain--}
 return w;
}
const talentTier=value=>value>=9?'历史顶尖':value>=8?'传奇巨星':'历史巨星';
/** Server must retain the generated seed privately in its one-time roll.
 * The public roll result never contains actual ability totals or seed. */
export function rollCustomTalent({pool=database.players,seed=freshSeed()}={}){
 const rand=rng(seed),anchors=top20(pool),anchor=anchors[Math.floor(rand()*anchors.length)];
 return {tier:talentTier(anchor.valueScore),valueScore:anchor.valueScore};
}
export function generateCustomPlayer(input,{pool=database.players,seed=freshSeed(),existingIds=[]}={}){
 const normalized=normalizeInput(input),rand=rng(seed);
 const anchors=top20(pool),anchor=anchors[Math.floor(rand()*anchors.length)];
 const target=customAbilityTotal(anchor);
 const weights=CUSTOM_PREFERENCE_KEYS.map((k,i)=>{
  const pos=normalized.pos.map(p=>posWeights[p][i]);
  const base=pos[0]*.65+sum(pos)/pos.length*.35;
  return base*preferenceWeight[normalized.preferences[k]]*(.85+rand()*.3);
 });
 const a=allocate(target,weights),r=a.slice(0,4),d=a.slice(4,8);
 if(!Array.isArray(existingIds)&&!(existingIds instanceof Set))fail('existingIds must be an array or set');
 const occupied=new Set([...existingIds,...Object.values(pool).map(idOf)]);
 const base='custom_'+createHash('sha256').update(JSON.stringify({normalized,seed})).digest('hex').slice(0,24);
 let n=base;for(let i=1;occupied.has(n);i++){if(i>999999)fail('ID exhausted');n=base+'_'+i}
 const {fullName,cn,nicknameZh,nicknameEn,basketballCountry,nationalities,pos,preferences,appearance,...era}=normalized;
 const strengths=CUSTOM_PREFERENCE_KEYS.filter(k=>preferences[k]==='focus').map(k=>CUSTOM_PREFERENCE_LABELS[k]).join('、')||'均衡发展';
 const weaknesses=CUSTOM_PREFERENCE_KEYS.filter(k=>preferences[k]==='weak').map(k=>CUSTOM_PREFERENCE_LABELS[k]).join('、')||'未指定弱项';
 const role=['creator','twoway_guard','twoway_wing','mobilebig','defbig'][pos[0]];
 // Store only final ratings, never reference player's identity or seed.
 return {n,custom:true,fullName,cn,nickname:{zh:nicknameZh,en:nicknameEn,kind:'custom'},basketballCountry,nationalities,birthCountry:null,countryBasis:'custom',...era,pos,preferences,appearance:normalizeAppearance(n,appearance),canonicalId:n,categories:['custom'],nba75:false,
  r,d,pass:a[8],handle:a[9],reb:a[10],stam:a[11],ft:a[12]/100,draw:a[13],w:shotWeights(r,pos,rand),
  talentTier:talentTier(anchor.valueScore),valueScore:anchor.valueScore,valueBasis:'随机历史前20游戏估值',ratingBasis:'自定义隐藏固定总能力预算',profile:{context:'虚构球员',role,strengths,weaknesses},sourceRefs:[]};
}
export function publicCustomPlayer(p,{includeValueScore=false,includePreferences=false}={}){
 if(!p?.custom||!validId(p.n))fail('not a custom player');
 return structuredClone({id:p.n,n:p.n,custom:true,name:p.fullName,fullName:p.fullName,cn:p.cn,nickname:p.nickname,basketballCountry:p.basketballCountry,nationalities:p.nationalities,birthCountry:null,season:p.season,yearStart:p.yearStart,yearEnd:p.yearEnd,decade:p.decade,era:p.era,pos:p.pos,talentTier:talentTier(p.valueScore),abilityLevels:Object.fromEntries(SKILLS.map(s=>[s.id,abilityLevel(s.get(p)).id])),qualitativeAbilities:Object.fromEntries(CUSTOM_PREFERENCE_KEYS.map((key,i)=>[key,abilityLevel(ratings(p)[i]).id])),...(includePreferences?{preferences:p.preferences}:{}),appearance:p.appearance,categories:['custom'],role:p.profile?.role,profile:{context:p.profile?.context,role:p.profile?.role,strengths:p.profile?.strengths,weaknesses:p.profile?.weaknesses},...(includeValueScore?{valueScore:p.valueScore}:{})});
}
export function validateStored(card){
 if(!plain(card)||!card.custom||!validId(card.n)||card.canonicalId!==card.n||!Array.isArray(card.r)||card.r.length!==4||!Array.isArray(card.d)||card.d.length!==4)fail('invalid stored player');
 const a=ratings(card);
 if(a.length!==dimensions||a.some((v,i)=>!Number.isInteger(v)||v<lower[i]||v>upper[i])||!Number.isFinite(card.ft)||Math.abs(card.ft*100-a[12])>1e-7||!Array.isArray(card.w)||card.w.length!==4||card.w.some(v=>!Number.isInteger(v)||v<1)||sum(card.w)!==100)fail('invalid stored ratings');
 // Resampling after a DB update does not alter old players; allow historic
 // value range and validate the shape/bounds rather than requiring a new anchor.
 if(!Number.isFinite(card.valueScore)||card.valueScore<0||card.valueScore>10||!Number.isInteger(card.valueScore*2))fail('invalid stored value');
 normalizeInput({name:card.fullName,cn:card.cn,nicknameZh:card.nickname?.zh||undefined,nicknameEn:card.nickname?.en||undefined,basketballCountry:card.basketballCountry,nationalities:card.nationalities,season:card.season,positions:card.pos,preferences:card.preferences,appearance:card.appearance});
 return card;
}
const MAX_FILE=8*1024*1024;
export function loadCustomPlayers(file){
 const path=resolve(file);let st;try{st=lstatSync(path)}catch(e){if(e.code==='ENOENT')return {};throw e}
 if(!st.isFile()||st.isSymbolicLink()||st.size>MAX_FILE)fail('invalid storage file');
 let record;try{record=JSON.parse(readFileSync(path,'utf8'))}catch{fail('corrupt player store')}
 if(!plain(record)||record.version!==1||!Array.isArray(record.players)||record.players.length>1000)fail('invalid player store');
 const cards=record.players.map(validateStored);if(new Set(cards.map(idOf)).size!==cards.length)fail('duplicate stored player ID');
 return Object.fromEntries(cards.map(p=>[p.n,p]));
}
export function saveCustomPlayers(file,cards){
 const path=resolve(file),dir=dirname(path);
 mkdirSync(dir,{recursive:true,mode:0o700});
 if(lstatSync(dir).isSymbolicLink())fail('invalid storage directory');
 try{const st=lstatSync(path);if(!st.isFile()||st.isSymbolicLink())fail('invalid storage file')}catch(e){if(e.code!=='ENOENT')throw e}
 if(!Array.isArray(cards)&&!plain(cards))fail('invalid stored player collection');
 const list=(Array.isArray(cards)?cards:Object.values(cards)).map(validateStored);
 if(list.length>1000||new Set(list.map(idOf)).size!==list.length)fail('duplicate or too many stored players');
 const data=JSON.stringify({version:1,players:list});
 if(Buffer.byteLength(data)>MAX_FILE)fail('player store exceeds maximum size');
 const tmp=path+'.tmp-'+randomBytes(12).toString('hex');
 try{const fd=openSync(tmp,'wx',0o600);try{writeFileSync(fd,data);fsyncSync(fd)}finally{closeSync(fd)}renameSync(tmp,path)}
 catch(e){try{unlinkSync(tmp)}catch{}throw e}
}
