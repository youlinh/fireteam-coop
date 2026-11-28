import * as THREE from 'three';
import { groundAt } from './world.js';
import { Batches, createLibrary } from './view-shapes.js';
import { buildWorld } from './view-world.js';
import { drawActors, flightPose, viewedPlayer } from './view-actors.js';
import { createCanvasView } from './view-fallback.js';

const pitch = .84;
const sinPitch = Math.sin(pitch), cosPitch = Math.cos(pitch);
const yaw = .19, sinYaw = Math.sin(yaw), cosYaw = Math.cos(yaw);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function threeView(canvas, initialSettings) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const gl = renderer.getContext();
  const gpu = gl.getExtension('WEBGL_debug_renderer_info');
  const software = gpu ? /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gl.getParameter(gpu.UNMASKED_RENDERER_WEBGL)) : false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(37, 1, .14, 200);
  const library = createLibrary(), figures = new Batches(scene, library, true);
  library.slope.value = Math.tan(pitch);
  library.cameraHeading.value.set(sinYaw,cosYaw);
  const hemisphere = new THREE.HemisphereLight(0xe8f1e9, 0xa39778, 1.72);
  const sun = new THREE.DirectionalLight(0xffedcc, 2.38);
  sun.castShadow = true;
  sun.shadow.normalBias = .035;
  sun.shadow.bias = -.0003;
  sun.shadow.camera.near = .4;
  sun.shadow.camera.far = 96;
  for (const side of ['top', 'right']) sun.shadow.camera[side] = 25;
  for (const side of ['bottom', 'left']) sun.shadow.camera[side] = -25;
  sun.shadow.mapSize.set(1024, 1024);
  const fill = new THREE.DirectionalLight(0xc7e0e5, .37);
  fill.position.set(4, 7, 9);
  scene.add(hemisphere, sun, sun.target, fill);
  const target = new THREE.Vector3(), desired = new THREE.Vector3(), optical = new THREE.Vector3();
  const ray = new THREE.Raycaster(), screen = new THREE.Vector2(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  let settings = { quality: 'standard', shake: true, ...initialSettings };
  let width = 0, height = 0, ratio = 1, initialized = false, span = 20, worldKey = '', map = null, staticWorld = null, lastWeather = '', lastPhase = '';
  let budgetScale = 1, slow = 0, frames = 0;
  const frame = { x: 0, z: 0, halfX: 17, halfZ: 17, pitch, low: false, floor: (x, z) => staticWorld ? groundAt(staticWorld, x, z) : 0 };
  function resize() {
    const bounds = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(bounds.width || canvas.clientWidth || 1)), h = Math.max(1, Math.round(bounds.height || canvas.clientHeight || 1));
    const q = settings.quality;
    const pixelBudget = (software ? 640000 : q === 'high' ? 2400000 : q === 'low' ? 690000 : 1450000) * budgetScale;
    const maxRatio = software ? 1 : q === 'high' ? 1.7 : q === 'low' ? .91 : 1.30;
    const r = Math.max(.50, Math.min(window.devicePixelRatio || 1, maxRatio, Math.sqrt(pixelBudget / (w * h))));
    if (w !== width || h !== height || Math.abs(ratio - r) > .018) {
      width = w; height = h; ratio = r;
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
    }
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  function setSettings(next) {
    const oldQuality = settings.quality;
    settings = { ...settings, ...next };
    renderer.shadowMap.enabled = !software && settings.quality !== 'low';
    frame.low = software || settings.quality === 'low';
    if (oldQuality !== settings.quality) { budgetScale = 1; slow = 0; frames = 0; }
    resize();
  }
  function lighting(chapter, weather) {
    const name = chapter + ':' + weather;
    if (name === lastWeather) return;
    lastWeather = name;
    const storm = weather === 'rain' || weather === 'tornado';
    const snow = chapter === 4;
    sun.color.set(snow ? 0xe8f2ff : storm ? 0xe0e8d7 : chapter === 2 ? 0xffdfac : 0xffedce);
    sun.intensity = storm ? 1.60 : snow ? 2.06 : 2.38;
    hemisphere.color.set(storm ? 0xd1e0db : snow ? 0xe2f2ff : 0xe8f1e9);
    hemisphere.groundColor.set(snow ? 0xa8c0c6 : chapter === 2 ? 0xb09772 : 0xa39778);
    hemisphere.intensity = storm ? 1.50 : 1.30;
    if (scene.fog) scene.fog.density = storm ? .014 : snow ? .009 : .0065;
  }
  function render(state, playerId, dt = 1 / 60) {
    if (!state?.world) return;
    if (width <= 1 || height <= 1) resize();
    if (width <= 1 || height <= 1) return;
    const chapter = state.config?.chapter || 1, id = `${chapter}/${state.config?.stage || 1}/${state.world.seed ?? state.config?.seed ?? 0}`;
    if (id !== worldKey) {
      map?.dispose();
      staticWorld = state.world;
      map = buildWorld(scene, library, state);
      worldKey = id; lastWeather = ''; initialized = false;
    }
    lighting(chapter, state.weather);
    const p = viewedPlayer(state, playerId), plane = state.phase === 'plane', aerial = plane || state.phase === 'drop';
    const focus = flightPose(state, p);
    const step = clamp(Number.isFinite(dt) ? dt : 1 / 60, .001, .16), t = state.time || 0, aspect = width / height;
    const lead = aerial ? 0 : p.aiming ? 1.73 : p.moving ? .40 : .12;
    desired.set(focus.x + Math.sin(p.angle || 0) * lead, focus.y + (plane ? -.15 : aerial ? .85 : .50), focus.z + Math.cos(p.angle || 0) * lead - (aerial ? .64 : 1.1));
    const cabin=plane && chapter===3 && state.phaseTime>.75;
    const targetSpan = Math.max(cabin?7.6:plane ? 16.0 : p.aiming ? 14.2 : 18.2, (cabin?6.8:plane ? 14.4 : p.aiming ? 11.6 : 13.8) / aspect);
    if (!initialized || lastPhase !== 'plane' && plane) {
      target.copy(desired); span = targetSpan; initialized = true;
    } else {
      target.lerp(desired, 1 - Math.exp(-step * (aerial ? 13 : 10.5)));
      span += (targetSpan - span) * (1 - Math.exp(-step * 7.5));
    }
    lastPhase = state.phase;
    let shake = 0;
    if (settings.shake && !aerial) {
      if (state.hazard?.active && (state.hazard.kind === 'quake' || state.weather === 'quake')) {
        const d = Math.hypot(p.x - state.hazard.x, p.z - state.hazard.z);
        shake = .14 * Math.max(0, 1 - d / ((state.hazard.radius || 5) + 9));
      }
      if (p.firing) shake += p.weapon === 'mg' ? .049 : .027;
    }
    optical.copy(target);
    optical.x += Math.sin(t * 75.2) * shake;
    optical.z += Math.sin(t * 56.3 + .7) * shake;
    const distance = span / (2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)));
    camera.position.set(optical.x+sinYaw*cosPitch*distance, optical.y+sinPitch*distance, optical.z+cosYaw*cosPitch*distance);
    camera.lookAt(optical);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    const lightX = Math.round(target.x / 2) * 2, lightZ = Math.round(target.z / 2) * 2;
    sun.target.position.set(lightX, .3, lightZ);
    sun.position.set(lightX - 18, 34, lightZ - 12);
    library.focus.set(focus.x, focus.y + 1.13, focus.z);
    library.cutEnabled.value = aerial ? 0 : 1;
    frame.x = optical.x; frame.z = optical.z - optical.y * (cosPitch / sinPitch);
    frame.halfX = span * aspect * .85 + 2; frame.halfZ = span * .85 / sinPitch + 3;
    drawActors(figures, state, playerId, frame);
    renderer.render(scene, camera);
    if (++frames > 15 && frame.low && !aerial) {
      if (dt > .049 && dt < .25) slow++; else if (slow > 0) slow--;
      if (slow > 20 && budgetScale > .69) { budgetScale *= .84; slow = 0; resize(); }
    }
  }
  function aimAt(clientX, clientY) {
    if (!initialized) return {x: target.x, z: target.z};
    const rect = canvas.getBoundingClientRect();
    screen.set((clientX - rect.left) / (rect.width || 1) * 2 - 1, 1 - (clientY - rect.top) / (rect.height || 1) * 2);
    ray.setFromCamera(screen, camera);
    ground.constant = 0;
    if (!ray.ray.intersectPlane(ground, hit)) return {x: target.x, z: target.z};
    for (let i = 0; i < 2; i++) {
      const elevation = frame.floor(hit.x, hit.z);
      if (Math.abs(-ground.constant - elevation) < .02) break;
      ground.constant = -elevation;
      ray.ray.intersectPlane(ground, hit);
    }
    return {x: hit.x, z: hit.z};
  }
  setSettings(initialSettings);
  return {
    render, resize, aimAt, setSettings,
    screenVector:(x,z)=>({x:x*cosYaw+z*sinYaw,z:z*cosYaw-x*sinYaw}),
    worldVector:(x,z)=>({x:x*cosYaw-z*sinYaw,z:z*cosYaw+x*sinYaw}),
    dispose() { map?.dispose(); figures.dispose(); library.dispose(); sun.shadow.dispose(); renderer.dispose(); if(!gl.isContextLost())renderer.forceContextLoss(); },
  };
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
    setSettings(next) { settings = {...settings, ...next}; engine.setSettings(settings); },
    dispose() {
      if (closed) return;
      closed = true; observer?.disconnect();
      window.removeEventListener('resize', resize); canvas.removeEventListener('webglcontextlost', lost);
      engine.dispose();
    },
  };
}
