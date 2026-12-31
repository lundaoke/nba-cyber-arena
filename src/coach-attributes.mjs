/** Historical-style coaching estimates. No player rating or match probability is changed here. */
export const COACH_ATTRIBUTES=Object.freeze([
 {id:'offense',name:'进攻构建',description:'识别进攻与防守错位，选择更合适的进攻侧重点。'},
 {id:'defense',name:'防守布置',description:'识别对方射手与内线威胁，调整合法防守策略。'},
 {id:'adaptability',name:'临场应变',description:'落后及遭遇不利对位时更早改变既定打法。'},
 {id:'stars',name:'巨星使用',description:'优先安排合适的核心，调整核心球权与攻坚职责。'},
 {id:'teamwork',name:'团队融合',description:'兼顾位置适配与角色球员参与，强化传切配合。'},
 {id:'rotation',name:'轮换管理',description:'权衡体能、出场负荷、犯规和阵容连续性。'},
 {id:'morale',name:'心理激励',description:'适时使用合法暂停打断对手得分势头。'},
 {id:'clutch',name:'关键时刻',description:'比分胶着及末段更合理地使用最佳阵容和追分策略。'}
].map(Object.freeze));
// Values are game interpretations, not measurements, official grades or historical rankings.
const rows={
 auerbach:[90,92,88,90,96,90,96,94],jackson:[96,87,91,98,97,86,97,96],
 popovich:[94,96,98,83,98,96,91,96],riley:[89,97,91,94,90,86,96,95],
 kerr:[96,90,89,94,97,92,91,92],daly:[87,97,91,89,91,88,95,94],
 brown:[86,96,92,82,93,90,89,91],sloan:[94,91,84,90,93,84,86,88],
 nelson:[96,78,93,86,92,91,86,86],spoelstra:[93,96,98,89,95,95,92,95],
 wilkins:[89,87,89,88,92,89,89,89],ramsay:[91,86,90,86,94,93,88,89],
 jones:[89,90,86,94,90,85,93,91],holzman:[89,93,90,85,96,93,92,90],
 rivers:[86,86,79,92,84,79,93,78],carlisle:[93,91,97,89,92,93,87,93],
 adelman:[95,85,89,87,95,87,86,88],dantoni:[98,74,85,93,92,77,85,85],
 thibodeau:[72,98,83,87,84,70,91,86],tomjanovich:[91,90,88,93,91,88,94,93],
 karl:[92,83,88,87,90,92,86,82],budenholzer:[92,93,82,84,92,95,85,83],
 lue:[88,88,96,94,87,89,91,94],walton:[69,70,67,60,83,86,75,66],grandma:[65,65,60,99,66,64,90,75]
};
const neutral=[80,80,80,80,80,80,80,80];
export function coachAbilities(id,focus=null){
 if(focus!==null&&!COACH_ATTRIBUTES.some(x=>x.id===focus))throw Error('未知教练能力强化方向');
 const values=rows[id]??neutral;
 return Object.fromEntries(COACH_ATTRIBUTES.map((x,i)=>{
  const base=values[i],bonus=x.id===focus?Math.min(100-base,Math.max(0,Math.round(4+(base-40)*.10))):0;
  return [x.id,{base,effective:base+bonus,bonus}];
 }));
}
const grade=v=>v>=95?'顶尖':v>=88?'精通':v>=80?'优秀':v>=70?'良好':'一般';
export function coachAbilityCards(id,focus=null){
 const a=coachAbilities(id,focus);
 return COACH_ATTRIBUTES.map(x=>({...x,baseGrade:grade(a[x.id].base),grade:grade(a[x.id].effective),focused:x.id===focus,improved:a[x.id].bonus>0}));
}
export const DIRECTIVE_FOCUS=Object.freeze({trust:null,rest:'rotation',paint:'offense',rebound:'defense',three:'offense',arc:'defense',tempo:'offense',control:'adaptability',depth:'teamwork',win:'clutch',star:'stars',morale:'morale',teamwork:'teamwork',defensive:'defense',adaptive:'adaptability',offensive:'offense'});

/** Walton easter egg applies only to a fresh match snapshot of low-value role players. */
export function waltonRoleBoost(player){
 if(!Number.isFinite(player.valueScore)||player.valueScore<0||player.valueScore>2)return player;
 const boost=x=>Math.min(100,Math.round(x*1.10));
 const p={...player,r:player.r.map(boost),d:player.d.map(boost),w:[...player.w]};
 for(const key of ['pass','handle','reb','draw','stam','recovery'])if(Number.isFinite(p[key]))p[key]=boost(p[key]);
 if(Number.isFinite(p.ft))p.ft=Math.min(.99,p.ft*1.10);
 p.ratingNotice=[p.ratingNotice,'沃顿彩蛋：身价≤2.0，单场属性+10%（专项上限100）'].filter(Boolean).join('；');
 p.coachPerk='walton-role-boost';
 return p;
}

export const WALTON_MAX_BOOSTED=3;
export function waltonBoostRoster(roster,seed){
 const candidates=roster.filter(p=>Number.isFinite(p.valueScore)&&p.valueScore>=0&&p.valueScore<=2).sort((a,b)=>a.n.localeCompare(b.n));
 let rng=(seed>>>0)||1;
 const selected=new Set();
 while(candidates.length&&selected.size<WALTON_MAX_BOOSTED){
  rng^=rng<<13;rng^=rng>>>17;rng^=rng<<5;
  const i=Math.floor((rng>>>0)/4294967296*candidates.length);
  selected.add(candidates.splice(i,1)[0].n);
 }
 return roster.map(p=>selected.has(p.n)?waltonRoleBoost(p):p);
}
