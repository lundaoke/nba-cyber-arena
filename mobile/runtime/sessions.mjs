import {resolveTeamCores,validateTeamCores,applyTeamCorePlan} from './src/team-cores.mjs';
// Worker entry template. buildSessions() fills the shared sections before bundling.
import {playGame,summarize,normalizeSimulation} from './src/simulate.mjs';
import {normalizeRules} from './src/officiating.mjs';
import {ruleCoach,validatePlan} from './src/coach.mjs';
import {createDraft,getDraftView,pickPlayer,countryEligibility} from './src/draft.mjs';
import {historicalDuelRosters} from './src/expedition.mjs';
import {gameMvp,campaignMvp,openingEnergy} from './src/mode-awards.mjs';
import {MODE_STYLES,modeNpcCoach,modeNpcPick,npcTradeAccept} from './src/mode-coaches.mjs';
import {COACH_POOL,coachCard,coachBondsForRoster,createExpeditionCoach} from './src/expedition-coaches.mjs';
import {COACH_ATTRIBUTES,waltonBoostRoster} from './src/coach-attributes.mjs';
import {createAuction,getAuctionView,auctionAction,npcAuctionAction} from './src/auction.mjs';
import {resolveTrade} from './src/trade.mjs';

/* @server:constants */
const randomUUID=()=>globalThis.crypto.randomUUID();
const explainError=e=>e?.message??'赛事处理失败';
// postMessage performs the structured clone. HTTP status codes are unused here.
const reply=value=>value;

export function createSessions({getPool,history:historyStore,catalogItem,models={},
  stockPool,avatarInfo=()=>({}),avatars={info:avatarInfo}}){
  const sessions=new Map();
  const historyError=null;
  stockPool??=Object.fromEntries(Object.entries(getPool()).filter(([,p])=>!p.custom));

  /* @server:config */
  /* @server:model */
  /* @server:scheduler */

  async function handle(path,method='GET',input={}){
    const pool=getPool();
    /* @server:routes */
  }
  handle.isActive=()=>[...sessions.values()].some(s=>!s.cancelled&&s.phase!=='finished'&&s.phase!=='error');
  return handle;
}
