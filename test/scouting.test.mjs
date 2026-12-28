import test from 'node:test';
import assert from 'node:assert/strict';
import { abilityLevel, abilityTag, filterPlayers, recommendPlayers, SKILLS, roleLabel } from '../web/scouting.js';
import { database } from '../src/data.mjs';
const cards=Object.values(database.players).map(p=>({...p,id:p.n}));
test('qualitative bands preserve boundaries and missing values without disclosing numeric ability',()=>{
 for(const [value,label] of [[100,'顶尖'],[95,'顶尖'],[94,'精通'],[88,'精通'],[87,'优秀'],[80,'优秀'],[79,'良好'],[70,'良好'],[69,'一般'],[0,'一般'],[undefined,'未知'],[null,'未知'],[NaN,'未知'],[-1,'未知'],[101,'未知']])assert.equal(abilityLevel(value).label,label);
 const p={r:[97,81,88,55],d:[86,88,77,60],pass:99,reb:92};
 assert.equal(abilityTag(p,'three').label,'精通−');
 assert.equal(abilityTag(p,'playmaking').label,'顶尖+');
 assert.equal(abilityTag(p,'rimProtection').label,'良好');
 assert.equal(abilityTag(p,'reb'),null);
 assert.equal(Object.keys(abilityTag(p,'three')).sort().join(','),'description,label,level,skillId,skillLabel');
 assert.equal(SKILLS.length,10);
});
test('all filters compose and the original legal pool is never expanded',()=>{
 const [a,b,c]=[
  {id:'a',cn:'甲',season:'2000–01',decade:2000,basketballCountry:'USA',nationalities:['USA','CAN'],pos:[0],profile:{role:'creator',strengths:'挡拆组织'},r:[80,80,97,75],valueScore:5},
  {id:'b',cn:'乙',season:'2007–08',decade:2000,basketballCountry:'USA',nationalities:['USA'],pos:[0],profile:{role:'creator'},r:[80,80,89,75],valueScore:6},
  {id:'c',cn:'丙',season:'2010–11',decade:2010,basketballCountry:'CAN',nationalities:['CAN'],pos:[1],profile:{role:'shooter'},r:[80,80,99,75],valueScore:4}
 ];
 const pool=[a,b,c];
 assert.deepEqual(filterPlayers(pool,{query:'挡拆',position:'0',decade:'2000',country:'CAN',role:'creator',skill:'three',level:'elite',minValue:'4.5',maxValue:'5.5'}).map(p=>p.id),['a']);
 assert.deepEqual(filterPlayers(pool,{skill:'three',level:'expert'}).map(p=>p.id),['a','b','c']);
 assert.deepEqual(filterPlayers(pool,{minValue:'7',maxValue:'6'}),[]);
 assert.deepEqual(filterPlayers(pool,{position:'0',query:'丙'}),[]);
 assert.deepEqual(filterPlayers([b],{query:'甲'}),[]);
 assert.deepEqual(filterPlayers(pool,{country:'CAN'}).map(p=>p.id),['a','c']);
 assert.deepEqual(filterPlayers(pool,{}),pool);
 assert.equal(roleLabel(a),'组织核心');
 const incomplete={...a,r:null,valueScore:null};
 assert.deepEqual(filterPlayers([incomplete],{skill:'three',level:'ordinary'}),[]);
 assert.deepEqual(filterPlayers([incomplete],{skill:'three',level:'unknown'}),[incomplete]);
 assert.deepEqual(filterPlayers([incomplete],{minValue:'0.5'}),[]);
});
test('recommendations prioritize a true positional deficit and budget fit; remain legal, deterministic, nonmutating',()=>{
 const make=(id,pos,skills,cost)=>({id,pos,r:[skills,skills,skills,skills],d:[skills,skills,skills,skills],pass:skills,reb:skills,valueScore:cost});
 const own=[make('pg',[0],94,8),make('sg',[1],94,8),make('sf',[2],94,8),make('pf',[3],94,8)];
 const center=make('legal-center',[4],86,2.5),guard=make('legal-guard',[0],99,10);
 const available=[center,guard],snapshot=structuredClone({own,available});
 const picks=recommendPlayers(available,own,{remainingBudget:8,rosterSize:6});
 assert.equal(picks[0].player.id,'legal-center');
 assert.ok(picks[0].reasons.some(x=>x.includes('中锋')));
 assert.ok(picks[0].reasons.some(x=>x.includes('分')&&x.includes('预算')));
 assert.ok(picks.every(x=>available.includes(x.player)&&x.reasons.length<=3));
 assert.ok(picks.every(x=>!Object.hasOwn(x,'score')));
 assert.deepEqual({own,available},snapshot);
 assert.deepEqual(recommendPlayers(available,own,{remainingBudget:8,rosterSize:6}),picks);
 assert.deepEqual(recommendPlayers([],own),[]);
 assert.equal(recommendPlayers(available,[],{limit:1}).length,1);
});
test('actual database recommendations contain unique legal selections only',()=>{
 const legal=cards.filter(p=>p.basketballCountry!=='USA');
 const roster=[cards.find(p=>p.n==='Jordan'),cards.find(p=>p.n==='LeBron')].filter(Boolean);
 const picks=recommendPlayers(legal,roster,{limit:5});
 assert.equal(picks.length,5);assert.equal(new Set(picks.map(x=>x.player.id)).size,5);
 assert.ok(picks.every(x=>legal.includes(x.player)));
 assert.ok(picks.every(x=>x.reasons.every(r=>!/[0-9]{2,}/.test(r))));
});
test('redacted public roster cards with qualitative grades retain filtering and recommendation behavior',()=>{
 const publicCard=(id,pos,three,nationalities,basketballCountry)=>({id,cn:id,pos,nationalities,basketballCountry,decade:2020,valueScore:3,abilityLevels:{three,playmaking:'expert',perimeter:'good',rimProtection:'excellent',rebounding:'elite',rim:'good'}});
 const a=publicCard('双国籍',[2],'elite',['USA','CAN'],'USA'),b=publicCard('加拿大',[4],'ordinary',['CAN'],'USA'),c=publicCard('无国籍数据',[0],'expert',[],'USA');
 assert.equal(abilityTag(a,'three').label,'顶尖');
 assert.deepEqual(filterPlayers([a,b,c],{country:'USA'}),[a,c]);
 assert.deepEqual(filterPlayers([a,b,c],{country:'CAN'}),[a,b]);
 assert.deepEqual(filterPlayers([a,b,c],{skill:'three',level:'expert'}),[a,c]);
 const picks=recommendPlayers([a,b,c],[],{limit:3});
 assert.equal(picks.length,3);
 assert.ok(picks.some(x=>x.reasons.some(r=>/三分|篮板|组织|护筐/.test(r))));
 assert.ok(picks.every(x=>!Object.hasOwn(x,'score')));
});
