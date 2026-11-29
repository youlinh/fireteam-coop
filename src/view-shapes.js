import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { surfaceLibrary, projectTexture } from './view-materials.js';
import { environmentCut, environmentShape, installEnvironmentMaterials, projectedEnvironment } from './view-environment-library.js';

export const regionStyles = {
  1: { sky: 0xb7d0d5, ground: 0xadaba0, road: 0x596363, verge: 0xc6c3b4, wall: [0xb9b3a2, 0xb4c1be, 0xc9b59d, 0xa5b4ac], roof: 0x808d88, accent: 0x317484, brush: 0x768167 },
  2: { sky: 0xe4cda3, ground: 0xd9b17a, road: 0xc49a67, verge: 0xe1bd88, wall: [0xc99865, 0xd6af7c, 0xbf8d5b, 0xe0bb88], roof: 0xa98662, accent: 0x427b72, brush: 0xa2a06b },
  3: { sky: 0xb8c8b4, ground: 0x9aa486, road: 0x848574, verge: 0xb2ad94, wall: [0x979f86, 0xa7aa94, 0x8e9c8e, 0xb0ac92], roof: 0x677e74, accent: 0xb88f50, brush: 0x627b53 },
  4: { sky: 0xc8dfe8, ground: 0xd5e3e5, road: 0xadc4ca, verge: 0xe5ece7, wall: [0x879da3, 0xa5ac9e, 0x949da8, 0x84999a], roof: 0xc6dce0, accent: 0xdf9561, brush: 0x78939a },
  5: { sky: 0xc9d4bc, ground: 0xabaf91, road: 0x84877b, verge: 0xc8c7ad, wall: [0xb6b39e, 0x9ea995, 0xc0b69e, 0xa7af9e], roof: 0x7d8980, accent: 0xd4934b, brush: 0x718456 },
};

export const slotColors = [0x58dfc5, 0x79b9ff, 0xeecc73, 0xc1a4f1];

export function randomSource(seed = 1) {
  let hash = 2166136261;
  for (const char of String(seed)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return () => {
    hash = (hash + 0x6d2b79f5) | 0;
    let n = Math.imul(hash ^ (hash >>> 15), 1 | hash);
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function surfaceTexture(seed, coarse) {
  const random = randomSource(seed);
  const canvas = document.createElement('canvas');
  const size = coarse ? 256 : 128;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const wave = Math.sin(x * 2 * Math.PI / size) * Math.cos(y * 4 * Math.PI / size);
      const value = (coarse ? 231 : 240) + (random() - 0.5) * (coarse ? 28 : 14) + wave * (coarse ? 6 : 3);
      const i = (y * size + x) * 4;
      pixels.data[i] = value;
      pixels.data[i + 1] = value;
      pixels.data[i + 2] = value;
      pixels.data[i + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  if (coarse) {
    for (let i = 0; i < 600; i++) {
      ctx.fillStyle = i % 3 ? 'rgba(70,69,60,.12)' : 'rgba(255,255,245,.32)';
      const r = random() * 1.2 + .4;
      ctx.fillRect(random() * size, random() * size, r * (1 + random()), r);
    }
  }
  const texture = canvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

const signs = [
  ['police', 'POLICE', '#e9eee3', '#275768'], ['metro', 'METRO  04', '#eceddd', '#41716b'],
  ['supply', '军  需', '#f2f3dc', '#37624e'], ['rescue', '救 援 站', '#faf5e3', '#56806b'],
  ['field', 'FIELD  OPS', '#f2e0b2', '#63725a'], ['cargo', 'CARGO', '#ece0bd', '#62725c'],
  ['arctic', 'NORTH  7', '#f3ead4', '#4a6b77'], ['castle', 'FORT', '#f1dbaf', '#815d46'],
  ['aid', 'AID', '#fff6da', '#b27239'], ['med', '+', '#f5f4e6', '#377f70'],
  ['air', '27', '#d6dcc8', '#536766'], ['alert', '!', '#faf0ce', '#b48246'],
  ['slot1', '1', '#0e302f', '#65e1c9'], ['slot2', '2', '#183044', '#8bc6ff'],
  ['slot3', '3', '#40341f', '#f4d27d'], ['slot4', '4', '#332e49', '#cab4f6'],
  ['checkpoint', 'CHECKPOINT', '#edf0de', '#4b665e'], ['market', 'MARKET', '#f0e5d1', '#956d57'],
  ['works', 'WORKS', '#f0ead4', '#697a7b'], ['relay', 'RELAY', '#fff0cd', '#986b42'],
  ['clinic', 'CLINIC', '#eff2da', '#4c7666'], ['evac', 'EVAC', '#fff4d1', '#ab723d'],
  ['hardware', '瑞 丰 五 金', '#eee3ce', '#6f423b'], ['pharmacy', '南 街 药 房', '#f1eee3', '#356659'],
  ['deli', '河 岸 食 品', '#efe6d1', '#585747'], ['apartment', '安平里  12', '#ece7d7', '#465960'],
  ['garage', '城西修理厂', '#efe3c7', '#666960'], ['postal', '社区服务站', '#eee9d8', '#48615c'],
];
for(let n=5;n<=16;n++) signs.push(['slot'+n,String(n),'#153139',['#65e1c9','#8bc6ff','#f4d27d','#cab4f6'][(n-1)%4]]);

function signAtlas() {
  const canvas = document.createElement('canvas');
  const cols = 4, rows = Math.ceil(signs.length/cols), width = 192, height = 72;
  canvas.width = cols * width;
  canvas.height = rows * height;
  const ctx = canvas.getContext('2d');
  const coordinates = new Map();
  signs.forEach(([key, text, ink, paper], i) => {
    const x = (i % cols) * width, y = Math.floor(i / cols) * height;
    ctx.fillStyle = paper;
    ctx.beginPath();
    ctx.roundRect(x + 3, y + 3, width - 6, height - 6, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(243,245,222,.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 9, y + 9, width - 18, height - 18);
    ctx.fillStyle = ink;
    let fontSize = 41;
    do {
      ctx.font = `bold ${fontSize--}px "Segoe UI", "Microsoft YaHei", sans-serif`;
    } while (ctx.measureText(text).width > width - 28 && fontSize > 15);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + width / 2, y + height / 2 - 1);
    coordinates.set(key, [(x + 2) / canvas.width, 1 - (y + height - 2) / canvas.height, (width - 4) / canvas.width, (height - 4) / canvas.height]);
  });
  return { texture: canvasTexture(canvas), coordinates };
}

function makeWedge() {
  const a = [-.5, -.5, -.5], b = [.5, -.5, -.5], c = [-.5, -.5, .5], d = [.5, -.5, .5], e = [-.5, .5, .5], f = [.5, .5, .5];
  const vertices = [a, b, d, a, d, c, c, d, f, c, f, e, a, e, f, a, f, b, a, c, e, b, f, d];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices.flat(), 3));
  geometry.computeVertexNormals();
  return geometry;
}

function makeTriangle() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, 0, -1, 0], 3));
  g.computeVertexNormals();
  return g;
}

export function createLibrary() {
  const coarse = surfaceTexture(773, true), fine = surfaceTexture(271, false);
  const surfaces = surfaceLibrary();
  const atlas = signAtlas();
  const textures = [coarse, fine, atlas.texture];
  const geometries = new Map();
  const materials = new Map();
  const focus = new THREE.Vector3(0, -100, 0);
  const cutEnabled = { value: 0 };
  const slope = { value: 1.22 };
  const cameraHeading = { value: new THREE.Vector2(0,1) };
  const matte = (extra = {}) => new THREE.MeshStandardMaterial({ roughness: .9, metalness: .035, ...extra });
  const basic = (extra = {}) => new THREE.MeshBasicMaterial(extra);
  const noDepth = { depthWrite: false, side: THREE.DoubleSide };
  materials.set('stone', matte({ map: fine }));
  materials.set('wood', matte({ map: fine, roughness: .98 }));
  materials.set('metal', matte({ roughness: .65, metalness: .17 }));
  materials.set('glass', matte({ roughness: .28, metalness: .24 }));
  materials.set('cloth', matte({ roughness: .98 }));
  materials.set('actor', matte({ roughness: .79 }));
  materials.set('equip', matte({ roughness: .55, metalness: .12 }));
  materials.set('soil', matte({ map: fine }));
  materials.set('pavement', matte({ map: surfaces.get('asphalt'), roughness: .76 }));
  materials.set('masonry', matte({ map: surfaces.get('concrete'), roughness: .91 }));
  materials.set('sandstone', matte({ map: surfaces.get('sand'), roughness: .98 }));
  materials.set('uniform', matte({ map: surfaces.get('uniform'), roughness: .93 }));
  materials.set('plain', basic());
  materials.set('sign', basic({ map: atlas.texture, side: THREE.DoubleSide, transparent: true, alphaTest: .22 }));
  materials.set('badge', basic({ map: atlas.texture, ...noDepth, depthTest: false, transparent: true, alphaTest: .22 }));
  materials.set('marker', basic({ ...noDepth, transparent: true, opacity: .91 }));
  materials.set('halo', basic({ ...noDepth, transparent: true, opacity: .28 }));
  materials.set('shadow', basic({ ...noDepth, transparent: true, opacity: .15 }));
  materials.set('mist', basic({ ...noDepth, transparent: true, opacity: .34 }));
  materials.set('always', basic({ ...noDepth, depthTest: false, transparent: true, opacity: .98 }));
  installEnvironmentMaterials(materials, surfaces, textures);

  // Open a patterned cutaway when a building passes between the camera and its player.
  for (const key of ['stone', 'wood', 'metal', 'glass', 'cloth','pavement','masonry','sandstone',...environmentCut]) {
    const mat = materials.get(key);
    mat.onBeforeCompile = shader => {
      const projection = {pavement:2.75, masonry:2.4, sandstone:2.5,...projectedEnvironment}[key];
      if (projection) projectTexture(shader,projection,key);
      shader.uniforms.trailFocus = { value: focus };
      shader.uniforms.trailCut = cutEnabled;
      shader.uniforms.trailSlope = slope;
      shader.uniforms.cameraHeading = cameraHeading;
      shader.vertexShader = 'varying vec3 trailPosition;\n' + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n trailPosition = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = 'varying vec3 trailPosition; uniform vec3 trailFocus; uniform vec2 cameraHeading; uniform float trailCut; uniform float trailSlope;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        vec3 sep = trailPosition - trailFocus;
        float along = dot(sep.xz,cameraHeading);
        if (trailCut > 0.5 && sep.y > 0.12 && along > 0.18 && along < 13.0) {
          vec2 screenSep = vec2(dot(sep.xz,vec2(cameraHeading.y,-cameraHeading.x)), (sep.y - trailSlope * along) * 0.67);
          float weight = 1.0 - smoothstep(0.75, 2.0, length(screenSep));
          float pattern = fract(dot(mod(floor(gl_FragCoord.xy), 4.0), vec2(0.31, 0.57)));
          if (pattern < weight * 0.82) discard;
        }
      `);
    };
    mat.customProgramCacheKey = () => 'trail-world-cutaway-'+key;
  }

  const colors = new Map();
  function color(tint) {
    if (!colors.has(tint)) colors.set(tint, new THREE.Color(tint));
    return colors.get(tint);
  }
  function shape(name) {
    if (geometries.has(name)) return geometries.get(name);
    let geo;
    if (name.startsWith('sign/')) {
      geo = new THREE.PlaneGeometry(1, 1);
      let [u, v, du, dv] = atlas.coordinates.get(name.slice(5)) || atlas.coordinates.get('field');
      if (name.startsWith('sign/slot')) { u += du * .31; du *= .38; }
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, u + uv.getX(i) * du, v + uv.getY(i) * dv);
    } else if ((geo = environmentShape(name))) {
      // Terrain and architectural meshes use the same instance and disposal path.
    } else {
      switch (name) {
        case 'box': geo = new THREE.BoxGeometry(1, 1, 1); break;
        case 'softbox': geo = new RoundedBoxGeometry(1, 1, 1, 2, .13); break;
        case 'torso': geo = new THREE.LatheGeometry([[-.50,.29],[-.43,.36],[-.12,.39],[.13,.47],[.28,.50],[.39,.43],[.49,.24]].map(([y,r])=>new THREE.Vector2(r,y)),18); break;
        case 'limb': geo = new THREE.CapsuleGeometry(.5,.60,3,9).scale(1,1/1.60,1); break;
        case 'cyl': geo = new THREE.CylinderGeometry(.5, .5, 1, 12); break;
        case 'taper': geo = new THREE.CylinderGeometry(.38, .5, 1, 10); break;
        case 'cone': geo = new THREE.ConeGeometry(.5, 1, 9); break;
        case 'ball': geo = new THREE.SphereGeometry(.5, 12, 8); break;
        case 'jag': geo = new THREE.IcosahedronGeometry(.5, 0); break;
        case 'stone': geo = new THREE.IcosahedronGeometry(.5, 1); break;
        case 'ring': geo = new THREE.RingGeometry(.40, .50, 36).rotateX(-Math.PI / 2); break;
        case 'thinring': geo = new THREE.RingGeometry(.468, .5, 48).rotateX(-Math.PI / 2); break;
        case 'disk': geo = new THREE.CircleGeometry(.5, 24).rotateX(-Math.PI / 2); break;
        case 'triangle': geo = makeTriangle(); break;
        case 'ramp': geo = makeWedge(); break;
        case 'canopy': geo = new THREE.SphereGeometry(.5, 20, 6, 0, Math.PI * 2, 0, Math.PI * .51); break;
        case 'stripe': geo = new THREE.SphereGeometry(.504, 3, 6, 0, Math.PI / 4, 0, Math.PI * .51); break;
        default: geo = new THREE.BoxGeometry(1, 1, 1);
      }
    }
    geometries.set(name, geo);
    return geo;
  }
  return {
    color, shape, materials, coarse, surfaces, focus, cutEnabled, slope, cameraHeading,
    dispose() {
      for (const g of geometries.values()) g.dispose();
      for (const m of materials.values()) m.dispose();
      for (const t of textures) t.dispose();
      surfaces.dispose();
    },
  };
}

export class Batches {
  constructor(scene, library, dynamic = false) {
    this.scene = scene;
    this.library = library;
    this.dynamic = dynamic;
    this.buckets = new Map();
    this.v = new THREE.Vector3();
    this.scale = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this.matrix = new THREE.Matrix4();
    this.base = new THREE.Matrix4();
    this.hasBase = false;
    this.direction = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
  }
  root(x, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0) {
    this.hasBase = x !== null && x !== undefined;
    if (!this.hasBase) return;
    this.base.compose(this.v.set(x, y, z), this.q.setFromEuler(this.euler.set(pitch, yaw, roll, 'YXZ')), this.scale.setScalar(1));
  }
  #expand(bucket, capacity) {
    const { library, dynamic, scene } = this;
    const previous = bucket.mesh;
    const mesh = new THREE.InstancedMesh(library.shape(bucket.shape), library.materials.get(bucket.material), capacity);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    if (dynamic) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    mesh.frustumCulled = false;
    const lit = ['stone', 'wood', 'metal', 'cloth', 'actor', 'equip', 'glass','masonry','sandstone','uniform',...environmentCut].includes(bucket.material);
    mesh.castShadow = lit && !['triangle', 'ring', 'thinring', 'disk','groundCard'].includes(bucket.shape) && !['treeLine','skyline','marking','pavers','fenestration'].includes(bucket.material);
    mesh.receiveShadow = lit || bucket.material === 'soil' || bucket.material === 'pavement';
    mesh.renderOrder = { shadow: 1, contact:1, halo: 2, marker: 3, mist: 4, sign: 5, always: 10, badge: 11 }[bucket.material] || 0;
    mesh.count = 0;
    if (previous) {
      mesh.instanceMatrix.array.set(previous.instanceMatrix.array);
      mesh.instanceColor.array.set(previous.instanceColor.array);
      scene.remove(previous);
      previous.dispose();
    }
    scene.add(mesh);
    bucket.mesh = mesh;
    bucket.capacity = capacity;
  }
  #write(shape, material, tint) {
    const key = shape + ':' + material;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { shape, material, used: 0, capacity: 0, mesh: null };
      this.buckets.set(key, bucket);
      this.#expand(bucket, ['box', 'ball', 'cyl'].includes(shape) ? 96 : 16);
    } else if (bucket.used >= bucket.capacity) {
      this.#expand(bucket, bucket.capacity * 2);
    }
    if (this.hasBase) this.matrix.premultiply(this.base);
    bucket.mesh.setMatrixAt(bucket.used, this.matrix);
    bucket.mesh.setColorAt(bucket.used, this.library.color(tint));
    bucket.used++;
  }
  put(shape, mat, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    this.matrix.compose(this.v.set(x, y, z), this.q.setFromEuler(this.euler.set(rx, ry, rz, 'YXZ')), this.scale.set(w, h, d));
    this.#write(shape, mat, color);
  }
  box(mat, color, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0) {
    this.put('box', mat, color, x, y, z, w, h, d, rx, ry, rz);
  }
  rod(mat, color, ax, ay, az, bx, by, bz, width, height = width) {
    const dir = this.direction.set(bx - ax, by - ay, bz - az);
    const length = dir.length();
    if (length < .001) return;
    this.matrix.compose(this.v.set((ax + bx) * .5, (ay + by) * .5, (az + bz) * .5), this.q.setFromUnitVectors(this.up, dir.multiplyScalar(1 / length)), this.scale.set(width, length, height));
    this.#write(mat === 'uniform' || mat === 'actor' ? 'limb' : 'cyl', mat, color);
  }
  sign(key, x, y, z, w, h, yaw = 0, pitch = 0) {
    this.put('sign/' + key, 'sign', 0xffffff, x, y, z, w, h, 1, pitch, yaw);
  }
  begin() {
    this.root(null);
    for (const b of this.buckets.values()) b.used = 0;
  }
  finish() {
    for (const b of this.buckets.values()) {
      b.mesh.count = b.used;
      b.mesh.visible = b.used > 0;
      if (!b.used) continue;
      b.mesh.instanceMatrix.needsUpdate = true;
      b.mesh.instanceColor.needsUpdate = true;
      if (!this.dynamic) {
        b.mesh.computeBoundingSphere();
        b.mesh.frustumCulled = true;
      }
    }
  }
  dispose() {
    for (const { mesh } of this.buckets.values()) {
      this.scene.remove(mesh);
      mesh.dispose();
    }
    this.buckets.clear();
  }
}
