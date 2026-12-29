import assert from 'node:assert/strict';
import test from 'node:test';
import {careerRoster,careerRivals,careerClubNames} from '../src/career-rosters.mjs';
import {database} from '../src/data.mjs';
import {createEngine} from '../src/engine.mjs';
import {publicView,validatePlan} from '../src/coach.mjs';

const pool=database.players,clubs=['CLE','MIA','LAL'];
const team=(code,year)=>careerRoster(pool,code,year);
const member=(code,year,id)=>team(code,year).find(p=>p.n===id);

test('all 23 seasons have three career clubs, playable opponents and no duplicate identities',()=>{
  const people=new Map();
  for(let year=2004;year<=2026;year++){
    const available=new Set(clubs),seen=new Set();
    for(const code of clubs){
      const rivals=careerRivals(year,code);
      assert.ok(rivals.length>=2&&!rivals.includes(code));
      assert.equal(new Set(rivals).size,rivals.length);
      for(const other of rivals)available.add(other);
    }
    for(const code of available){
      assert.ok(careerClubNames[code]);
      const roster=team(code,year);
      assert.ok(roster.length>=8&&roster.length<12);
      assert.ok(roster.slice(0,5).every((p,i)=>p.pos.includes(i)));
      for(const p of roster){
        assert.equal(p.team,code);
        assert.equal(p.yearEnd,year);
        assert.ok(p.cn&&p.fullName&&p.n&&p.canonicalId);
        assert.notEqual(p.n,'LeBron');
        assert.notEqual(p.canonicalId,'lebron_james');
        assert.ok(!seen.has(p.canonicalId),year+' '+p.n);
        seen.add(p.canonicalId);
        if(people.has(p.canonicalId))assert.equal(people.get(p.canonicalId),p.n);
        people.set(p.canonicalId,p.n);
        assert.equal(p.w.reduce((sum,x)=>sum+x,0),100);
        for(const list of [p.d,p.r,p.w])assert.equal(list.length,4);
        assert.ok([...p.d,...p.r,...p.w,p.stam,p.recovery,p.handle,p.pass,p.reb,p.draw]
          .every(n=>Number.isFinite(n)&&n>=0&&n<=100));
        assert.ok(p.ft>0&&p.ft<=1&&p.valueScore>0&&p.valueScore<=10);
        assert.ok(p.pos.length&&p.pos.every(i=>Number.isInteger(i)&&i>=0&&i<=4));
      }
    }
  }
});

test('2007 uses the actual Cleveland supporting cast and the San Antonio guard, wing and post roles',()=>{
  const cle=team('CLE',2007),sas=team('SAS',2007);
  assert.equal(careerRivals(2007,'CLE')[0],'SAS');
  assert.deepEqual(cle.slice(0,5).map(p=>p.n),['eric_snow','larry_hughes','sasha_pavlovic','drew_gooden','zydrunas_ilgauskas']);
  assert.ok(cle.some(p=>p.n==='anderson_varejao'));
  assert.ok(!cle.some(p=>['mo_williams','kyrie_irving','Love','Shaq'].includes(p.n)));
  assert.equal(sas[0].n,'tony_parker');
  assert.equal(sas[3].n,'Duncan');
  assert.ok(sas.slice(5).some(p=>p.n==='manu_ginobili'));
  assert.ok(sas[0].handle>sas[0].r[2]&&sas[3].r[3]>sas[3].r[2]);
  assert.ok(sas[2].d[0]>sas[2].handle);
  assert.ok(cle[4].r[1]>cle[4].r[2]&&cle[4].d[2]>cle[4].d[0]);
  assert.ok(member('CLE',2007,'daniel_gibson').w[2]>cle[0].w[2]);
});

test('season snapshots separate trades, career stages and historical opponents',()=>{
  for(const [year,club,rival] of [[2011,'MIA','DAL'],[2012,'MIA','OKC'],[2013,'MIA','SAS'],
    [2014,'MIA','SAS'],[2016,'CLE','GSW'],[2020,'LAL','MIA'],[2023,'LAL','DEN']]){
    assert.equal(careerRivals(year,club)[0],rival);
  }
  assert.ok(member('LAL',2004,'Shaq')&&!member('MIA',2004,'Shaq'));
  assert.ok(member('MIA',2005,'Shaq')&&!member('LAL',2005,'Shaq'));
  assert.ok(member('CLE',2010,'Shaq').stam<member('MIA',2005,'Shaq').stam);
  assert.ok(member('GSW',2017,'Durant')&&!member('GSW',2016,'Durant'));
  assert.ok(member('LAL',2024,'AD')&&!member('LAL',2025,'AD'));
  assert.ok(member('LAL',2025,'luka_doncic'));
  assert.ok(member('CLE',2026,'Harden')&&!member('CLE',2026,'darius_garland'));
  assert.throws(()=>careerRivals(2003,'CLE'));
  assert.throws(()=>team('CLE',2027));
  assert.throws(()=>team('__proto__',2007));
});

test('roster calls do not mutate stock, share ratings or let the caller reorder later rivals',()=>{
  const stock=structuredClone(pool.Duncan);
  const first=team('SAS',2007),snapshot=structuredClone(first);
  first[3].r[0]=0;first[3].w[0]=0;first[3].pos.length=0;first.reverse();
  assert.deepEqual(team('SAS',2007),snapshot);
  assert.deepEqual(pool.Duncan,stock);
  const archived=member('CLE',2016,'kyrie_irving');
  archived.r[0]=0;
  assert.ok(member('CLE',2016,'kyrie_irving').r[0]>0);
  const rivals=careerRivals(2007,'CLE');rivals.length=0;
  assert.ok(careerRivals(2007,'CLE').length>=2);
});

test('each club can field a legal opening five after the caller inserts the protagonist',()=>{
  for(let year=2004;year<=2026;year++)for(const code of clubs){
    const own=team(code,year);
    own.splice(2,0,structuredClone(pool.LeBron));
    for(const rival of careerRivals(year,code)){
      const playing=[own,team(rival,year)],G=createEngine(playing),s=G.start(G.make(year));
      const plans=playing.map((roster,t)=>validatePlan({
        lineup:(t?roster.slice(0,5):[own[0],own[1],own[2],own[4],own[5]]).map(p=>p.n),
        pace:0,defense:'stay',emphasis:'balanced',crash:'balanced'
      },publicView(s,playing,t,'opening')));
      G.play(s,plans,false);
      G.validate(s);
    }
  }
});
