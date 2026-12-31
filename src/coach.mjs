import {validPoints} from './participation.mjs';
import {eligibleIndices} from './engine.mjs';
import {projectedShooter} from './shot-profile.mjs';
import {assignFive,positionFit,positionOrder} from './positions.mjs';
import {playerTraits,synergyCatalog,potentialSynergies} from './traits.mjs';
import {canCallPlays,courtBrain,validPlaybook,authorizedBook} from './playbook.mjs';
/** Coach interface. A coach sees public game facts, never the RNG state. */
const setPlays=['roll','pop','handoff','offball','post','isolation'];
const tactics = {
  emphasis:['balanced','perimeter','post','rim'],
  defense:['stay','help','drop','switch','switchAll','double','hedge','under','zone23','press'],
  crash:['balanced','crash','retreat']
};
export function publicView(state, teams, side, reason) {
  teams=teams.map(team=>team.map(p=>({...projectedShooter(p),pos:positionOrder(p)})));
  return structuredClone({reason, side, rules:state.rules,quarter:state.q, clock:state.clock,
    score:state.score, ball:state.ball, teamFouls:state.qf,
    momentum:state.momentum, runs:state.run, timeoutsUsed:state.timeouts,
    eligibleOwnNames:eligibleIndices(state.stats[side]).map(i=>teams[side][i].n),ownRoster:teams[side], opponentRoster:teams[1-side],
    playmakers:teams[side].filter(canCallPlays).map(p=>p.n),
    courtBrains:Object.fromEntries(teams[side].map(p=>[p.n,courtBrain(p)])),
    traits:Object.fromEntries(teams[side].map(p=>[p.n,playerTraits(p)])),
    potentialSynergies:potentialSynergies(teams[side]),synergyCatalog:synergyCatalog(),
    ownStats:state.stats[side], opponentStats:state.stats[1-side],
    ownEnergy:state.energy[side], opponentEnergy:state.energy[1-side],
    ownSeconds:state.seconds[side], opponentSeconds:state.seconds[1-side],
    lineups:state.lastLineups, recent:state.history.slice(-8).map(({spatial,...record})=>record)
  });
}
export function validatePlan(plan, view) {
  if (!plan || typeof plan !== 'object') throw Error('Missing coach plan');
  const allowed = ['lineup','pace','emphasis','playFocus','defense','doubleTarget','crash','handler','secondary','matchups','timeoutRun','timeoutDeficit','timeoutCooldown','lateFoul','playerTactics','reason'];
  for(const key of Object.keys(plan))if(!allowed.includes(key))throw Error('Unsupported coach instruction '+key);
  const roster = view.ownRoster.map(p=>p.n), opposing=view.opponentRoster.map(p=>p.n);
  const a=plan.lineup;
  if(!Array.isArray(a)||a.length!==5||new Set(a).size!==5||a.some(n=>!roster.includes(n)))throw Error('Coach must choose five distinct roster players');
  if(a.some(n=>!eligibleIndices(view.ownStats).some(i=>view.ownStats[i].n===n)))throw Error('Disqualified player in coach plan');
  if(![-1,0,1].includes(plan.pace))throw Error('Invalid pace');
  for(const k of Object.keys(tactics))if(!tactics[k].includes(plan[k]))throw Error('Invalid '+k);
  for(const k of ['handler','secondary'])if(plan[k]!=null&&!a.includes(plan[k]))throw Error(k+' not on court');
  if(Object.hasOwn(plan,'playFocus')&&plan.playFocus!=='auto'&&!setPlays.includes(plan.playFocus))throw Error('Invalid playFocus');
  if(plan.defense==='double'){
    if(!Object.hasOwn(plan,'doubleTarget')||typeof plan.doubleTarget!=='string'||!opposing.includes(plan.doubleTarget))throw Error('doubleTarget must name an opponent');
  }else if(Object.hasOwn(plan,'doubleTarget'))throw Error('doubleTarget requires double defense');
  const mp=plan.matchups||{};
  const defenders=Object.values(mp);
  if(Object.keys(mp).some(n=>!opposing.includes(n))||defenders.some(n=>!a.includes(n))||new Set(defenders).size!==defenders.length)throw Error('Invalid independent defensive assignments');
  for(const k of ['timeoutRun','timeoutDeficit','timeoutCooldown'])if(plan[k]!=null&&(!Number.isFinite(plan[k])||plan[k]<0))throw Error('Invalid '+k);
  if(plan.lateFoul!=null&&typeof plan.lateFoul!=='boolean')throw Error('lateFoul boolean required');
  if(plan.playerTactics!==undefined){
    if(!plan.playerTactics||typeof plan.playerTactics!=='object'||Array.isArray(plan.playerTactics))throw Error('Invalid player tactics');
    for(const [id,z] of Object.entries(plan.playerTactics)){
      if(!a.includes(id)||!z||typeof z!=='object'||Array.isArray(z)||Object.keys(z).some(k=>!['role','usage','attackTarget','playbook','finish','mark','attackPoints','defensePoints','saving'].includes(k)))throw Error('Invalid player tactic');
      if(!['balanced','organize','spacer','cutter','roller','post'].includes(z.role)||!['low','normal','high'].includes(z.usage))throw Error('Unsupported player tactical option');
      if(Object.hasOwn(z,'saving')&&(z.saving!==true||!view.ownRoster[roster.indexOf(id)].pacingCore||!Object.hasOwn(z,'attackPoints')))throw Error('Invalid player conservation');
      if((Object.hasOwn(z,'attackPoints')||Object.hasOwn(z,'defensePoints'))&&!validPoints(z,view.ownRoster[roster.indexOf(id)].effortPool))throw Error('Invalid participation budget');
      for(const key of ['finish','mark'])if(Object.hasOwn(z,key)&&(!Number.isInteger(z[key])||z[key]<1||z[key]>5))throw Error('Invalid tactical tendency');
      if(z.attackTarget!=null&&z.attackTarget!==''&&!opposing.includes(z.attackTarget))throw Error('Invalid offensive mismatch target');
      if(Object.hasOwn(z,'playbook')){
        const book=z.playbook;
        if(!canCallPlays(view.ownRoster[roster.indexOf(id)]))throw Error('Only a playmaker may use a playbook');
        if(!validPlaybook(view.ownRoster[roster.indexOf(id)],book))
          throw Error('Invalid playbook: choose 2–'+courtBrain(view.ownRoster[roster.indexOf(id)]).maxPlays+' distinct set plays for this level');
      }
    }
  }

  return structuredClone(plan);
}
/** Deterministic starter coach for repeatable local demos; not an LLM. */
export function ruleCoach(style='balanced',automatic=false) {
 return async function choose(view) {
  const {quarter,clock,ownRoster,ownStats,ownEnergy,side,score}=view;
  const eligible=eligibleIndices(ownStats).map(i=>ownRoster[i]);
  const late=quarter>=4&&clock<=360, first=clock>360||late;
  const bench=ownRoster.slice(5);
  let rotation=first?ownRoster.slice(0,5):bench.slice(0,5);
  if(!first&&quarter===2&&bench.length>5)rotation=[...bench.slice(0,4),bench[5]];
  if(!first&&quarter===3&&bench.length>6)rotation=[...bench.slice(0,4),bench[6]];
  // Demo rosters specify a starting and reserve unit. The easy NPC has
  // no such ordering contract and chooses a fresh unit by position.
  const wanted=assignFive(eligible,(p,k)=>30*positionFit(p,k)+ownEnergy[ownRoster.indexOf(p)]+
    (automatic?(Math.max(...p.r)+Math.max(...p.d))*.2:rotation.includes(p)?150:0)).map(p=>p.n);
  const ball=wanted.map(n=>ownRoster.find(p=>p.n===n)).sort((a,b)=>(b.pass+b.handle)-(a.pass+a.handle));
  const trailing=score[1-side]-score[side];
  let emphasis=style==='space'?'perimeter':style==='post'?'post':'balanced';
  if(late&&trailing>=8)emphasis='perimeter';
  const plan={lineup:wanted,pace:trailing>=12?1:0,emphasis,defense:style==='post'?'help':'stay',crash:'balanced',
    handler:ball[0].n,secondary:ball[1].n,matchups:{},timeoutRun:8,timeoutDeficit:12,timeoutCooldown:150,
    lateFoul:quarter>=4&&trailing>0&&trailing<=6,reason:'rule-based rotation and tactical preference'};
  if(canCallPlays(ball[0]))plan.playerTactics={[ball[0].n]:{role:'organize',usage:'normal',playbook:authorizedBook(ball[0],['roll','pop','offball'])}};
  return plan;
 };
}
