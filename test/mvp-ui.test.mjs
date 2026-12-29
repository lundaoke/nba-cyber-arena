import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gameMvpCard} from '../web/mvp-ui.js';
test('MVP card uses supplied award, preserves zero and escapes names',()=>{
 const html=gameMvpCard({name:'<球员>',points:37,rebounds:0,assists:7,steals:2,blocks:1,turnovers:3,fgm:12,fga:20,tpm:3,tpa:5,ftm:10,fta:12,fouls:4,seconds:1580},{team:'A&B'});
 assert.match(html,/本场 MVP · A&amp;B/);assert.match(html,/&lt;球员&gt;/);
 assert.match(html,/<b>37<\/b><small>得分/);assert.match(html,/<b>0<\/b><small>篮板/);
 assert.match(html,/投篮 <b>12\/20<\/b>/);assert.match(html,/时间 <b>26:20<\/b>/);
 assert.doesNotMatch(html,/<球员>|undefined|NaN/);
});
test('missing award does not fabricate a player; missing fields are explicit',()=>{
 assert.equal(gameMvpCard(null),'');
 const html=gameMvpCard({id:'legacy',points:0});
 assert.match(html,/<b>0<\/b><small>得分/);assert.match(html,/<b>—<\/b><small>篮板/);assert.doesNotMatch(html,/undefined|NaN/);
});
