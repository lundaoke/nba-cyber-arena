import test from 'node:test';
import assert from 'node:assert/strict';
import { database } from '../src/data.mjs';
import { createEngine } from '../src/engine.mjs';
import { publicView, validatePlan } from '../src/coach.mjs';
import { storyRosters, storyLineups } from '../src/story-rosters.mjs';
import { storyRosters2026, storyLineups2026 } from '../src/story-rosters-2026.mjs';
import { storyRostersClassics, storyLineupsClassics } from '../src/story-rosters-classics.mjs';

const pool=database.players;
const lineups={...storyLineups,...storyLineups2026,...storyLineupsClassics};
const cards={...storyRosters(pool),...storyRosters2026(pool),...storyRostersClassics(pool)};
const groups=[
  ['LAL','UTA',2016,[9],[9]],
  ['CLE','GSW',2016,[13,13,13,10,12,12,8],[13,12,13,11,12,13,10]],
  ['NYK','SAS',2026,[10,9,11,12,12],[10,10,9,9,9]],
  ['DAL11','MIA11',2011,[10],[8]],
  ['MIA13','SAS13',2013,[8],[9]]
];
const appearances=(team,id)=>lineups[team].map((row,i)=>row.includes(id)?String(i+1):'').join('');
const card=(team,id)=>cards[team].find(p=>p.n===id);

for(const [a,b,year,na,nb] of groups)test(a+' / '+b+' only field verified players and valid positional starters',()=>{
  for(const [team,counts] of [[a,na],[b,nb]]){
    const games=lineups[team],roster=cards[team];
    assert.deepEqual(games.map(row=>row.length),counts);
    assert.deepEqual(new Set(games.flat()),new Set(roster.map(p=>p.n)));
    assert.equal(new Set(games.flat()).size,roster.length);
    assert.ok(Object.isFrozen(games)&&games.every(row=>Object.isFrozen(row)));
    for(const p of roster){
      assert.ok(p.cn&&p.fullName&&p.canonicalId);
      assert.equal(p.yearEnd,year);
      assert.equal(p.season,(year-1)+'–'+String(year).slice(-2));
      assert.ok(p.pos.length&&p.pos.every(x=>Number.isInteger(x)&&x>=0&&x<=4));
      for(const k of ['r','d','w'])assert.equal(p[k].length,4);
      assert.equal(p.w.reduce((sum,v)=>sum+v,0),100);
      assert.ok([...p.r,...p.d,...p.w,p.pass,p.handle,p.reb,p.stam,p.recovery,p.draw].every(x=>Number.isFinite(x)&&x>=0&&x<=100));
      assert.ok(p.ft>0&&p.ft<=1);
      if(pool[p.n])assert.equal(p.canonicalId,pool[p.n].canonicalId??p.n);
    }
  }
  for(let i=0;i<na.length;i++){
    const teams=[a,b].map(team=>lineups[team][i].map(n=>card(team,n)));
    assert.equal(new Set(teams.flat().map(p=>p.n)).size,na[i]+nb[i]);
    const G=createEngine(teams),s=G.start(G.make(1000+i));
    const plans=teams.map((t,side)=>{
      assert.ok(t.slice(0,5).every((p,slot)=>p.pos.includes(slot)));
      return validatePlan({lineup:t.slice(0,5).map(p=>p.n),pace:0,defense:'stay',emphasis:'balanced',crash:'balanced'},
        publicView(s,teams,side,'opening'));
    });
    const possession=G.play(s,plans);
    assert.deepEqual(possession.lineup,plans.map(p=>p.lineup));
    G.validate(s);
  }
});

test('2016 differentiates injury, suspension, bench return and brief appearances',()=>{
  assert.deepEqual(lineups.LAL[0].slice(0,5),['dangelo_russell','jordan_clarkson','Kobe','julius_randle','roy_hibbert']);
  assert.deepEqual(lineups.UTA[0].slice(0,5),['shelvin_mack','rodney_hood','gordon_hayward','trey_lyles','jeff_withey']);
  assert.equal(appearances('UTA','rudy_gobert'),'');
  assert.equal(cards.CLE.length,14);assert.equal(cards.GSW.length,14);
  const cle={Love:'124567',jordan_mcrae:'3',channing_frye:'1234',dahntay_jones:'123456',
    matthew_dellavedova:'123456',james_jones:'12356',timofey_mozgov:'12356',mo_williams:'123567'};
  const gsw={draymond_green:'123467',andrew_bogut:'12345',james_michael_mcadoo:'456',brandon_rush:'12356',
    anderson_varejao:'134567',leandro_barbosa:'123567',ian_clark:'1236',marreese_speights:'1234567'};
  for(const [team,rows] of [['CLE',cle],['GSW',gsw]])for(const [n,games] of Object.entries(rows)){
    assert.equal(appearances(team,n),games,n);
  }
  assert.ok(lineups.CLE[3].indexOf('Love')>=5);
  assert.deepEqual(lineups.CLE.map(ids=>ids[3]),['Love','Love','LeBron','LeBron','Love','Love','Love']);
  assert.deepEqual(lineups.GSW.map(ids=>ids[4]),[...Array(5).fill('andrew_bogut'),'draymond_green','festus_ezeli']);
  assert.equal(lineups.GSW[4][2],'andre_iguodala');
  const green=card('GSW','draymond_green');
  assert.ok(green.pass>green.handle&&green.d.every(x=>x>=90)&&green.r[2]>=86);
});

test('2026 Finals have exactly five games and preserve short rotations',()=>{
  assert.equal(cards.NYK.length,12);assert.equal(cards.SAS.length,10);
  assert.equal(appearances('NYK','jordan_clarkson'),'1345');
  assert.equal(appearances('NYK','jeremy_sochan'),'345');
  assert.equal(appearances('NYK','ariel_hukporti'),'45');
  assert.equal(appearances('SAS','harrison_barnes'),'12');
  for(const team of ['NYK','SAS'])for(const row of lineups[team]){
    assert.deepEqual(row.slice(0,5),lineups[team][0].slice(0,5));
  }
});

test('single-game classics distinguish starters from finishers and DNPs',()=>{
  assert.deepEqual(lineups.DAL11[0].slice(0,5),['Jason Kidd','deshawn_stevenson','shawn_marion','Dirk','tyson_chandler']);
  assert.ok(lineups.DAL11[0].indexOf('jason_terry')>=5);
  assert.equal(lineups.MIA11[0][0],'mike_bibby');
  assert.equal(lineups.MIA13[0][4],'chris_bosh');
  assert.ok(lineups.MIA13[0].indexOf('Ray Allen')>=5);
  assert.equal(appearances('MIA13','udonis_haslem'),'');
  assert.equal(lineups.SAS13[0][4],'Duncan');
  assert.equal(appearances('SAS13','matt_bonner'),'1');
});

test('edition mutations never leak to stock, other seasons or a second session',()=>{
  const before=structuredClone(pool.Kobe),old=storyRosters(pool);
  const kobe=old.LAL.find(p=>p.n==='Kobe');
  assert.notDeepEqual(kobe.r,pool.Kobe.r);
  kobe.r[0]=0;kobe.w[2]=0;kobe.pos.length=0;
  assert.deepEqual(pool.Kobe,before);
  assert.deepEqual(storyRosters(pool).LAL,cards.LAL);
  assert.notDeepEqual(card('MIA11','LeBron').w,card('MIA13','LeBron').w);
  assert.notDeepEqual(card('GSW','harrison_barnes').r,card('SAS','harrison_barnes').r);
  assert.notDeepEqual(card('LAL','jordan_clarkson').d,card('NYK','jordan_clarkson').d);
});
