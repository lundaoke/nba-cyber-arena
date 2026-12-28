import assert from 'node:assert/strict';
import {createEngine} from '../src/engine.mjs';
import {generateExampleRosters} from '../src/data.mjs';
import {pairEligible,synergyCatalog} from '../src/traits.mjs';
const count=Number(process.argv[2]??48);
if(!Number.isInteger(count)||count<6)throw Error('Specify at least six pairs');
const totals=Object.fromEntries(['off','on'].map(key=>[key,{points:0,possessions:0,activations:{},winsSide0:0}]));
for(let i=0;i<count;i++){
 const teams=generateExampleRosters({draftSeed:Math.imul(i+1,0x9e3779b9)>>>0||1});
 const original=structuredClone(teams);
 for(const enabled of [false,true]){
  const result=totals[enabled?'on':'off'],G=createEngine(teams,undefined,{synergies:enabled});
  const s=G.start(G.make((Math.imul(i+17,0x85ebca6b)>>>0)||1));
  do{
   while(s.clock>0){
    const start=s.clock>360?0:5;
    const plans=teams.map((t,j)=>({lineup:t.slice(start,start+5).map(p=>p.n),pace:i%3-1,emphasis:['balanced','perimeter','rim','post'][i%4],defense:['stay','help','switch','drop','zone23','hedge'][(i+j)%6],crash:'balanced',playFocus:['balanced','offball','roll','isolation','pop','handoff'][i%6]}));
    const frame=G.play(s,plans,false);const used=new Set();
    for(const a of frame.synergies??[]){
     assert.ok(enabled&&!used.has(a.team));used.add(a.team);
     assert.ok(synergyCatalog().some(d=>d.id===a.id));
     const roster=teams[a.team];
     assert.ok(pairEligible(a.id,roster.find(x=>x.n===a.actor),roster.find(x=>x.n===a.partner)));
     const snapshots=[frame.lineup,...frame.events.filter(e=>e.onCourt).map(e=>e.onCourt)];
     assert.ok(a.onCourt.includes(a.actor)&&a.onCourt.includes(a.partner)&&snapshots.some(lineup=>a.onCourt.every(id=>lineup[a.team].includes(id))),JSON.stringify(a));
     result.activations[a.id]=(result.activations[a.id]??0)+1;
    }
   }
   G.validate(s);
  }while(G.advance(s));
  result.points+=s.score[0]+s.score[1];result.possessions+=s.poss[0]+s.poss[1];result.winsSide0+=Number(s.score[0]>s.score[1]);
 }
 assert.deepEqual(teams,original);
}
for(const row of Object.values(totals))row.pointsPer100=+(100*row.points/row.possessions).toFixed(3);
assert.deepEqual(totals.off.activations,{});
console.log(JSON.stringify({pairedGames:count,totals,deltaPointsPer100:+(totals.on.pointsPer100-totals.off.pointsPer100).toFixed(3)},null,2));
