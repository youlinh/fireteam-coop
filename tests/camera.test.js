import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createBattleCamera, cameraClearance, renderScale } from '../src/view-camera.js';

test('rendering stays at screen resolution at 1080p, with additional samples on HiDPI mobiles',()=>{
  assert.equal(renderScale(1920,1080,1,'standard'),1);
  assert.equal(renderScale(2560,1440,1,'low'),1);
  assert.equal(renderScale(852,393,2.75,'standard'),2);
  assert.equal(renderScale(852,393,2.75,'high'),2.75);
  assert.equal(renderScale(32768,4096,1,'standard',16384),.5);
});
test('the shoulder camera keeps a moving player at the same screen position across refresh rates',()=>{
  const state={config:{chapter:1},phase:'active',phaseTime:4},p={x:0,y:0,z:0,hp:100};
  for(const hz of [30,60,120,144]){
    const camera=new THREE.PerspectiveCamera(),rig=createBattleCamera(camera,'follow');rig.setWorld({props:[]});
    p.x=0;p.z=0;rig.update(state,p,p,1.6,1/hz);
    const initial=new THREE.Vector3(p.x,1.5,p.z).project(camera);
    for(let frame=1;frame<hz;frame++){
      p.z-=8.35/hz;rig.update(state,p,p,1.6,1/hz);
      const screen=new THREE.Vector3(p.x,1.5,p.z).project(camera);
      assert.ok(screen.distanceTo(initial)<1e-7);
    }
    rig.orbit(1.25,.12);
    const v=rig.screenVector(.4,-.7),back=rig.worldVector(v.x,v.z);
    assert.ok(Math.abs(back.x-.4)+Math.abs(back.z+.7)<1e-8);
    rig.setMode('tactical');assert.equal(rig.update(state,p,p,1.6,1/hz).tactical,true);
  }
});
test('a wall retracts the camera boom but clear ground and obstacles behind the player do not',()=>{
  const wall={left:-2,right:2,bottom:0,top:4,near:2,far:2.5};
  const head={x:0,y:1.5,z:0},wanted={x:.5,y:2.4,z:5};
  const clip=cameraClearance([wall],head,wanted);
  assert.ok(clip>.30&&clip<.4);
  assert.equal(cameraClearance([wall],head,{x:0,y:2,z:-5}),1);
  assert.equal(cameraClearance([{...wall,top:.5}],head,wanted),1);
});
