import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { database } from '../src/data.mjs';
import { countryEligibility } from '../src/draft.mjs';

const fixture=JSON.parse(readFileSync(new URL('../data/award-cohorts.json',import.meta.url),'utf8'));
const cards=Object.values(database.players);
const byCanonical=new Map(cards.map(p=>[p.canonicalId,p]));
const seasons=['2019–20','2020–21','2021–22','2022–23','2023–24','2024–25','2025–26'];
const categories=['all_star','all_nba_1','all_nba_2','all_nba_3','all_defensive_1','all_defensive_2'];
const family=kind=>kind==='all_star'?kind:kind.replace(/_\d$/,'');
const key=(season,kind,id)=>season+'|'+kind+'|'+id;
const source=(season,kind,id)=>kind==='all_star'?(fixture.allStarCommissionerAdditions[season]?.includes(id)?'all_star_2026_addition':fixture.sourceRefs.all_star_by_year[season]):fixture.sourceRefs[family(kind)];

test('2019–20 through 2025–26 official award cohorts retain complete year and tier counts',()=>{
 assert.deepEqual(Object.keys(fixture.cohorts),seasons);
 const expectedAllStars=[25,27,27,27,26,26,28];
 const unique=new Set();
 let starCount=0,nbaCount=0,defCount=0;
 for(const [i,season] of seasons.entries()){
  const cohort=fixture.cohorts[season];
  assert.deepEqual(Object.keys(cohort),categories);
  for(const cat of categories){
   const ids=cohort[cat];
   assert.equal(ids.length,cat==='all_star'?expectedAllStars[i]:5,season+' '+cat);
   assert.equal(new Set(ids).size,ids.length,season+' '+cat+' duplicate');
   for(const id of ids){
    unique.add(id);
    assert.ok(byCanonical.has(id),season+' '+cat+' missing '+id);
   }
   if(cat==='all_star')starCount+=ids.length;
   else if(cat.startsWith('all_nba'))nbaCount+=ids.length;
   else defCount+=ids.length;
  }
  for(const familyCats of [categories.slice(1,4),categories.slice(4,6)]){
   const ids=familyCats.flatMap(c=>cohort[c]);
   assert.equal(new Set(ids).size,ids.length);
  }
  for(const id of fixture.allStarInjuryReplacements[season]??[])assert.ok(cohort.all_star.includes(id));
  for(const id of fixture.allStarCommissionerAdditions[season]??[])assert.ok(cohort.all_star.includes(id));
 }
 assert.equal(starCount,186);
 assert.equal(nbaCount,105);
 assert.equal(defCount,70);
 assert.equal(unique.size,90);
});
test('catalog award honors and aggregate/individual tier tags exactly match source matrix',()=>{
 const expected=new Set();
 for(const [season,cohort] of Object.entries(fixture.cohorts)){
  for(const [kind,ids] of Object.entries(cohort)){
   for(const id of ids){
    const p=byCanonical.get(id);
    const honors=p.awardHonors.filter(a=>a.season===season&&a.kind===kind);
    assert.equal(honors.length,1,key(season,kind,id));
    assert.equal(honors[0].sourceRef,source(season,kind,id));
    assert.ok(p.sourceRefs.includes(honors[0].sourceRef));
    assert.ok(database.sources[honors[0].sourceRef]);
    assert.ok(p.categories.includes(kind)&&p.categories.includes(family(kind)));
    if(kind==='all_star'){
     const selection=fixture.allStarInjuryReplacements[season]?.includes(id)?'injury_replacement':fixture.allStarCommissionerAdditions[season]?.includes(id)?'commissioner_addition':undefined;
     assert.equal(honors[0].selection,selection);
    }
    expected.add(key(season,kind,id));
   }
  }
 }
 const actual=new Set();
 for(const p of cards){
  const expectedTags=new Set((p.awardHonors??[]).flatMap(a=>[a.kind,family(a.kind)]));
  for(const tag of ['all_star','all_nba','all_defensive',...categories])
   assert.equal(p.categories.includes(tag),expectedTags.has(tag),p.canonicalId+' '+tag);
  for(const a of p.awardHonors??[]){
   const record=key(a.season,a.kind,p.canonicalId);
   assert.ok(expected.has(record),'unexpected '+record);
   assert.ok(!actual.has(record),'duplicate '+record);
   actual.add(record);
  }
 }
 assert.deepEqual(actual,expected);
});
test('selected but did not play, replacement-of-replacement and commissioner addition remain in cohort',()=>{
 assert.ok(fixture.cohorts['2019–20'].all_star.includes('damian_lillard'));
 const all21=fixture.cohorts['2020–21'].all_star;
 for(const id of ['kevin_durant','anthony_davis','joel_embiid','ben_simmons','devin_booker','mike_conley','domantas_sabonis'])assert.ok(all21.includes(id),id);
 assert.ok(fixture.allStarInjuryReplacements['2020–21'].includes('devin_booker'));
 assert.ok(fixture.allStarInjuryReplacements['2020–21'].includes('mike_conley'));
 assert.ok(fixture.cohorts['2024–25'].all_star.includes('lebron_james'));
 assert.equal(byCanonical.get('kawhi_leonard').awardHonors.find(a=>a.season==='2025–26'&&a.kind==='all_star').selection,'commissioner_addition');
 assert.ok(!fixture.cohorts['2024–25'].all_star.includes('cooper_flagg'));
});
test('new cards have valid independent model estimates, representative award seasons and stable IDs',()=>{
 assert.equal(cards.length,255);
 assert.equal(new Set(cards.map(p=>p.n)).size,cards.length);
 assert.equal(byCanonical.size,cards.length);
 assert.equal(cards.filter(p=>p.nba75).length,76);
 for(const [id,p] of Object.entries(database.players))assert.equal(id,p.n);
 const newAwardIds=fixture.expansion.newAwardIds,newRoleIds=fixture.expansion.newCuratedRoleIds;
 assert.equal(newAwardIds.length,32);
 assert.equal(newRoleIds.length,8);
 assert.equal(new Set([...newAwardIds,...newRoleIds]).size,40);
 for(const id of [...newAwardIds,...newRoleIds]){
  const p=byCanonical.get(id);
  assert.equal(p.n,id);
  assert.ok(p.fullName&&p.cn&&p.nickname.zh&&p.nickname.en);
  assert.ok(['game_original','common_alias'].includes(p.nickname.kind));
  assert.equal(p.yearEnd,p.yearStart+1);
  assert.equal(p.decade,Math.floor(p.yearEnd/10)*10);
  assert.ok(p.pos.length>=1&&new Set(p.pos).size===p.pos.length&&p.pos.every(i=>Number.isInteger(i)&&i>=0&&i<=4));
  for(const ar of [p.r,p.d]){
   assert.equal(ar.length,4);assert.ok(ar.every(v=>Number.isFinite(v)&&v>=0&&v<=100));
  }
  for(const v of [p.pass,p.handle,p.reb,p.draw,p.stam])assert.ok(Number.isFinite(v)&&v>=0&&v<=100);
  assert.ok(p.ft>=0&&p.ft<=1);
  assert.equal(p.w.length,4);assert.ok(p.w.every(v=>Number.isFinite(v)&&v>=0));assert.equal(p.w.reduce((a,b)=>a+b,0),100);
  assert.ok(p.valueScore>=0.5&&p.valueScore<=10&&Number.isInteger(p.valueScore*2));
  assert.ok(p.ratingBasis.includes('估计'));
  assert.ok(p.countrySourceRefs.every(ref=>database.sources[ref]));
  assert.ok(p.sourceRefs.every(ref=>database.sources[ref]));
  if(newAwardIds.includes(id))assert.ok(p.awardHonors.some(a=>a.season===p.season),id+' representative season not awarded');
  else{assert.ok(p.categories.includes('role_player'));assert.ok(!p.awardHonors?.length);}
 }
 // Existing Caruso retains his original card even though award belongs to earlier Bulls seasons.
 assert.equal(byCanonical.get('alex_caruso').season,'2024–25');
 assert.ok(byCanonical.get('alex_caruso').awardHonors.some(a=>a.season==='2022–23'&&a.kind==='all_defensive_1'));
 assert.equal(byCanonical.get('alex_caruso').valueScore,1);
 assert.equal(byCanonical.get('jayson_tatum').n,'Tatum');
 assert.equal(byCanonical.get('nikola_jokic').n,'Jokic');
});
test('expanded dual-nationality pool keeps separate basketball affiliation, citizenship and birthplace',()=>{
 for(const id of ['ben_simmons','matisse_thybulle','paolo_banchero','norman_powell','donte_divincenzo','austin_reaves']){
  assert.deepEqual(countryEligibility(byCanonical.get(id)),{usa:true,international:true},id);
 }
 assert.deepEqual(countryEligibility(byCanonical.get('deni_avdija')),{usa:false,international:true});
 assert.deepEqual(byCanonical.get('deni_avdija').nationalities,['ISR','SRB']);
 assert.equal(byCanonical.get('nikola_vucevic').basketballCountry,'MNE');
 assert.equal(byCanonical.get('nikola_vucevic').birthCountry,'CHE');
 assert.equal(byCanonical.get('ivica_zubac').basketballCountry,'HRV');
 assert.equal(byCanonical.get('ivica_zubac').birthCountry,'BIH');
 assert.equal(byCanonical.get('nic_claxton').basketballCountry,'VIR');
 assert.deepEqual(countryEligibility(byCanonical.get('nic_claxton')),{usa:true,international:false});
 assert.equal(cards.filter(p=>countryEligibility(p).usa).length,218);
 assert.equal(cards.filter(p=>countryEligibility(p).international).length,51);
 assert.equal(cards.filter(p=>countryEligibility(p).usa&&countryEligibility(p).international).length,14);
});

