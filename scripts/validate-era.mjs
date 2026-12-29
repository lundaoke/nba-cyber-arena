import {parseArgs} from 'node:util';
import {resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
const {values}=parseArgs({options:{root:{type:'string'}}});
const dir=resolve(values.root??fileURLToPath(new URL('..',import.meta.url)));
const load=name=>import(pathToFileURL(resolve(dir,'src',name+'.mjs')));
const {createEngine}=await load('engine'),{database}=await load('data');
const profile=await load('shot-profile');
const support=['Chris Paul','Klay','Tatum','Dirk'];
const opponent=['West','Harden','Rick Barry','Durant','Robinson'];
const runs=[];
const samples=256;
for(const id of ['yao_ming','Garnett','Shaq','Kareem','Lamar Odom','brook_lopez']){
 const player=database.players[id==='Lamar Odom'?'lamar_odom':id];
 const projected=profile.projectedShooter?.(player)??player;
 for(const attack of ['roll','pop'])for(const simulation of ['classic','spatial']){
  const teams=[[...support,player.n],opponent].map(ids=>ids.map(n=>database.players[n]));
  const g=createEngine(teams,{},{simulation,halfCourt:true});
  const line=teams[0].map(p=>p.n);
  const plans=[{lineup:line,handler:line[0],pace:0,emphasis:attack==='roll'?'balanced':'perimeter',crash:'balanced',
     playFocus:attack,defense:'stay',playerTactics:{[player.n]:{role:attack==='roll'?'roller':'spacer',usage:'normal'}}},
    {lineup:opponent,defense:'drop',pace:0,emphasis:'balanced',crash:'balanced'}];
  let fga=0,threes=0,threeMakes=0;
  for(let i=1;i<=samples;i++){
   const s=g.make(Math.imul(0x9e3779b9,i)>>>0);
   g.play(s,plans,false);g.validate(s);
   const a=s.stats[0][4];fga+=a.fga;threes+=a.tpa;threeMakes+=a.tpm;
  }
  runs.push({player:player.n,simulation,attack,base:player.r[2],rating:projected.r[2],
   weight:projected.w[2],fga,threes,threeMakes});
 }
}
console.log(JSON.stringify({samples,opponent,support,runs},null,2));
