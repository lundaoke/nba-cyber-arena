import { createEngine } from '../src/engine.mjs';
import { loadRosters,seeds } from '../src/data.mjs';
const args=process.argv.slice(2),i=args.indexOf('--games'),total=i<0?72:Number(args[i+1]);if(!Number.isInteger(total)||total<3||total%3)throw Error('--games must be positive multiple of 3');
const R=loadRosters('example-league'),pairs=[[0,1],[1,2],[2,0]],report={games:0,totalPts:0,totalPoss:0,subtypes:{},actions:{},shotTypes:{},passTurnovers:0,traceErrors:0};
for(const pair of pairs){const teams=pair.map(i=>R[i]),G=createEngine(teams);for(let n=0;n<total/3;n++){
 const s=G.start(G.make((Math.imul(n+1,Number(seeds.validation.stepMultiplicative))+seeds.validation.base+pair[0]*97665)>>>0||1));
 do{while(s.clock>0){const half=s.clock>360,P=teams.map((t,i)=>({lineup:t.slice(half?0:5,half?5:10).map(p=>p.n),pace:0,emphasis:['balanced','perimeter','post','rim'][n%4],defense:['stay','help','switch','drop'][(n+i)%4],crash:'balanced'}));
 const r=G.play(s,P,false);
 for(const e of r.events){if(e.reason==='传球路线被破坏')report.passTurnovers++;
  if(e.event==='shot'){report.subtypes[e.subtype]=(report.subtypes[e.subtype]||0)+1;report.actions[e.tactic]=(report.actions[e.tactic]||0)+1;
   const z=report.shotTypes[e.type]??={release:0,attempt:0,made:0,expectedPoints:0,points:0};z.release++;z.attempt+=e.made||!e.foul?1:0;z.made+=e.made?1:0;z.expectedPoints+=e.prob*(e.foul?1:1-e.blockP)*(e.type==='三分'?3:2);z.points+=e.points;
   if(e.trace.length!==9||e.reads<1||e.reads>3||!G.subNames.includes(e.subtype))report.traceErrors++;
  }
 }
 }G.validate(s)}while(G.advance(s));report.games++;report.totalPts+=s.score[0]+s.score[1];report.totalPoss+=s.poss[0]+s.poss[1];
}}
report.pointsPer100=100*report.totalPts/report.totalPoss;
if(report.traceErrors||Object.keys(report.subtypes).length!==13)throw Error('Trace or coverage invariant failed '+JSON.stringify(report));
console.log(JSON.stringify(report,null,2));
