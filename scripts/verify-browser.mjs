import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
import {nextWaypoint} from '../src/world.js';

const root=fileURLToPath(new URL('..',import.meta.url));
const release=process.env.FIRETEAM_RELEASE_DIR||root;
const {startServer}=await import(pathToFileURL(path.join(release,'runtime','host.mjs')));
const evidence=path.join(root,'test-results');
await mkdir(evidence,{recursive:true});
const suite=process.argv[2]||'lobby';
const service=await startServer({host:'127.0.0.1',port:0});
const url=`http://127.0.0.1:${service.port}/`;
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome',headless:true,args:suite==='room'?['--disable-webgl']:['--enable-webgl','--enable-unsafe-swiftshader']});
const errors=[];
function watch(page){page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.text().includes('场景中断')||(m.type()==='error'&&m.text().includes('THREE.WebGLProgram')))errors.push(m.text());});}
const click=(p,selector)=>p.locator(selector).first().click({timeout:12000});
const capture=(p,name)=>p.screenshot({path:path.join(evidence,name+'.png'),timeout:20000});
async function waitFor(predicate,info,ms=15000){
  const end=Date.now()+ms;
  while(Date.now()<end){if(await predicate())return;await delay(90);}
  throw new Error('Timeout: '+info);
}
async function untilActive(page){await page.waitForSelector('#battle[data-phase="active"]',{timeout:40000});}
async function goHomeFromBattle(page){await click(page,'[data-act="menu"]');await click(page,'[data-act="quit"]');await page.getByRole('heading',{name:'行动大厅',exact:true}).waitFor();}
function observeMatch(page){
  const f={state:null,world:null,id:null,room:null};
  page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
    const msg=JSON.parse(payload.toString());
    if(msg.type==='ok'&&msg.id)f.id=msg.id;
    if(msg.room)f.room=msg.room;
    if(msg.state){f.world=msg.state.world||f.world;f.state={...msg.state,world:f.world};}
  }));
  return f;
}
async function roomCheck(){
  const [hostContext,guestContext]=await Promise.all([browser.newContext({viewport:{width:960,height:720}}),browser.newContext({viewport:{width:900,height:640}})]);
  const [host,guest]=await Promise.all([hostContext.newPage(),guestContext.newPage()]);
  watch(host);watch(guest);const track=observeMatch(host),other=observeMatch(guest);
  await Promise.all([host.goto(url+'#room'),guest.goto(url+'#room')]);
  await click(host,'[data-do="create-room"]');
  const code=await host.locator('.room-code').innerText();
  await guest.getByRole('textbox',{name:'房间码'}).fill(code);
  await guest.locator('#join-form button').click();
  await waitFor(()=>track.room?.members.length===2&&other.room?.members.length===2,'two actual browser clients');
  await click(host,'[data-do="configure"]');await host.locator('[data-field="task"]').selectOption('search');
  await click(host,'[data-do="apply-config"]');
  await waitFor(()=>track.room.config.task==='search'&&other.room.config.task==='search','lobby config broadcast');
  await click(host,'[data-do="start-room"]');await Promise.all([untilActive(host),untilActive(guest)]);
  assert.equal(await host.locator('.world-canvas').getAttribute('data-renderer'),'canvas2d');
  assert.notEqual(track.id,other.id);assert.equal(track.state.team.filter(p=>p.human).length,2);
  assert.equal(other.state.team.filter(p=>!p.human).length,2);
  const me=()=>track.state.team.find(p=>p.id===track.id);
  const guestUnit=()=>track.state.team.find(p=>p.id===other.id);
  const before=guestUnit().ammo;
  await guest.keyboard.down('Space');await waitFor(()=>guestUnit().ammo<before,'guest shot observed by host');await guest.keyboard.up('Space');
  await host.keyboard.down('Space');
  let held=new Set(),recordedMap=false;
  const end=Date.now()+80000;
  while(track.state.phase==='active'&&Date.now()<end){
    const player=me(),target=player.targetMarker||track.state.objective.target;
    if(!target)throw new Error('search target missing');
    const waypoint=nextWaypoint(track.world,player,target);
    const dx=waypoint.x-player.x,dz=waypoint.z-player.z;
    const wanted=new Set();
    if(Math.abs(dx)>.35)wanted.add(dx>0?'d':'a');
    if(Math.abs(dz)>.35)wanted.add(dz>0?'s':'w');
    if(Math.abs(dx)>Math.abs(dz)*2.4){wanted.delete('w');wanted.delete('s');}
    if(Math.abs(dz)>Math.abs(dx)*2.4){wanted.delete('d');wanted.delete('a');}
    for(const key of held)if(!wanted.has(key))await host.keyboard.up(key);
    for(const key of wanted)if(!held.has(key))await host.keyboard.down(key);
    held=wanted;
    if(Math.hypot(target.x-player.x,target.z-player.z)<3.5)await host.keyboard.press('e');
    if(!recordedMap&&track.state.mission.supplies>=1){await guest.keyboard.press('m');await capture(guest,'联机-任务地图');await guest.keyboard.press('Escape');recordedMap=true;}
    await delay(160);
  }
  for(const k of held)await host.keyboard.up(k);await host.keyboard.up('Space');
  assert.equal(track.state.phase,'won',JSON.stringify({pos:me(),target:me().targetMarker,objective:track.state.objective}));
  await Promise.all([host.getByRole('heading',{name:'行动胜利'}).waitFor(),guest.getByRole('heading',{name:'行动胜利'}).waitFor()]);
  const firstResult=track.state.reward;
  await capture(host,'联机-通关结算');
  await click(host,'[data-act="lobby"]');
  await waitFor(()=>track.room?.phase==='lobby'&&other.room?.phase==='lobby','both clients return to ready room');
  await click(host,'[data-page="records"]');assert.equal(await host.locator('.record-table tbody tr').count(),1);
  await click(guest,'[data-page="records"]');assert.equal(await guest.locator('.record-table tbody tr').count(),1);
  console.log('Two product pages completed city search using WASD/E/Space, shared three pickups, matching victory, independent records and room reset.',firstResult);
}
async function lobbyCheck(){
  const ctx=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1});
  const p=await ctx.newPage();watch(p);
  await p.goto(url);await p.getByRole('heading',{name:'行动大厅',exact:true}).waitFor();await p.evaluate(()=>document.fonts.ready);
  assert.equal(await p.locator('[data-zone]').count(),5);
  await capture(p,'大厅-桌面');
  await click(p,'[data-page="gear"]');await click(p,'[data-pick="skin"][data-value="visor"]');await click(p,'[data-pick="role"][data-value="swat"]');
  await click(p,'[data-upgrade="weaponRank"]');await click(p,'[data-do="rename"]');
  await p.locator('#callsign').fill('测试队员');await p.locator('#rename-form button').click();await p.reload();
  await waitFor(()=>p.locator('.operator-id h2').textContent().then(t=>t==='测试队员'),'profile saved');
  assert.match(await p.locator('.operator-id p').innerText(),/特警.*护目镜/);
  assert.match(await p.locator('#identity .coin-chip').innerText(),/45/);
  await click(p,'[data-page="hall"]');await click(p,'[data-do="deploy"]');
  await untilActive(p);await waitFor(()=>p.locator('.world-canvas').getAttribute('data-renderer').then(v=>v==='webgl'),'actual WebGL renderer');
  await p.keyboard.down('w');await delay(680);await p.keyboard.up('w');
  await p.mouse.move(798,374);await p.mouse.down();await delay(650);await p.mouse.up();
  const after=Number(await p.locator('.ammo-values b').innerText());assert.ok(after<26,'mouse fire consumes ammunition');
  await p.keyboard.press('r');await waitFor(()=>p.locator('.ammo-values b').innerText().then(t=>Number(t)>after),'magazine reloaded',10000);
  await capture(p,'实机-城市警戒');
  await p.keyboard.press('m');await p.locator('.large-radar').waitFor();await p.keyboard.press('Escape');
  await p.keyboard.press('Escape');await p.getByRole('heading',{name:'行动暂停'}).waitFor();const time=await p.locator('#battle-clock').textContent();await delay(1200);assert.equal(await p.locator('#battle-clock').textContent(),time);
  await click(p,'[data-act="quit"]');
  await click(p,'[data-zone="3"]');await click(p,'[data-do="configure"]');
  await p.locator('[data-field="weather"]').selectOption('tornado');
  await click(p,'[data-pick="difficulty"][data-value="19"]');
  await click(p,'[data-do="apply-config"]');await click(p,'[data-do="deploy"]');
  await p.waitForSelector('#battle[data-phase="plane"]');await delay(1250);await capture(p,'实机-四人同机');await untilActive(p);
  assert.match(await p.locator('#mission-name').innerText(),/龙卷风/);assert.match(await p.locator('.gun-label').innerText(),/空手|徒手/);
  await p.keyboard.press('e');await waitFor(()=>p.locator('.ammo-values b').innerText().then(t=>Number(t)>0),'pick up personal gear');
  await capture(p,'实机-山地风暴');await goHomeFromBattle(p);
  const local=await ctx.newPage();watch(local);await local.goto(pathToFileURL(path.join(release,'index.html')).href);
  await local.getByRole('heading',{name:'行动大厅',exact:true}).waitFor();await click(local,'[data-do="deploy"]');await untilActive(local);
  console.log('Desktop WebGL, city controls, reload, map, pause, random airborne squad, equipment pickup, persistence and offline file entry passed.');
}
async function mobileCheck(){
  const ctx=await browser.newContext({viewport:{width:393,height:852},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const p=await ctx.newPage();watch(p);await p.goto(url);
  await p.getByRole('heading',{name:'行动大厅',exact:true}).waitFor();await p.evaluate(()=>document.fonts.ready);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await capture(p,'大厅-手机');
  await click(p,'[data-zone="5"]');await click(p,'[data-do="configure"]');await p.locator('[data-field="squadSize"]').selectOption('12');await click(p,'[data-do="apply-config"]');
  await p.setViewportSize({width:852,height:393});
  await click(p,'[data-do="deploy"]');await untilActive(p);await waitFor(()=>p.locator('#team-number').innerText().then(t=>t.endsWith('/16 人')),'four extra reinforcements',18000);
  assert.equal(await p.locator('.world-canvas').getAttribute('data-renderer'),'webgl');
  const fire=p.locator('.fire-pad'),box=await fire.boundingBox(),cdp=await ctx.newCDPSession(p);
  const ammo=Number(await p.locator('.ammo-values b').innerText()),x=box.x+box.width/2,y=box.y+box.height/2;
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});await delay(680);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await waitFor(()=>p.locator('.ammo-values b').innerText().then(t=>Number(t)<ammo),'touch fire');
  const joy=await p.locator('.movement').boundingBox(),jx=joy.x+joy.width/2,jy=joy.y+joy.height/2;
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:jx,y:jy}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:jx+24,y:jy-12}]});await delay(370);
  assert.ok(await p.locator('.movement span').getAttribute('style').then(v=>v?.includes('calc')));
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await capture(p,'实机-手机末日');await goHomeFromBattle(p);
  await click(p,'[data-zone="4"]');await click(p,'[data-do="deploy"]');await untilActive(p);
  await waitFor(()=>p.locator('#battle-weather').innerText().then(t=>t==='降雪'),'snow HUD');
  assert.ok(await p.locator('[data-act="cool"]').isVisible());
  await capture(p,'实机-手机雪原');await goHomeFromBattle(p);
  await click(p,'[data-zone="2"]');await click(p,'[data-do="deploy"]');await untilActive(p);
  await capture(p,'实机-戈壁');
  console.log('Mobile portrait/landscape, actual touch controls, all 16 members, fourth-sector snow, and desert map passed.');
}
try{
  if(suite==='lobby')await lobbyCheck();else if(suite==='room')await roomCheck();else if(suite==='mobile')await mobileCheck();else throw Error('Unknown suite');
  assert.deepEqual(errors,[]);console.log('No uncaught page errors.');
}finally{await browser.close();await service.close();}
