import * as THREE from 'three';
import {groundAt} from './world.js';
import {Batches,createLibrary} from './view-shapes.js';
import {buildWorld} from './view-world.js';
import {drawActors,flightPose,viewedPlayer} from './view-actors.js';
import {createCanvasView} from './view-fallback.js';
import {createBattleCamera,renderScale} from './view-camera.js';
import {createDaylight} from './view-daylight.js';
import {createHumanRenderer} from './view-humans.js';

function threeView(canvas,initialSettings){
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance',stencil:false});
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.02;
  renderer.shadowMap.type=THREE.PCFShadowMap;
  const gl=renderer.getContext(),gpu=gl.getExtension('WEBGL_debug_renderer_info');
  const software=!!gpu&&/swiftshader|llvmpipe|softpipe|software|basic render/i.test(gl.getParameter(gpu.UNMASKED_RENDERER_WEBGL));
  const bufferLimit=gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(54,1,.08,230);
  const library=createLibrary(),figures=new Batches(scene,library,true);
  const daylight=createDaylight(scene,renderer),humans=createHumanRenderer(scene);
  let settings={quality:'standard',shake:true,...initialSettings};
  const rig=createBattleCamera(camera,settings.camera);
  let map=null,world=null,player=null,worldKey='',lightKey='',width=0,height=0,density=0;
  const frame={x:0,z:0,halfX:25,halfZ:25,pitch:.84,yaw:.19,tactical:true,camera,humans,chapter:1,low:false,
    floor:(x,z)=>world?groundAt(world,x,z):0};
  function resize(){
    const rect=canvas.getBoundingClientRect();
    const w=Math.max(1,Math.round(rect.width)),h=Math.max(1,Math.round(rect.height));
    const ratio=renderScale(w,h,window.devicePixelRatio||1,settings.quality,bufferLimit);
    if(w===width&&h===height&&Math.abs(density-ratio)<.001)return;
    width=w;height=h;density=ratio;
    renderer.setDrawingBufferSize(w,h,ratio);
  }
  function setSettings(next){
    settings={...settings,...next};frame.low=software||settings.quality==='low';
    if(next?.camera)rig.setMode(next.camera);
    resize();
  }
  function render(state,id,dt=1/60){
    if(!state?.world)return;
    if(width<=1||height<=1)resize();
    const chapter=state.config.chapter,key=chapter+'/'+state.world.seed;
    if(worldKey!==key){
      map?.dispose();world=state.world;worldKey=key;lightKey='';
      rig.setWorld(world);map=buildWorld(scene,library,state,{low:frame.low});frame.chapter=chapter;
    }
    const lighting=state.weather+'/'+settings.quality;
    if(lightKey!==lighting){daylight.apply(chapter,state.weather,world.size,settings.quality,software);lightKey=lighting;}
    player=viewedPlayer(state,id);
    const focus=flightPose(state,player),aspect=width/height;
    const cam=rig.update(state,player,focus,aspect,dt);
    if(settings.shake&&!cam.fly){
      let amount=0;
      if(state.hazard?.active&&state.hazard.kind==='quake'){
        amount=.09*Math.max(0,1-Math.hypot(player.x-state.hazard.x,player.z-state.hazard.z)/((state.hazard.radius||5)+9));
      }
      if(player.firing)amount+=player.weapon==='mg'?.012:.006;
      if(amount){camera.translateX(Math.sin(state.time*61)*amount);camera.translateY(Math.sin(state.time*43)*amount*.55);camera.updateMatrixWorld();}
    }
    library.focus.set(focus.x,focus.y+1.12,focus.z);
    library.cutEnabled.value=cam.tactical&&!cam.fly?1:0;
    library.slope.value=Math.tan(cam.pitch);
    library.cameraHeading.value.set(Math.sin(cam.yaw),Math.cos(cam.yaw));
    Object.assign(frame,{x:focus.x,z:focus.z,pitch:cam.pitch,yaw:cam.yaw,tactical:cam.tactical,clearance:cam.clearance,height,localId:id});
    frame.halfX=cam.tactical?cam.span*Math.max(1,aspect)*.90+4:53;
    frame.halfZ=cam.tactical?cam.span*1.4+4:53;
    humans.begin(state,frame);drawActors(figures,state,id,frame);humans.finish();
    renderer.render(scene,camera);
  }
  setSettings(initialSettings);
  return {render,resize,setSettings,
    aimAt:(x,y)=>player?rig.aimAt(canvas,x,y,player,frame.floor):null,
    screenVector:rig.screenVector,worldVector:rig.worldVector,orbit:rig.orbit,setMode:rig.setMode,
    get mode(){return rig.mode;},get yaw(){return rig.yaw;},
    dispose(){
      map?.dispose();humans.dispose();figures.dispose();daylight.dispose();library.dispose();
      renderer.dispose();if(!gl.isContextLost())renderer.forceContextLoss();
    }};
}

export function createView(canvas, initialSettings = {}) {
  let settings = {...initialSettings}, engine, fallback = false, closed = false;
  function useFallback() {
    if (fallback || closed) return;
    fallback = true;
    engine?.dispose();
    engine = createCanvasView(canvas, settings);
    canvas.dataset.renderer = 'canvas2d';
  }
  try {
    engine = threeView(canvas, settings);
    canvas.dataset.renderer = 'webgl';
  } catch { useFallback(); }
  function lost(event) { event.preventDefault(); useFallback(); }
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (!closed) engine?.resize(); }) : null;
  observer?.observe(canvas);
  const resize = () => { if (!closed) engine?.resize(); };
  window.addEventListener('resize', resize);
  canvas.addEventListener('webglcontextlost', lost);
  return {
    render(state, playerId, dt) {
      if (closed) return;
      try { engine.render(state, playerId, dt); }
      catch (error) {
        if (fallback) throw error;
        console.warn('3D 场景中断，已切换到兼容画面。', error);
        useFallback(); engine.render(state, playerId, dt);
      }
    },
    aimAt: (x, y) => engine.aimAt(x, y), resize,
    screenVector:(x,z)=>engine.screenVector?.(x,z)??{x,z},
    worldVector:(x,z)=>engine.worldVector?.(x,z)??{x,z},
    orbit:(dx,dy)=>engine.orbit?.(dx,dy),
    setMode:mode=>engine.setMode?.(mode),
    get mode(){return engine.mode||'tactical';},
    get yaw(){return engine.yaw||0;},
    setSettings(next) { settings = {...settings, ...next}; engine.setSettings(settings); },
    dispose() {
      if (closed) return;
      closed = true; observer?.disconnect();
      window.removeEventListener('resize', resize); canvas.removeEventListener('webglcontextlost', lost);
      engine.dispose();
    },
  };
}
