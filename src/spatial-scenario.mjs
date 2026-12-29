// Match-owned starting conditions for independent challenges. Never part of
// a coaching plan. These are fixed before tip-off and included in snapshots.
export function scenarioRules(value){
 if(value==null)return null;
 if(typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['start','pressureTeam'].includes(k)))
   throw Error('Invalid scenario rules');
 const {start,pressureTeam}=value;
 if(pressureTeam!==undefined&&![0,1].includes(pressureTeam))throw Error('Invalid pressure team');
 if(start&&(!Number.isSafeInteger(start.clock*10)||typeof start.clock!=='number'||start.clock<=0||start.clock>720||
   ![0,1].includes(start.ball)||!Array.isArray(start.score)||start.score.length!==2||
   !start.score.every(v=>Number.isSafeInteger(v)&&v>=0&&v<1000)))throw Error('Invalid fourth-quarter start');
 return Object.freeze({...(start?{start:Object.freeze({clock:start.clock,score:Object.freeze([...start.score]),ball:start.ball})}:{}),
   ...(pressureTeam!==undefined?{pressureTeam}:{})});
}
export function leadRisk(s,side,pace){
 const lead=s.score[side]-s.score[1-side];
 if(lead<=0)return 1;
 const rested=s.history.slice(-6).some(h=>h.event==='timeout'&&h.team===side&&h.q===s.q);
 return 1+(.55+Math.min(1.5,lead/8))*(pace===-1?.52:1)*(rested?.46:1);
}
