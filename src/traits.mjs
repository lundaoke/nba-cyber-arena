/** Emergent specialist pairings. No player ratings are changed; labels are estimates. */
import {courtBrain} from './playbook.mjs';
const definitions=[
 ['brain','球场大脑','能获得临场战术授权',p=>courtBrain(p).maxPlays>=2],
 ['shooter','神射手','擅长高质量外线终结',p=>p.r?.[2]>=89&&p.w?.[2]>=20],
 ['roller','顺下终结者','擅长掩护顺下和篮下终结',p=>p.r?.[0]>=89&&p.w?.[0]>=30&&(p.pos?.some(i=>i>=3)||p.reb>=83)],
 ['lockdown','铁闸','擅长外线压迫和单防',p=>p.d?.[0]>=93&&p.d?.[3]>=90],
 ['rim','护筐者','擅长篮下协防封盖',p=>p.d?.[2]>=92],
 ['slasher','尖刀','擅长持球突破杀伤',p=>p.r?.[0]>=91&&p.handle>=88&&p.w?.[0]>=28],
 ['spacer','空间射手','具备牵制弱侧防守的投射威胁',p=>p.r?.[2]>=86&&p.w?.[2]>=18],
 ['rebound','篮板怪兽','擅长保护篮板',p=>p.reb>=91],
 ['runner','快攻箭头','擅长转换跑位和篮下终结',p=>p.r?.[0]>=90&&p.w?.[0]>=35&&(p.handle>=84||p.r?.[0]>=95)]
];
const pairs=[
 {id:'brain-shooter',label:'内外呼应',actorTrait:'brain',partnerTrait:'shooter',summary:'持球大脑实际向外线跑位射手传球，改善接应时机。',stage:'外线传接',bonus:.035},
 {id:'brain-roll',label:'挡拆搭档',actorTrait:'brain',partnerTrait:'roller',summary:'实际挡拆顺下，略提高掩护形成优势概率。',stage:'顺下掩护',bonus:.04},
 {id:'lockdown-rim',label:'内外封锁',actorTrait:'lockdown',partnerTrait:'rim',summary:'外线铁闸防持球突破，护筐者实际尝试补防，略提高协防到位概率。',stage:'篮下协防',bonus:.04},
 {id:'slasher-space',label:'突分牵制',actorTrait:'slasher',partnerTrait:'spacer',summary:'尖刀实际突破，空间射手牵制对应弱侧补防人，略降低其协防到位概率。',stage:'突破牵制',bonus:.035},
 {id:'rebound-runner',label:'篮板快攻',actorTrait:'rebound',partnerTrait:'runner',summary:'真实防守篮板落入篮板手，另一名快攻箭头在场启动转换尝试。',stage:'转换启动',bonus:.04}
];
const byId=new Map(pairs.map(p=>[p.id,p]));
const traitById=new Map(definitions.map(d=>[d[0],d]));
const labelById=new Map(pairs.map(p=>[p.id,p.label]));
export const playerTraits=p=>definitions.filter(d=>d[3](p??{})).map(([id,label,description])=>({id,label,description}));
export const hasTrait=(p,id)=>Boolean(traitById.get(id)?.[3](p??{}));
export const synergyCatalog=()=>pairs.map(({bonus,...desc})=>({...desc}));
export const synergyLabel=id=>labelById.get(id)??'';
const idOf=p=>p?.n??p?.id;
const distinct=(a,b)=>Boolean(idOf(a)&&idOf(b)&&idOf(a)!==idOf(b));
export function pairEligible(id,a,b){
 const p=byId.get(id);
 return !!p&&distinct(a,b)&&hasTrait(a,p.actorTrait)&&hasTrait(b,p.partnerTrait);
}
export function potentialSynergies(roster){
 const members=roster.map(p=>({id:idOf(p),traits:new Set(playerTraits(p).map(t=>t.id))}));
 return synergyCatalog().filter(p=>members.some(a=>a.id&&a.traits.has(p.actorTrait)&&
  members.some(b=>b.id&&b.id!==a.id&&b.traits.has(p.partnerTrait))));
}
/** Fresh per-possession ledger. An attempted action is recorded, not a guaranteed success.
 * Each side may use one pairing; repeats and incompatible players cannot stack.
 * Caller supplies the actual active lineup, not roster-level candidates.
 */
export function synergyLedger(enabled=true){
 const used=new Set(),entries=[];
 return {activate(id,team,a,b,active){
  const p=byId.get(id);
  if(!enabled||!p||![0,1].includes(team)||used.has(team)||!pairEligible(id,a,b)||
   active?.length!==5||new Set(active.map(idOf)).size!==5||!active.some(x=>idOf(x)===idOf(a))||!active.some(x=>idOf(x)===idOf(b)))return 0;
  used.add(team);entries.push({id,label:p.label,team,actor:idOf(a),partner:idOf(b),stage:p.stage,onCourt:active.map(idOf)});
  return p.bonus;
 }, entries:()=>entries.map(x=>({...x,onCourt:[...x.onCourt]}))};
}
