import test from 'node:test';
import assert from 'node:assert/strict';
import {CHAPTERS,TOTAL_STAGES,absoluteStage,locateStage,newSave,readSave,writeSave,recordResult,canPlayCampaign,validConfig} from '../src/data.js';
function victory(chapter,stage,mode='campaign') {
  return {phase:'won',config:{chapter,stage,mode},stats:{kills:6,rescued:3,dead:0},reward:{coins:24,xp:70},time:58};
}
test('all 155 campaign stages unlock exactly once and cross all four chapter boundaries',()=>{
  const save=newSave();
  for(let n=1;n<=TOTAL_STAGES;n++){
    const {chapter,stage}=locateStage(n);
    assert.equal(absoluteStage(chapter,stage),n);
    assert.equal(canPlayCampaign(save,chapter,stage),true);
    if(n<TOTAL_STAGES){const next=locateStage(n+1);assert.equal(canPlayCampaign(save,next.chapter,next.stage),false);}
    recordResult(save,victory(chapter,stage),String(n));
    assert.equal(save.campaignCleared,n);
  }
  assert.equal(TOTAL_STAGES,155);
  assert.equal(save.records.length,40);
  assert.deepEqual(CHAPTERS.map(ch=>ch.count),[29,30,31,32,33]);
});
test('free play earns rewards, replay is idempotent, and failure keeps campaign progress',()=>{
  const save=newSave(), before=save.coins;
  recordResult(save,victory(5,33,'free'),'free-1');
  recordResult(save,victory(5,33,'free'),'free-1');
  assert.equal(save.coins,before+24);assert.equal(save.campaignCleared,0);assert.equal(save.runs,1);
  recordResult(save,{...victory(1,1),phase:'lost'},'failure');
  assert.equal(save.campaignCleared,0);
  recordResult(save,victory(2,1),'later-host');
  assert.equal(save.campaignCleared,0);
});
test('settings, equipment and completion survive a browser-storage round trip',()=>{
  let value;
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{setItem:(_,v)=>{value=v;},getItem:()=>value}});
  try{
    const save=newSave();
    Object.assign(save,{skin:'visor',role:'swat',name:'雪线二号',weaponRank:2});save.settings.autoAim=false;
    save.config=validConfig({mode:'free',chapter:5,stage:33,squadSize:12,difficulty:19});
    recordResult(save,victory(1,1),'one');
    assert.equal(writeSave(save),true);assert.deepEqual(readSave(),save);
    value='broken';assert.deepEqual(readSave(),newSave());
  }finally{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage;}
});
