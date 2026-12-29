import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../src/data.mjs';
import {careerDeck} from '../src/career-deck.mjs';
import {seasonLeague} from '../src/career-league.mjs';

const deck=careerDeck(database.players);

test('league membership and identity are consistent in all 23 seasons',()=>{
  for(let y=2004;y<=2026;y++){
    const {names,east,west,teams}=seasonLeague(deck,y,42);
    assert.equal(east.length,15);
    assert.equal(west.length,y===2004?14:15);
    const codes=[...east,...west];
    assert.equal(new Set(codes).size,codes.length);
    assert.deepEqual(new Set(Object.keys(teams)),new Set(codes));
    assert.deepEqual(new Set(Object.keys(names)),new Set(codes));
    const identity=new Set(),players=new Set(),madeUp=new Set();
    for(const code of codes){
      assert.ok(names[code]&&teams[code].length>=8);
      if(deck.teams[y][code])assert.deepEqual(teams[code],deck.teams[y][code]);
      for(const [i,p] of teams[code].entries()){
        assert.ok(!identity.has(p.canonicalId)&&p.canonicalId!=='lebron_james');
        assert.ok(!players.has(p.n)&&p.n!=='LeBron');
        identity.add(p.canonicalId);players.add(p.n);
        assert.equal(p.yearEnd,y);
        if(i<5)assert.ok(p.pos.includes(i));
        if(!p.fictional)continue;
        assert.ok(p.cn&&!p.cn.includes('undefined')&&!madeUp.has(p.cn));
        madeUp.add(p.cn);
        assert.equal(p.team,code);
        assert.match(p.profile.context,/虚构/);
        for(const a of [p.r,p.d,p.w])assert.equal(a.length,4);
        assert.ok([...p.r,...p.d,...p.w,p.pass,p.handle,p.stam,p.recovery,p.draw,p.reb]
          .every(v=>Number.isFinite(v)&&v>=0&&v<=100));
        assert.ok(p.ft>0&&p.ft<=1);
        assert.equal(p.w.reduce((a,b)=>a+b,0),100);
      }
    }
    assert.ok(madeUp.size>0);
    for(const rivals of Object.values(deck.rivals[y]))for(const code of rivals)assert.ok(teams[code]);
  }
});

test('expansion, conference change, temporary home and franchise names follow the season',()=>{
  const year=y=>seasonLeague(deck,y,7);
  assert.ok(year(2004).east.includes('NOH'));
  assert.ok(!year(2004).teams.CHA);
  assert.ok(year(2005).west.includes('NOH')&&year(2005).east.includes('CHA'));
  for(const y of [2006,2007])assert.ok(year(y).west.includes('NOK')&&!year(y).teams.NOH);
  assert.ok(year(2008).west.includes('NOH')&&year(2008).west.includes('SEA'));
  assert.ok(year(2009).west.includes('OKC')&&!year(2009).teams.SEA);
  assert.ok(year(2012).east.includes('NJN')&&!year(2012).teams.BKN);
  assert.ok(year(2013).east.includes('BKN')&&!year(2013).teams.NJN);
  assert.equal(year(2013).names.NOH,'新奥尔良黄蜂');
  assert.equal(year(2014).names.NOP,'鹈鹕');
  assert.equal(year(2014).names.CHA,'山猫');
  assert.equal(year(2015).names.CHA,'黄蜂');
  assert.equal(year(2018).names.DAL,'独行侠');
});

test('fixed seeds reproduce independent teams and preserve supplied real cards',()=>{
  const a=seasonLeague(deck,2007,77),b=seasonLeague(deck,2007,77),c=seasonLeague(deck,2007,78);
  assert.deepEqual(a,b);
  assert.notDeepEqual(a.teams.UTA,c.teams.UTA);
  assert.deepEqual(a.teams.SAS,c.teams.SAS);
  assert.ok(a.teams.MIA.some(p=>p.n==='Shaq'&&!p.fictional));
  assert.ok(a.teams.LAL.some(p=>p.n==='Kobe'&&!p.fictional));
  assert.ok(a.teams.UTA.every(p=>p.fictional));
  a.teams.CLE[0].r[0]=0;
  a.teams.UTA[0].w[0]=0;
  assert.deepEqual(b,seasonLeague(deck,2007,77));
  const custom={teams:{2007:{...deck.teams[2007],UTA:[database.players.LeBron]}}};
  assert.deepEqual(seasonLeague(custom,2007,77).teams.UTA,b.teams.UTA);
  assert.throws(()=>seasonLeague(deck,2003,9));
  assert.throws(()=>seasonLeague(deck,2027,9));
  assert.throws(()=>seasonLeague(deck,2007,'77'));
});
