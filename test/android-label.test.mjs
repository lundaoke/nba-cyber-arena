import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
test('Android launcher name is exactly NBA赛博斗蛐蛐 for both build variants, with stable package IDs',()=>{
 const name='NBA赛博斗蛐蛐';
 const config=JSON.parse(read('mobile/capacitor.config.json'));
 assert.equal(config.appName,name);
 assert.equal(config.appId,'com.lundaoke.cyberarena');
 for(const [variant,packageId] of [['main','com.lundaoke.cyberarena'],['release','com.lundaoke.cyberarena.release']]){
  const xml=read('mobile/android/app/src/'+variant+'/res/values/strings.xml');
  assert.ok(xml.includes('<string name="app_name">'+name+'</string>'));
  assert.ok(xml.includes('<string name="title_activity_main">'+name+'</string>'));
  assert.ok(xml.includes('<string name="package_name">'+packageId+'</string>'));
 }
 assert.match(read('mobile/android/app/src/main/AndroidManifest.xml'),/android:label="@string\/app_name"/);
 assert.match(read('mobile/android/app/build.gradle'),/applicationId "com\.lundaoke\.cyberarena"/);
 assert.match(read('mobile/android/app/build.gradle'),/applicationIdSuffix "\.release"/);
});
