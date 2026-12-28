/** Generic game illustrations, not recognizable people or historical likenesses.
 * A deterministic ID hash selects only original vector primitives and colors.
 */
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function seeded(id){
 let x=2166136261;for(const c of String(id)){x^=c.codePointAt(0);x=Math.imul(x,16777619)}
 return n=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)%n}
}
const skin=['#ecc4a1','#d7a376','#b97f52','#906143','#754931','#e2af92','#b58972','#8f5c50'];
const hair=['#302a27','#211e1a','#46312b','#5f4631','#1e2630','#614132'];
const jerseys=[['#356865','#a9d5c9'],['#72664b','#f2ca7a'],['#5c537e','#d4bbeb'],['#934d45','#f3ad98'],['#345e83','#b5d9f5'],['#8c7152','#e3d5ab'],['#325d45','#b7e1b3'],['#775675','#e5b4d5']];
export const APPEARANCE_OPTIONS=Object.freeze({
 faceShape:Object.freeze(['round','oblong','angular','oval','tapered']),
 hairStyle:Object.freeze(['bald','short','swept','high-top','curly','braids','long']),
 beardStyle:Object.freeze(['none','moustache','goatee','full','stubble']),
 eyes:Object.freeze(['dot','narrow','curved','wide']),
 eyebrows:Object.freeze(['none','straight','bold','angled']),
 nose:Object.freeze(['small','wide','angular','none']),
 mouth:Object.freeze(['neutral','smile','focused','open']),
 accessory:Object.freeze(['none','headband','goggles','earband']),
 neckline:Object.freeze(['round','v-neck'])
});
const color=(v,fallback)=>typeof v==='string'&&/^#[0-9a-fA-F]{6}$/.test(v)?v.toUpperCase():fallback;
export function normalizeAppearance(id,features={}){
 const rand=seeded(id),j=jerseys[rand(jerseys.length)],defaults={skinColor:skin[rand(skin.length)],hairColor:hair[rand(hair.length)],jerseyColor:j[0],trimColor:j[1]};
 for(const [key,choices] of Object.entries(APPEARANCE_OPTIONS))defaults[key]=choices[rand(choices.length)];
 // Accessories are relatively rare in the generic generated player pool.
 if(rand(3)!==0)defaults.accessory='none';
 const source=features&&typeof features==='object'?features:{};
 const normalized={...defaults};
 for(const key of Object.keys(defaults)){
  if(APPEARANCE_OPTIONS[key])normalized[key]=APPEARANCE_OPTIONS[key].includes(source[key])?source[key]:defaults[key];
  else normalized[key]=color(source[key],defaults[key]);
 }
 return normalized;
}
export function illustration(id,features={}){
 const a=normalizeAppearance(id,features),s=a.skinColor,h=a.hairColor,j=[a.jerseyColor,a.trimColor],
  shape=APPEARANCE_OPTIONS.faceShape.indexOf(a.faceShape),hairStyle=APPEARANCE_OPTIONS.hairStyle.indexOf(a.hairStyle),beardStyle=APPEARANCE_OPTIONS.beardStyle.indexOf(a.beardStyle);
 // Broad geometric head silhouettes: round, oblong, angular, oval, tapered.
 const faces=[
  'M12 15Q12 6 24 6Q36 6 36 15V28Q36 40 24 40Q12 40 12 28Z',
  'M14 14Q14 5 24 5Q34 5 34 14L34 29Q33 42 24 42Q15 42 14 29Z',
  'M11 14Q12 7 24 7Q36 7 37 14L35 32L29 40H19L13 32Z',
  'M12 18Q12 6 24 6Q36 6 36 18L33 32Q30 41 24 41Q18 41 15 32Z',
  'M11 16Q13 7 24 7Q35 7 37 16L34 29Q30 39 24 40Q18 39 14 29Z'
 ];
 // Each haircut is a different abstract silhouette, not a person's recognizable hair.
 const hairShapes=[
  '', // bald
  '<path d="M11 18V13Q12 5 24 5Q36 5 37 13V18L32 13H16Z"/>',
  '<path d="M10 17V10Q12 2 24 3Q34 0 38 9L37 18L33 12H15Z"/>',
  '<path d="M11 17V5Q13 1 16 3Q23 0 31 2Q36 1 37 6V17L32 12H16Z"/>',
  '<path d="M10 17Q8 10 12 8Q9 2 17 3Q20-1 25 3Q31-1 34 5Q41 5 38 17L33 13H15Z"/>',
  '<path d="M10 17V8Q17 2 24 4Q31 2 38 8V18L34 13H14Z"/><path d="M14 11V24M19 9V15M29 9V15M34 11V24" fill="none" stroke-width="2.5" stroke-linecap="round"/>',
  '<path d="M10 16Q11 4 24 5Q37 4 38 16L33 12H15Z"/><path d="M13 12Q8 22 11 30M35 12Q40 22 37 30" fill="none" stroke-width="3" stroke-linecap="round"/>'
 ];
 const beard=[
  '',
  '<path d="M17 29Q20 27 23 29L24 30L25 29Q28 27 31 29L30 31H18Z"/>',
  '<path d="M19 33Q24 35 29 33L28 39Q24 42 20 39Z"/>',
  '<path d="M12 27Q15 34 20 36H28Q33 34 36 27L34 35Q30 42 24 42Q18 42 14 35Z"/>',
  '<path d="M14 30Q18 38 24 38Q30 38 34 30L32 37Q24 43 16 37Z" opacity=".6"/>'
 ];
 const eyes={
  dot:'<circle cx="18" cy="23" r="1.1"/><circle cx="30" cy="23" r="1.1"/>',
  narrow:'<path d="M16 23H20M28 23H32" fill="none" stroke-width="1.8" stroke-linecap="round"/>',
  curved:'<path d="M16 23Q18 21 20 23M28 23Q30 21 32 23" fill="none" stroke-width="1.7" stroke-linecap="round"/>',
  wide:'<ellipse cx="18" cy="23" rx="1.6" ry="1.2"/><ellipse cx="30" cy="23" rx="1.6" ry="1.2"/>',
 }[a.eyes];
 const eyebrows={
  none:'',straight:'<path d="M16 19H20M28 19H32" fill="none" stroke-width="1" stroke-linecap="round"/>',
  bold:'<path d="M15 19H21M27 19H33" fill="none" stroke-width="2" stroke-linecap="round"/>',
  angled:'<path d="M16 18L20 20M28 20L32 18" fill="none" stroke-width="1.3" stroke-linecap="round"/>'
 }[a.eyebrows];
 const noses={none:'',small:'M24 25V27',wide:'M22 27Q24 28 26 27',angular:'M24 24L23 28H25'}[a.nose];
 const mouths={neutral:'M22 31H26',smile:'M21 30Q24 34 27 30',focused:'M21 32Q24 30 27 32',open:'M22 31Q24 29 26 31Q24 34 22 31Z'}[a.mouth];
 const accessory={
  none:'',
  headband:'<path d="M12 16Q24 13 36 16V19Q24 16 12 19Z" fill="'+j[1]+'"/>',
  goggles:'<g fill="none" stroke="'+j[0]+'" stroke-width="1.6"><rect x="14" y="20" width="8" height="6" rx="2"/><rect x="26" y="20" width="8" height="6" rx="2"/><path d="M22 22H26M12 22H14M34 22H36"/></g>',
  earband:'<path d="M12 15Q24 12 36 15L36 17Q24 14 12 17Z" fill="'+j[1]+'"/><rect x="10" y="18" width="3" height="8" rx="1" fill="'+j[1]+'"/><rect x="35" y="18" width="3" height="8" rx="1" fill="'+j[1]+'"/>'
 }[a.accessory];
 return '<svg class="avatar-illustration" viewBox="0 0 48 48" focusable="false" aria-hidden="true"><rect width="48" height="48" rx="5" fill="#614c40"/><path d="M5 48V44L18 37H30L43 44V48Z" fill="'+j[1]+'"/><path d="M17 39L24 '+(a.neckline==='v-neck'?48:46)+'L31 39L29 38H19Z" fill="'+j[0]+'"/><path d="'+faces[shape]+'" fill="'+s+'"/><g fill="'+h+'" stroke="'+h+'">'+hairShapes[hairStyle]+'</g><g fill="#292421" stroke="#292421">'+eyes+eyebrows+'</g>'+(noses?'<path d="'+noses+'" stroke="#624332" stroke-width=".9" stroke-linecap="round" fill="none"/>':'')+'<path d="'+mouths+'" stroke="#624332" stroke-width="1.5" stroke-linecap="round" fill="none"/><g fill="'+h+'">'+beard[beardStyle]+'</g>'+accessory+'<path d="M8 48V44L17 40M40 48V44L31 40" fill="none" stroke="'+j[0]+'" stroke-width="2"/></svg>';

}
export function composeAvatar(id,features){return illustration(id,features)}
export function avatarMarkup(player,id=player?.id??player?.n??'unknown'){
 // URL is supplied only by the local catalog and constrained a second time.
 const url=typeof player?.avatarUrl==='string'&&/^\/avatars\/[a-z0-9]+(?:-[a-z0-9]+)*\.webp$/.test(player.avatarUrl)?player.avatarUrl:'';
 return '<span class="avatar-cell"><span class="player-avatar'+(url?' has-photo':' illustrative')+'" aria-hidden="true" title="'+(url?'代表赛季漫画 · '+esc(player.season??'代表赛季'):'游戏示意头像（非真实肖像）')+'">'+composeAvatar(id,player?.appearance)+(url?'<img src="'+esc(url)+'" alt="" loading="lazy" decoding="async" class="player-avatar-photo" width="48" height="48">':'')+'</span><small class="avatar-caption">示意</small></span>';
}
/** Capture non-bubbling img errors without unsafe inline JS/CSP exceptions. */
export function installAvatarFallback(doc=document){
 doc.addEventListener('error',e=>{
  const img=e.target;
  if(img?.classList?.contains('player-avatar-photo')){
   const wrapper=img.closest('.player-avatar');img.remove();
   if(wrapper){wrapper.classList.remove('has-photo');wrapper.classList.add('illustrative');wrapper.title='游戏示意头像（非真实肖像）'}
  }
 },true)
}
