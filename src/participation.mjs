// Participation is a ceiling, not a spending target. These are game tiers.
export function participationPool(p,top=false){
 const v=p.valueScore??0;
 if(v>=9.5)return 18;
 if(top||v>=7.5)return 17;
 if(v>=6.5)return 16;
 if(v>=5)return 15;
 return Math.min(14,10+Math.max(0,Math.round((v-2.5)*2)));
}
export function validPoints(row,pool){
 const values=[row.attackPoints,row.defensePoints];
 return Number.isInteger(pool)&&pool>=10&&pool<=18&&values.every(v=>Number.isInteger(v)&&v>=0&&v<=10)&&values[0]+values[1]<=pool;
}
const bestTwo=values=>[...values].sort((a,b)=>b-a).slice(0,2).reduce((a,b)=>a+b,0)/2;
export function suggestedPoints(p,shift=0){
 const pool=p.effortPool??participationPool(p);
 const offense=Math.max(bestTwo(p.r),.6*p.pass+.4*p.handle);
 const defense=bestTwo(p.d);
 const lean=Math.min(offense,defense)>=90?0:Math.max(-3,Math.min(3,Math.round((offense-defense)/7)));
 const attackPoints=Math.min(10,Math.max(pool-10,Math.round(pool/2+lean+shift)));
 return {attackPoints,defensePoints:pool-attackPoints};
}
