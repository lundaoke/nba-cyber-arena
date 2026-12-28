/** Next-match team training. Stored inventory and player database are immutable inputs. */
const row=(id,grade,label,description,percent)=>Object.freeze({id,grade,label,description,percent});
export const TRAINING_CARDS=Object.freeze([
 row('trainThree','B','三分训练','下一场全队三分能力 +3%，属性最高100。',3),
 row('trainMid','B','中投训练','下一场全队中投能力 +3%，属性最高100。',3),
 row('trainInterior','B','内线训练','下一场全队攻筐、低位、篮板能力 +3%，属性最高100。',3),
 row('trainPlaymaking','B','组织训练','下一场全队传球、控球能力 +3%，属性最高100。',3),
 row('trainDefense','B','防守训练','下一场全队各项防守能力 +3%，属性最高100。',3),
 row('trainAll','A','全能训练','下一场全队进攻、防守、组织、篮板、造犯规能力 +2%，专项最高100；不影响体能和罚球。',2)
]);
const catalog=new Map(TRAINING_CARDS.map(c=>[c.id,c]));
const fail=message=>Object.assign(Error(message),{status:409,statusCode:409});
export function applyTrainingCard(state,cardId){
 if(!catalog.has(cardId))throw fail('未知训练卡');
 if(state?.phase!=='ready')throw fail('仅可在赛前使用训练卡');
 if(state.trainingCard!=null)throw fail('本场已安排训练卡');
 const count=state.cards&&Object.hasOwn(state.cards,cardId)?state.cards[cardId]:0;
 if(!Number.isSafeInteger(count)||count<1)throw fail('没有可用训练卡');
 const card=catalog.get(cardId);
 return {...state,cards:{...state.cards,[cardId]:count-1},trainingCard:cardId,lastNotice:card.description};
}
const pct=(x,p,cap=100)=>Number.isFinite(x)&&x>=0&&x<cap?Math.min(cap,Math.round(x*(100+p)/100)):x;
const scalarFields=['pass','handle','reb','draw'];
export function trainPlayer(player,cardId){
 if(cardId==null)return player;
 const card=catalog.get(cardId);
 if(!card)throw fail('未知训练卡');
 // Existing special attributes over cap are not silently reduced. Normal
 // base roster training occurs before temporary event/coach/mirror effects.
 const p=card.percent,next=structuredClone(player);
 if(cardId==='trainAll'||cardId==='trainThree'||cardId==='trainMid'||cardId==='trainInterior'){
  const slots=cardId==='trainThree'?[2]:cardId==='trainMid'?[1]:cardId==='trainInterior'?[0,3]:[0,1,2,3];
  next.r=player.r.map((x,i)=>slots.includes(i)?pct(x,p):x);
 }
 if(cardId==='trainAll'||cardId==='trainDefense')next.d=player.d.map(x=>pct(x,p));
 const fields=cardId==='trainAll'?scalarFields:cardId==='trainInterior'?['reb']:cardId==='trainPlaymaking'?['pass','handle']:[];
 for(const field of fields)if(Number.isFinite(player[field]))next[field]=pct(player[field],p);
 return next;
}
/** Map the frozen match roster, never write transformed cards back to stock. */
export function trainedRoster(roster,cardId){
 if(cardId!=null&&!catalog.has(cardId))throw fail('未知训练卡');
 if(!Array.isArray(roster))throw fail('训练阵容无效');
 return roster.map(p=>trainPlayer(p,cardId));
}
