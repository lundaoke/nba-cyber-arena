// Game-wide switches. No coach, player, team, score or season can override them.
const defaults={handCheck:false,defensiveContact:'standard',strictInitiation:false};
export function normalizeRules(input={}){
  if(!input||typeof input!=='object'||Array.isArray(input)||
     Object.keys(input).some(k=>!Object.hasOwn(defaults,k)))throw Error('Invalid rules');
  const rules={...defaults,...input};
  if(typeof rules.handCheck!=='boolean'||typeof rules.strictInitiation!=='boolean'||
     !['loose','standard','strict'].includes(rules.defensiveContact))throw Error('Invalid officiating rules');
  return Object.freeze(rules);
}
export function whistleScale(rules){
  return {loose:.80,standard:1,strict:1.20}[rules.defensiveContact];
}
// Model physical resistance before separation, never as a penalty to shooting skill.
export function handPressure(rules,attacker,defender){
  if(!rules.handCheck)return 0;
  return Math.max(.4,Math.min(1.5,1+(defender.d[0]-attacker.handle)*.015));
}
// Mutually exclusive outcomes for a release. Strict initiation only affects
// contested, off-the-dribble attempts, never a normal cut or a post-up.
export function shotContact(rules,shooter,defender,k,contest,offDribble){
  const base=[.148,.068,.044,.144][k]+(shooter.draw-85)*.0015+
    (100-defender.d[3])*.00065+(contest===2?.028:contest===0?-.023:0);
  const called=Math.min(.29,Math.max(.005,base*whistleScale(rules)*(k===2?.34:1)));
  const initiated=rules.strictInitiation&&offDribble&&k!==3&&contest!==0
    ? called*Math.min(.50,.10+Math.max(0,shooter.draw-75)*.015) : 0;
  const offensive=initiated*(contest===2?.24:.10);
  return {foulProb:called-initiated,offensive,noCall:initiated-offensive};
}

// Conditional on an actual shooting foul. Strong finishes can absorb contact
// more easily. Relative factors are estimates, not individual player ratings.
export function finishThroughContact(prob,sub){
  const factor=sub===0?.58:sub===1?.42:sub>=6&&sub<=9?.48:.37;
  return prob*factor;
}
