import test from 'node:test';
import assert from 'node:assert/strict';
import { CUSTOM_PREFS,customPayload } from '../web/custom-player-ui.js';
import { APPEARANCE_OPTIONS } from '../web/avatar-ui.js';
const sample={name:' Alex ',cn:' 阿莱克斯 ',nicknameZh:'',nicknameEn:' Ace ',basketballCountry:'chn',nationalities:['USA','CHN','USA'],season:'2025–26',positions:['2','0'],preferences:{three:'focus',rim:'weak',handling:'invalid'}};
test('custom builder produces a strictly bounded payload, explicit main position and all preferences',()=>{
 const out=customPayload(sample,{hairStyle:'curly',faceShape:'angular',beardStyle:'goatee',skinColor:'#AB6F42',accessory:'goggles'});
 assert.equal(out.name,'Alex');assert.equal(out.cn,'阿莱克斯');assert.equal(out.nicknameEn,'Ace');assert.equal(Object.hasOwn(out,'nicknameZh'),false);
 assert.equal(out.basketballCountry,'CHN');assert.deepEqual(out.nationalities,['USA','CHN']);assert.equal(out.season,'2025–26');assert.deepEqual(out.positions,[2,0]);
 assert.equal(Object.keys(out.preferences).length,14);assert.deepEqual(Object.keys(out.preferences),Object.keys(CUSTOM_PREFS));
 assert.equal(out.preferences.three,'focus');assert.equal(out.preferences.handling,'balanced');assert.equal(out.preferences.rim,'weak');
 assert.equal(out.appearance.hairStyle,'curly');assert.equal(out.appearance.faceShape,'angular');assert.equal(out.appearance.skinColor,'#AB6F42');assert.equal(out.appearance.accessory,'goggles');
 assert.equal(Object.keys(out.appearance).length,Object.keys(APPEARANCE_OPTIONS).length+4);
 assert.deepEqual(Object.keys(out).sort(),['appearance','basketballCountry','cn','name','nationalities','nicknameEn','positions','preferences','season'].sort());
 assert.equal(Object.hasOwn(out,'seed'),false);
});
test('custom builder validates legal nationalities, names, positions, and season',()=>{
 assert.throws(()=>customPayload({...sample,name:' '}),/姓名/);
 assert.throws(()=>customPayload({...sample,basketballCountry:'China'}),/三位/);
 assert.throws(()=>customPayload({...sample,nationalities:['USA','xx']}),/三位/);
 assert.throws(()=>customPayload({...sample,positions:[]}),/位置/);
 assert.throws(()=>customPayload({...sample,positions:['']}),/位置/);
 assert.throws(()=>customPayload({...sample,positions:[0,1,2,3]}),/位置/);
 assert.throws(()=>customPayload({...sample,season:'2026'}),/赛季/);
 assert.deepEqual(customPayload({...sample,nationalities:[]}).nationalities,['CHN']);
});
