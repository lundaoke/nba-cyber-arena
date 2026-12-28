import assert from 'node:assert/strict';

const validWindow=value=>['tight','normal','clear'].includes(value);
const validCatch=value=>['ready','gather'].includes(value);

/** Check the physical outcome after the engine has chosen a recipient. */
export function checkResolution(e,defense,blockers){
  const failed=e.event==='to';
  if(e.passRoute!=null){
    assert.ok(validWindow(e.passWindow),'Invalid final pass window');
    if(failed)assert.equal(e.reception,undefined,'Intercepted pass cannot be received');
    else assert.ok(validCatch(e.reception),'Missing reception on completed pass');
  }else{
    assert.ok(e.passWindow==null&&e.reception==null,'Delivery details without pass');
  }
  if(e.entryRoute!=null){
    assert.ok(validWindow(e.entryWindow)&&validCatch(e.entryReception),'Invalid completed entry pass');
  }else{
    assert.ok(e.entryWindow==null&&e.entryReception==null,'Entry details without entry pass');
  }

  const released=!failed&&e.response==='double'&&e.p===e.leftOpen;
  if(released){
    assert.equal(e.receiver,e.p,'Released shooter did not receive an outlet');
    assert.equal(e.nominalDef,e.helper);
    assert.ok(defense.has(e.trapDef)&&defense.has(e.helper)&&e.trapDef!==e.helper,'Invalid trap pair');
    if(e.recovery==='uncovered'){
      assert.equal(e.event,'shot');
      assert.equal(e.def,null);
      assert.equal(e.contest,'空位');
      assert.equal(e.blockP,0);
      assert.equal(e.block,false);
      assert.equal(e.foul,false);
    }else if(e.recovery==='return'){
      assert.equal(e.def,e.helper,'Helper must return to his assignment');
    }else{
      assert.equal(e.recovery,'rotate','Missing recovery for released shooter');
      assert.equal(e.def,e.rotator);
      assert.ok(e.def!==e.helper&&e.def!==e.trapDef,'A trap defender cannot be the weak-side rotation');
    }
  }else assert.ok(e.recovery==null,'Recovery recorded without a completed outlet to the released player');
  if(e.recovery!=='uncovered')assert.ok(defense.has(e.def),'Defender missing from roster');
  if(e.rotator!=null)assert.ok(defense.has(e.rotator),'Unknown rotating defender');
  if(e.block){
    assert.ok(e.event==='shot'&&!e.made&&!e.foul&&e.blockP>0,'Inconsistent blocked shot');
    assert.ok(defense.has(e.blocker)&&(e.blocker===e.def||e.blocker===e.rotator),'Invalid block credit');
    blockers.set(e.blocker,(blockers.get(e.blocker)??0)+1);
  }else assert.equal(e.blocker,undefined,'Blocker credited without a block');
}

export function checkBlocks(players,blockers){
  for(const p of players)assert.equal(p.blk,blockers.get(p.n)??0,'Block event and box score disagree for '+p.n);
}
