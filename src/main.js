import { CHAPTERS, SKINS, ROLES, LOADOUTS, chapterOf, pad, validConfig, defaultConfig, readSave, writeSave, canPlayCampaign, locateStage, absoluteStage, TOTAL_STAGES, cleanName, battleProfile, recordResult, upgradeCost, escapeHtml as esc, icon } from './data.js';
import { hall, gear, history as historyPage, settings as settingsPage, roomScreen, configSheet, modalHead, action, identity } from './menu.js';
import { RoomClient } from './net.js';
import { createGame } from './sim.js';
import { beginBattle } from './play.js';
import { RadioAudio } from './sound.js';

const $=s=>document.querySelector(s);
const save=readSave(), audio=new RadioAudio(save.settings);
const pages={hall:['行动大厅','crosshair'],room:['小队联机','users-three'],gear:['装备整备','backpack'],records:['行动记录','clipboard-text'],settings:['游戏设置','sliders-horizontal']};
let page=pageFromHash(), client=null, room=null, server=null, battle=null, draft=null, toastTimer=0, busy=false, config=validConfig(save.config), previousRoomPhase='', runStartedAt=0;
if (config.mode==='campaign'&&!canPlayCampaign(save,config.chapter,config.stage)) Object.assign(config,locateStage(save.campaignCleared+1));
function pageFromHash(){const v=location.hash.slice(1);return ['hall','room','gear','records','settings'].includes(v)?v:'hall';}
function newSeed(){return crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff;}
function persist(){if(!writeSave(save))toast('本浏览器暂时无法保存进度。本次行动仍可继续。');}
function toast(msg){const box=$('#toast');box.textContent=msg;box.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.classList.remove('show'),3200);}
function setDrawer(open){document.body.classList.toggle('drawer',open);$('#nav-backdrop').hidden=!open;$('#menu-toggle').setAttribute('aria-expanded',String(open));}
function go(next){if(!Object.hasOwn(pages,next))return;setDrawer(false);if(location.hash!=='#'+next)window.history.pushState(null,'','#'+next);page=next;render();window.scrollTo(0,0);}
function currentConfig(){return room?.config??config;}
function render(){
  if(battle)return;
  $('#identity').innerHTML=identity(save);
  $('#side-nav').innerHTML='<div class="nav-heading">OPERATIONS</div>'+Object.entries(pages).filter(([id])=>id!=='settings').map(([id,[name,glyph]])=>`<button class="navitem ${page===id?'active':''}" data-page="${id}" ${page===id?'aria-current="page"':''}>${icon(glyph)}<span>${name}</span>${page===id?`<i class="ph ph-caret-right nav-end"></i>`:''}</button>`).join('');
  $('.rail-foot .navitem').classList.toggle('active',page==='settings');
  $('#crumb').textContent=pages[page][0];document.title=pages[page][0]+' · 并肩行动';
  const views={hall:()=>hall(save,currentConfig(),room),gear:()=>gear(save),records:()=>historyPage(save),settings:()=>settingsPage(save),room:()=>roomScreen(save,room,client?.id,server,!!server)};
  $('#main').innerHTML=views[page]();
}
function openSheet(html){const dialog=$('#sheet');$('#sheet-body').innerHTML=html;if(!dialog.open)dialog.showModal();}
function closeSheet(){$('#sheet').close();draft=null;}
function editConfig(){
  if(room&&(client.id!==room.hostId||room.phase!=='lobby')){toast('房主可在准备室更改任务配置。');return;}
  draft=validConfig(currentConfig());openSheet(configSheet(draft,save));
}
function updateDraft(key,value){
  if(!draft)return;
  if(['chapter','stage','squadSize','difficulty'].includes(key))value=Number(value);
  draft[key]=value;
  if(key==='chapter')Object.assign(draft,{stage:1,task:'auto',weather:'auto',squadSize:4});
  if(draft.mode==='campaign'&&!canPlayCampaign(save,draft.chapter,draft.stage))Object.assign(draft,locateStage(save.campaignCleared+1));
  draft=validConfig(draft);
  const previousScroll=$('#sheet').scrollTop;$('#sheet-body').innerHTML=configSheet(draft,save);$('#sheet').scrollTop=previousScroll;
}
async function applyConfig(){
  if(!draft)return;
  const next=validConfig(draft);
  if(room){
    if(room.members.length>(next.chapter===5?next.squadSize:4)){toast('队伍人数需能容纳已加入的真人队员。');return;}
    await client.setConfig(next);
  }else{config=next;save.config=config;persist();}
  closeSheet();render();toast('任务配置已保存');
}
async function pickZone(id){
  if(room&&(client.id!==room.hostId||room.phase!=='lobby')){go('room');return;}
  const c=currentConfig(),ch=chapterOf(id);
  if(ch.id===c.chapter)return;
  let mode=c.mode;if(mode==='campaign'&&!canPlayCampaign(save,ch.id,1)){mode='free';toast('已切换为自由行动，可直接体验该战区。');}
  const next=validConfig({...c,chapter:ch.id,stage:1,task:'auto',weather:'auto',mode,squadSize:ch.id===5?Math.max(room?.members.length??1,4):4});
  if(room){await client.setConfig(next);}else{config=next;save.config=next;persist();render();}
}
function saveLoadout(key,value){
  const allowed={role:ROLES,skin:SKINS,weapon:LOADOUTS};
  if(!Object.hasOwn(allowed[key]??{},value))return;
  save[key]=value;persist();render();
  if(client&&room?.phase==='lobby')Promise.resolve(client.setProfile(battleProfile(save))).catch(e=>toast(e.message));
}
function upgrade(key){
  if(!['weaponRank','armorRank'].includes(key))return;
  const cost=upgradeCost(save[key]);if(save[key]>=30||save.coins<cost)return;
  save.coins-=cost;save[key]++;persist();render();audio.radio();toast(`${key==='weaponRank'?'武器':'护具'}已强化至 +${save[key]}`);
  if(client&&room?.phase==='lobby')Promise.resolve(client.setProfile(battleProfile(save))).catch(e=>toast(e.message));
}
function clearBattle(){if(!battle)return;battle.dispose();battle=null;$('#battle').hidden=true;$('#shell').hidden=false;document.body.classList.remove('playing');}
function launch(state,id,isOnline){
  if(battle||!state)return;
  if($('#sheet').open)closeSheet();setDrawer(false);
  runStartedAt=Date.now();const matchKey=isOnline?`${room?.matchId??state.config.seed}-${id}`:`${state.config.seed}-${runStartedAt}`;
  $('#shell').hidden=true;$('#battle').hidden=false;document.body.classList.add('playing');document.title=chapterOf(state.config.chapter).operation+' · 并肩行动';window.scrollTo(0,0);
  battle=beginBattle({root:$('#battle'),initial:state,id,client:isOnline?client:null,settings:save.settings,audio,
    onCamera:mode=>{save.settings.camera=mode;persist();},
    onResult:s=>{
      const cleared=save.campaignCleared,result=recordResult(save,s,matchKey);
      if(save.campaignCleared>cleared&&save.campaignCleared<TOTAL_STAGES&&(!isOnline||save.config.mode==='campaign')){
        config=validConfig({...s.config,...locateStage(save.campaignCleared+1)});
        save.config=config;
      }
      persist();return result;
    },
    onAction:async(what,last)=>{
      if(what==='lobby'&&isOnline){clearBattle();go('room');if(room?.phase==='ended'&&client?.id===room.hostId)await client.backToLobby();return;}
      if(isOnline&&what==='quit'){clearBattle();leaveRoom();go('room');return;}
      clearBattle();
      if((what==='next'||what==='again')&&!isOnline){
        let chosen={...validConfig(last.config)};
        if(what==='next')Object.assign(chosen,locateStage(Math.min(TOTAL_STAGES,absoluteStage(chosen.chapter,chosen.stage)+1)));
        config=validConfig(chosen);save.config=config;persist();startSolo();return;
      }
      go('hall');
    }});
}
function startSolo(){
  if(room){go('room');return;}
  audio.unlock();const seed=newSeed();const c={...config,seed};
  const st=createGame(c,[{id:'local',...battleProfile(save)}]);launch(st,'local',false);
}
function leaveRoom(){
  const old=client;room=null;client=null;previousRoomPhase='';if(old)old.leave();
}
function newClient(){
  if(client)return client;
  let candidate=new RoomClient({
    onRoom:r=>{
      if(client!==candidate)return;const oldPhase=previousRoomPhase,oldMatch=room?.matchId;room=r;previousRoomPhase=r?.phase??'';
      if(battle&&r?.matchId&&oldMatch&&r.matchId!==oldMatch)clearBattle();
      if(battle&&r?.phase==='lobby'&&['playing','ended'].includes(oldPhase)){clearBattle();go('room');}
      else if(!battle)render();
    },
    onState:s=>{
      if(client!==candidate)return;
      if(!battle)launch(s,candidate.id,true);else battle.push(s);
    },
    onError:e=>{if(client===candidate)toast(e?.message||String(e));},
    onClose:evt=>{
      if(client!==candidate)return;
      if(evt?.reconnecting){toast(evt.reason||'连接中断，正在恢复原有席位。');return;}
      if(battle)clearBattle();room=null;client=null;previousRoomPhase='';go('room');toast('已断开房间连接，可以重新加入。');
    }});
  client=candidate;return client;
}
async function withRoomJob(fn){
  if(busy)return;busy=true;
  try{await fn();} catch(e){toast(e?.message||'房间操作未完成');if(!room)leaveRoom();}finally{busy=false;}
}
async function joinRoom(code){
  if(!server){toast('请通过本地联机服务进入。');return;}
  audio.unlock();
  await withRoomJob(async()=>{const n=newClient();room=code?await n.join(code,battleProfile(save)):await n.create(battleProfile(save),{...config,seed:newSeed()});go('room');});
}
function rename(){openSheet(modalHead('CALLSIGN','修改队员呼号')+`<form id="rename-form"><label class="field"><span>队员呼号</span><input id="callsign" maxlength="14" autocomplete="off" required value="${esc(save.name)}"></label><div class="modal-foot"><button class="button primary">${icon('check')}保存呼号</button></div></form>`);}
async function handleButton(b){
  if(b.disabled||b.closest('#battle'))return;
  audio.unlock();audio.click();
  if(b.dataset.page){go(b.dataset.page);return;}
  if(b.dataset.zone){await pickZone(Number(b.dataset.zone));return;}
  if(b.dataset.upgrade){upgrade(b.dataset.upgrade);return;}
  if(b.dataset.toggle){const k=b.dataset.toggle;save.settings[k]=!save.settings[k];if(k==='sound'&&save.settings.sound){audio.unlock();audio.radio();}persist();render();return;}
  if(b.dataset.pick){
    const k=b.dataset.pick,v=b.dataset.value;
    if(draft&&b.closest('#sheet'))updateDraft(k,v);
    else if(k==='quality'||k==='camera'){save.settings[k]=v;persist();render();}
    else saveLoadout(k,v);return;
  }
  switch(b.dataset.do){
    case 'home':go('hall');break;
    case 'close':closeSheet();break;
    case 'configure':editConfig();break;
    case 'apply-config':await applyConfig();break;
    case 'deploy':startSolo();break;
    case 'room-page':go('room');break;
    case 'prev-zone':await pickZone((currentConfig().chapter+3)%5+1);break;
    case 'next-zone':await pickZone(currentConfig().chapter%5+1);break;
    case 'rename':rename();break;
    case 'create-room':await joinRoom('');break;
    case 'leave-room':leaveRoom();go('room');break;
    case 'start-room':audio.unlock();await withRoomJob(()=>client.start());break;
    case 'reset-room':await withRoomJob(()=>client.backToLobby());break;
  }
}
document.addEventListener('click',e=>{
  const btn=e.target.closest('button');
  if(btn)handleButton(btn).catch(err=>toast(err.message||'操作未完成'));
});
document.addEventListener('change',e=>{if(e.target.dataset.field)updateDraft(e.target.dataset.field,e.target.value);if(e.target.id==='volume')persist();});
document.addEventListener('input',e=>{if(e.target.id==='volume'){save.settings.volume=Number(e.target.value);$('#volume-value').textContent=save.settings.volume+'%';}});
document.addEventListener('submit',e=>{
  if(e.target.id==='join-form'){e.preventDefault();const code=new FormData(e.target).get('room-code')?.trim().toUpperCase();if(code)joinRoom(code);}
  if(e.target.id==='rename-form'){e.preventDefault();save.name=cleanName($('#callsign').value);if(client&&room?.phase==='lobby')Promise.resolve(client.setProfile(battleProfile(save))).catch(err=>toast(err.message));persist();closeSheet();render();}
});
$('#menu-toggle').addEventListener('click',()=>setDrawer(!document.body.classList.contains('drawer')));
$('#nav-backdrop').addEventListener('click',()=>setDrawer(false));
$('#sheet').addEventListener('close',()=>{if(!$('#sheet').open)draft=null;});
$('#sheet').addEventListener('click',e=>{if(e.target===$('#sheet')){const rect=$('#sheet').getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)closeSheet();}});
window.addEventListener('popstate',()=>{if(!battle){page=pageFromHash();setDrawer(false);render();}});
window.addEventListener('hashchange',()=>{if(!battle){page=pageFromHash();render();}});
render();
if(['http:','https:'].includes(location.protocol)){
  fetch('./api/info',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(info=>{if(info?.status==='online'){server=info;if(page==='room'&&!battle)render();}}).catch(()=>{});
}
