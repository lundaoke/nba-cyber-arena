import test from 'node:test';
import assert from 'node:assert/strict';
import { threePointWeight } from '../src/shot-profile.mjs';
import { database } from '../src/data.mjs';
import { generateCustomPlayer } from '../src/custom-player.mjs';
import { mechanismRosters } from '../test-support/mechanism-rosters.mjs';

const sample={w:[30,30,30,10],r:[85,85,85,80],profile:{role:'creator'}};
function share(p){
  const [rim,mid,three,post]=p.w,weight=three*threePointWeight(p);
  return weight/(rim+mid+weight+post);
}

test('representative seasons interpolate smoothly instead of rounding to decades',()=>{
  const byYear=yearEnd=>share({...sample,yearEnd});
  for(let year=1950;year<=2030;year++){
    const delta=byYear(year+1)-byYear(year);
    assert.ok(delta>=0&&delta<.01,'Unexpected season jump in '+year);
    assert.equal(byYear(year),share({...sample,yearStart:year-1}));
  }
  assert.ok(byYear(1985)<byYear(2000)&&byYear(2000)<byYear(2015)&&byYear(2015)<byYear(2023));
  assert.equal(share({...sample,yearEnd:1999,decade:2020,era:'2020s'}),byYear(1999));
});

test('volume, skill and specialist habits each matter without replacing an individual tendency',()=>{
  for(const yearEnd of [1979,1997,2025]){
    const p={...sample,yearEnd};
    const specialist={...p,profile:{role:'shooter'}};
    assert.ok(share(specialist)>share(p));
    assert.ok(share({...p,r:[85,85,95,80]})>share(p));
    assert.equal(threePointWeight({...p,w:p.w.map(x=>x*3)}),threePointWeight(p));
    let previous=-1;
    for(let attempts=0;attempts<=100;attempts++){
      const current=share({...specialist,w:[100-attempts,0,attempts,0]});
      assert.ok(current>previous,'Inverted volume at '+attempts);
      previous=current;
    }
    assert.ok(share({...specialist,w:[70,19,1,10]})<.011);
    assert.equal(share({...specialist,w:[70,20,0,10]}),0);
  }
  assert.ok(share({...sample,w:[20,15,55,10],yearEnd:1992})>share({...sample,w:[60,20,10,10],yearEnd:2025}));
});

test('undated fixtures and generated custom preferences retain their own weights',()=>{
  for(const p of mechanismRosters().flat())assert.equal(threePointWeight(p),1);
  for(const season of ['1964–65','2024–25'])for(const three of ['focus','weak']){
    const p=generateCustomPlayer({name:'测试球员',basketballCountry:'USA',season,positions:[1],preferences:{three}},{seed:78});
    assert.equal(threePointWeight(p),1);
    assert.equal(share(p),p.w[2]/100);
  }
});

test('every historical card keeps valid shot support without identity or roster adjustments',()=>{
  const cards=Object.values(database.players);
  assert.ok(cards.some(p=>!p.w[2]&&p.r[2]>=70));
  for(const p of cards){
    const original=structuredClone(p);
    const shareBefore=p.w[2]/p.w.reduce((a,b)=>a+b);
    const shareAfter=share(p);
    assert.ok(Number.isFinite(shareAfter)&&shareAfter>=0&&shareAfter<=1);
    assert.equal(shareAfter===0,shareBefore===0);
    assert.equal(shareAfter,share({...p,n:'renamed',cn:'匿名',valueScore:0,canonicalId:'other'}));
    assert.deepEqual(p,original);
  }
});
