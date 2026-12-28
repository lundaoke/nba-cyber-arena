import { loadRosters,seeds } from '../src/data.mjs';
import { playGame,summarize } from '../src/simulate.mjs';
import { ruleCoach } from '../src/coach.mjs';
const args=process.argv.slice(2),v=name=>args.includes(name)?args[args.indexOf(name)+1]:undefined;
const config=args.includes('--league')?'example-league':(v('--roster')||'example-duel');
const r=loadRosters(config),pairs=args.includes('--league')?[[0,1],[1,2],[2,0]]:[[0,1]];
const seedOverride=v('--seed')==null?null:Number(v('--seed'));
const standings=r.map((_,i)=>({team:i+1,w:0,l:0,pf:0,pa:0,net:0}));
for(let n=0;n<pairs.length;n++){
 const [a,b]=pairs[n],seed=seedOverride==null?(pairs.length===1?seeds.exampleMatch:seeds.exampleLeague[n]):seedOverride+n;
 const game=await playGame({teams:[r[a],r[b]],seed,coaches:[ruleCoach(a===0?'space':a===2?'post':'balanced'),ruleCoach(b===0?'space':b===2?'post':'balanced')]});
 const teams=[a+1,b+1];for(let k=0;k<2;k++){const z=standings[teams[k]-1];z.w+=game.winner===k?1:0;z.l+=game.winner===k?0:1;z.pf+=game.score[k];z.pa+=game.score[1-k];z.net=z.pf-z.pa}
 if(args.includes('--json'))console.log(JSON.stringify({teams,...game},null,2));
 else {console.log('Teams',teams,'seed',seed,'score',game.score.join('–'));console.table(game.quarters.map(x=>({quarter:x.quarter,A:x.points[0],B:x.points[1]})));console.table(summarize(game));if(args.includes('--trace'))for(const z of game.history.slice(0,18)){console.log(z.clock,z.events?.map(e=>e.trace?.join(' → ')??e.event).join(' | '));}}
}
if(pairs.length>1){standings.sort((a,b)=>b.w-a.w||b.net-a.net||b.pf-a.pf);console.table(standings)}
