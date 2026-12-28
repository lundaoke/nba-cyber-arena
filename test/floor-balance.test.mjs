import test from 'node:test';
import assert from 'node:assert/strict';
import { reboundChance, transitionChance, transitionEdge } from '../src/floor-balance.mjs';

const strategies=['retreat','balanced','crash'];
const miss={own:80,other:80,source:'drb'};
function increasing([a,b,c]){
  assert.ok(a<b&&b<c,'expected increasing values, got '+[a,b,c].join(', '));
}

test('extra rebounders win more boards but expose the team to more breaks per miss',()=>{
  for(const lastFT of [false,true])for(const three of [false,true])for(const zone of [false,true]){
    for(const press of [false,true])for(const pace of [-1,0,1]){
      const cases=strategies.map(crash=>({...miss,crash,lastFT,three,zone,press,pace}));
      increasing(cases.map(reboundChance));
      increasing(cases.map(transitionChance));
      increasing(cases.map(transitionEdge));
      // Counting only breaks per defensive board can hide a one-sided tradeoff.
      increasing(cases.map(x=>(1-reboundChance(x))*transitionChance(x)));
    }
  }
});

test('free throws clear the original shot and zone context, long misses expose transition lanes',()=>{
  for(const crash of strategies){
    const short={...miss,crash},long={...short,three:true},ft={...short,lastFT:true};
    for(const chance of [reboundChance,transitionChance,transitionEdge]){
      assert.equal(chance(ft),chance({...ft,three:true,zone:true}));
      assert.ok(chance(ft)<chance(short));
      assert.ok(chance(short)<chance(long));
    }
    assert.ok(reboundChance({...short,zone:true})>reboundChance(short));
  }
});

test('steals and press breaks never reuse crash strategy or shot location',()=>{
  for(const source of ['steal','made','dead','tip','orb'])for(const press of [false,true]){
    const base=transitionChance({source,press});
    for(const crash of strategies){
      assert.equal(transitionChance({source,press,crash,three:true,lastFT:true}),base);
    }
    if(source==='steal')assert.ok(base>transitionChance(miss));
    else if(press&&['made','dead'].includes(source))assert.ok(base>0);
    else assert.equal(base,0);
  }
  for(const source of ['drb','steal']){
    increasing([-1,0,1].map(pace=>transitionChance({source,pace})));
    assert.ok(transitionChance({source,press:true})>transitionChance({source}));
  }
});

test('rebounding strength matters and all legal inputs keep probabilities bounded',()=>{
  for(const crash of strategies)for(const lastFT of [false,true])for(const three of [false,true]){
    const base={...miss,crash,lastFT,three};
    increasing([70,80,90].map(own=>reboundChance({...base,own})));
    increasing([90,80,70].map(other=>reboundChance({...base,other})));
    for(const own of [0,100])for(const zone of [false,true])for(const pace of [-1,1])for(const press of [false,true]){
      const x={...base,own,other:100-own,zone,pace,press};
      for(const value of [reboundChance(x),transitionChance(x),transitionEdge(x)])assert.ok(value>=0&&value<=1);
    }
  }
});
