import * as THREE from 'three';

// Atlas cells are inset to keep adjacent photographs out of mipmapped edges.
function atlasUv(geometry, cell, margin = .012) {
  const u = (cell % 2) * .5 + margin, v = (1 - Math.floor(cell / 2)) * .5 + margin;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u + uv.getX(i) * (.5 - 2 * margin), v + uv.getY(i) * (.5 - 2 * margin));
  return geometry;
}

function leafCard(cell, specimen) {
  const geo = new THREE.PlaneGeometry(1, 1, specimen ? 1 : 3, specimen ? 1 : 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), t = pos.getY(i) + .5;
    pos.setXYZ(i, x, t - (specimen ? .035 : 0), specimen ? 0 : t * t * .28 - x * x * .3);
  }
  geo.computeVertexNormals();
  return atlasUv(geo, cell, .002);
}

// Cross sections run from back to front; tapering actual surfaces gives the
// bonnet, fenders and windscreen distinct highlights even at a grazing angle.
function carShell(cabin) {
  const sections = cabin
    ? [[-.31,.26,.53,.59],[-.21,.39,.53,.85],[-.11,.425,.53,.975],[.12,.417,.53,.96],[.27,.40,.53,.68],[.30,.36,.54,.60]]
    : [[-.5,.31,.28,.45],[-.472,.441,.25,.52],[-.38,.48,.25,.55],[-.22,.50,.23,.61],[.14,.50,.24,.62],[.36,.48,.24,.55],[.46,.45,.26,.51],[.498,.34,.28,.43]];
  const pos = [], idx = [];
  for (const [z,w,base,top] of sections) {
    const crown = cabin ? .045 : .017;
    for (const [x,y] of [[-w*.85,base],[-w,base+.04],[-w*.99,top-.065],[-w*.78,top],[0,top+crown],[w*.78,top],[w*.99,top-.065],[w,base+.04],[w*.85,base],[0,base]]) pos.push(x,y,z);
  }
  const ring = 10;
  for (let k = 0; k < sections.length-1; k++) for (let i=0; i<ring;i++) {
    const a=k*ring+i,b=k*ring+(i+1)%ring;
    idx.push(a,a+ring,b, b,a+ring,b+ring);
  }
  for(let i=1;i<ring-1;i++) { idx.push(0,i,i+1); const j=(sections.length-1)*ring; idx.push(j,j+i+1,j+i); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); geo.setIndex(idx); geo.computeVertexNormals();
  return geo;
}

function naturalRock(variant) {
  // Start with continuous vertices then perturb each shared position equally.
  const geo = new THREE.IcosahedronGeometry(.56,2), p = geo.attributes.position;
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const joint=Math.sin(6.2*x+2*y+variant)*Math.cos(5.7*z-1.3*y+variant*2);
    const fracture=Math.sin(11*z+8*y-2*x+variant)*.035;
    const scale=.95+.19*joint+fracture;
    p.setXYZ(i,(x*scale+z*.09)*1.06, (y*scale + .07*Math.sin(7*x+variant))* (y>0?.85:1), z*scale);
  }
  geo.computeVertexNormals();
  return geo;
}

export function environmentShape(name) {
  if(name.startsWith('front/')){
    const tile=Number(name.slice(6)),col=tile%2,row=Math.floor(tile/2),geo=new THREE.PlaneGeometry(1,1);
    const uv=geo.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,(col+.006+uv.getX(i)*.988)/2,(2-row+.009+uv.getY(i)*.982)/3);
    return geo;
  }
  if (name.startsWith('pane/')) return atlasUv(new THREE.PlaneGeometry(1,1),Number(name.slice(5)));
  if (name.startsWith('sprig/')) return leafCard(Number(name.slice(6)),false);
  if (name.startsWith('treecard/')) return leafCard(Number(name.slice(9)),true);
  if (name.startsWith('outcrop/')) return naturalRock(Number(name.slice(8)));
  if (name === 'carHull' || name === 'carCabin') return carShell(name==='carCabin');
  if (name === 'groundCard') return new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  return null;
}

function distantFacade() {
  const c=document.createElement('canvas'); c.width=256; c.height=256;
  const g=c.getContext('2d'); g.fillStyle='#a7a2a0'; g.fillRect(0,0,256,256);
  for(let row=0;row<4;row++) {
    g.fillStyle='#bebbb4'; g.fillRect(0,row*64+59,256,4);
    for(let col=0;col<4;col++) {
      const x=col*64+9,y=row*64+10;
      const shade=g.createLinearGradient(0,y,0,y+40);
      const k=(row*5+col*7)%4;
      shade.addColorStop(0,['#87949a','#697a82','#879498','#a2a6a1'][k]);
      shade.addColorStop(1,['#515f66','#525e62','#6a726f','#78868a'][k]);
      g.fillStyle='#777975';g.fillRect(x-2,y-2,48,43);g.fillStyle=shade;g.fillRect(x,y,44,39);
      g.fillStyle='#a1a29b';g.fillRect(x+21,y,2,40);g.fillRect(x-2,y+40,48,2);
    }
  }
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;return t;
}

function featheredContact() {
  const c=document.createElement('canvas'); c.width=c.height=64;
  const g=c.getContext('2d'), grad=g.createRadialGradient(32,32,2,32,32,32);
  grad.addColorStop(0,'rgba(255,255,255,.8)');grad.addColorStop(.46,'rgba(255,255,255,.66)');
  grad.addColorStop(.75,'rgba(255,255,255,.32)');grad.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=grad;g.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);
}

export const projectedEnvironment = {brick:1.68, plaster:2.7, granite:2.3, snowRock:2.3, corrugation:1.65, skyline:10.9, marking:2.5, pavers:2.55, membrane:3.8};
export const environmentCut = ['frontage','fenestration','foliage','treeLine','automotive','carGlass', ...Object.keys(projectedEnvironment)];
export function installEnvironmentMaterials(materials, surfaces, cleanup) {
  const std=(params)=>new THREE.MeshStandardMaterial({roughness:.9,metalness:0,...params});
  for(const [key,source] of Object.entries({brick:'brick',plaster:'plaster',granite:'rock',snowRock:'rock',corrugation:'metalSheet',marking:'plaster',pavers:'concrete',membrane:'asphalt'}))
    materials.set(key,std({map:surfaces.get(source),roughness:key==='corrugation'?.65:.92,metalness:key==='corrugation'?.16:0}));
  const skyline=distantFacade(),contact=featheredContact();cleanup.push(skyline,contact);
  materials.set('skyline',std({map:skyline}));
  materials.set('fenestration',std({map:surfaces.get('windows'),roughness:.47,metalness:.08}));
  materials.set('frontage',std({map:surfaces.get('frontage'),roughness:.76,metalness:.025}));
  for(const [key,map] of [['foliage','leaves'],['treeLine','trees']]) materials.set(key,std({map:surfaces.get(map),alphaTest:.37,side:THREE.DoubleSide,forceSinglePass:true}));
  materials.set('automotive',std({roughness:.32,metalness:.28}));
  materials.set('carGlass',std({roughness:.17,metalness:.42}));
  materials.set('contact',new THREE.MeshBasicMaterial({map:contact,transparent:true,opacity:.53,depthWrite:false}));
}
