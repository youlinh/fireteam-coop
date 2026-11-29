import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import operative from '../assets/humans/operative.glb';
import quartermaster from '../assets/humans/quartermaster.glb';
import citizen from '../assets/humans/citizen.glb';
import worker from '../assets/humans/worker.glb';

const bytes={operative,quartermaster,citizen,worker};
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
// Keep one decoded template per person across missions. Actors own their pose and skeleton.
const templates=new Map();
function preload(name){
  if(templates.has(name))return templates.get(name);
  const asset={gltf:null,failed:false};
  templates.set(name,asset);
  const b=bytes[name];
  loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'').then(gltf=>{
    asset.gltf=gltf;
    gltf.scene.traverse(part=>{
      if(!part.isMesh)return;
      const m=part.material;
      if(m.map)m.map.anisotropy=4;
      if(m.normalMap)m.normalMap.anisotropy=4;
    });
  }).catch(err=>{asset.failed=true;console.error('人物资源载入失败',name,err);});
  return asset;
}
const visSphere=new THREE.Sphere(new THREE.Vector3(),1.25);
const clipMatrix=new THREE.Matrix4(),frustum=new THREE.Frustum();
const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),goal=new THREE.Vector3(),bend=new THREE.Vector3(),along=new THREE.Vector3(),elbow=new THREE.Vector3();
const startPoint=new THREE.Vector3(),startDir=new THREE.Vector3(),desiredDir=new THREE.Vector3();
const dq=new THREE.Quaternion(),boneQ=new THREE.Quaternion(),parentQ=new THREE.Quaternion();
function rotateToward(bone,child,end){
  bone.getWorldPosition(startPoint);
  startDir.subVectors(child.getWorldPosition(startDir),startPoint).normalize();
  desiredDir.subVectors(end,startPoint).normalize();
  dq.setFromUnitVectors(startDir,desiredDir);
  bone.getWorldQuaternion(boneQ).premultiply(dq);
  bone.parent.getWorldQuaternion(parentQ).invert();
  bone.quaternion.copy(parentQ.multiply(boneQ));
  bone.updateWorldMatrix(false,true);
}
function salute(actor,intensity) {
  const {RightArm:arm,RightForeArm:fore,RightHand:hand,Head:head}=actor.bones;
  if(!arm||!fore||!hand||!head||intensity<.01)return;
  arm.getWorldPosition(a);fore.getWorldPosition(b);hand.getWorldPosition(c);
  goal.set(-.12,.075,.095);head.localToWorld(goal);
  goal.lerp(c,1-intensity);
  const upper=a.distanceTo(b),lower=b.distanceTo(c);
  const dist=THREE.MathUtils.clamp(a.distanceTo(goal),.03,upper+lower-.001);
  along.subVectors(goal,a).normalize();
  bend.set(-1,-.10,.06).applyQuaternion(actor.root.quaternion);
  bend.addScaledVector(along,-bend.dot(along)).normalize();
  const projection=THREE.MathUtils.clamp((upper*upper+dist*dist-lower*lower)/(2*dist),-upper,upper);
  elbow.copy(a).addScaledVector(along,projection).addScaledVector(bend,Math.sqrt(Math.max(0,upper*upper-projection*projection)));
  rotateToward(arm,fore,elbow);rotateToward(fore,hand,goal);
}
function typeFor(u,side){
  if(side==='merchant')return 'quartermaster';
  if(side==='civil'||u.kind==='shambler')return (u.slot||0)%2?'worker':'citizen';
  return 'operative';
}
function animationFor(u,side,pose,actor,now){
  const armed=u.weapon!=='none'&&(side==='team'||side==='enemy')&&actor.type==='operative';
  if(u.hp<=0)return 'Sleep';
  if(pose==='seated')return 'Sit idle (chair)';
  if(pose==='chute')return 'Use parachute (glide)';
  if(pose==='fall')return 'Skydive (free fall)';
  if(u.reloading>.01&&armed)return 'Rifle reload';
  if(u.moving){
    if(u.kind==='shambler')return 'Slouch walk';
    if(armed&&u.aiming){
      const forward=actor.dx*Math.sin(u.angle)+actor.dz*Math.cos(u.angle);
      const right=actor.dx*Math.cos(u.angle)-actor.dz*Math.sin(u.angle);
      if(Math.abs(right)>Math.abs(forward)*1.3)return right<0?'Rifle strafe left (aiming)':'Rifle strafe right (aiming)';
      if(forward<-.002)return 'Rifle walk back (aiming)';
      return 'Rifle walk (aiming)';
    }
    return armed?(u.sprinting?'Rifle sprint':'Rifle run'):side==='civil'?'Walk':'Run';
  }
  if(armed&&actor.fireUntil>now)return 'Rifle fire (full auto)';
  if(armed&&!(u.salute>0))return u.aiming?'Rifle aim idle':'Rifle idle (low ready)';
  return 'Idle';
}
const uniforms={
  camo:[0xd9ddcc,.95],shadow:[0xb2c0b9,.40],black:[0x859096,.07],visor:[0xabb8bd,.17],
  rescue:[0x75b3dd,.09],enemy:[0xd8bb94,.34],infected:[0xaebba2,.33]
};
const civilianColors=[0xf1e8d9,0xd0e1ea,0xe0c4ad,0xb1c0a5,0xa7bfc9];
export function createHumanRenderer(scene){
  const entries=new Map(),materials=new Map();
  let sequence=0,now=0,frame=null;
  preload('operative');preload('citizen');preload('quartermaster');preload('worker');
  function material(original,type,style){
    const key=original.uuid+'|'+style;
    if(materials.has(key))return materials.get(key);
    const m=original.clone();
    if(m.name==='fabric'||m.name==='equipment'){
      const [tint,saturation]=uniforms[style]||[civilianColors[Number(style)%civilianColors.length]||0xffffff,.85];
      const tintColor=new THREE.Color(tint);
      m.onBeforeCompile=shader=>{
        shader.uniforms.fabricTint={value:tintColor};
        shader.fragmentShader='uniform vec3 fabricTint;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
          float fabricLight=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
          diffuseColor.rgb=mix(vec3(fabricLight),diffuseColor.rgb,${saturation.toFixed(2)})*fabricTint;`);
      };
      m.customProgramCacheKey=()=>type+'-'+style;
    }
    materials.set(key,m);return m;
  }
  function spawn(u,type,side,style,gltf){
    const root=clone(gltf.scene),bones={},weaponParts=[],skeletons=new Set(),meshParts=[];
    root.traverse(o=>{
      if(o.isBone)bones[o.name]=o;
      if(!o.isMesh)return;
      o.frustumCulled=false;o.receiveShadow=true;o.castShadow=true;
      o.material=material(o.material,type,style);
      if(o.material.name==='weapon')weaponParts.push(o);
      if(o.skeleton)skeletons.add(o.skeleton);
      meshParts.push(o);
    });
    const near=root.getObjectByName('nearBody'),far=root.getObjectByName('farBody');
    if(far)far.visible=false;
    const mixer=new THREE.AnimationMixer(root);
    const clips=new Map(gltf.animations.map(c=>[c.name,c]));
    const actor={root,near,far,mixer,clips,bones,skeletons,meshParts,weaponParts,style,type,side,active:null,seen:sequence,lastTime:now,lastPose:now,
      lastX:NaN,lastZ:NaN,dx:0,dz:0,fireUntil:0};
    // Optional flip-down shield is mounted on the character's head bone.
    if(type==='operative'&&u.skin==='visor'&&bones.Head){
      const lens=new THREE.Mesh(new THREE.SphereGeometry(.126,16,8,-.62,1.24,1.11,.94),
        new THREE.MeshPhysicalMaterial({color:0xa5cbd3,roughness:.14,metalness:.10,transparent:true,opacity:.48,side:THREE.DoubleSide,depthWrite:false}));
      lens.rotation.y=-Math.PI/2;lens.position.set(0,.075,.022);bones.Head.add(lens);actor.visor=lens;
    }
    scene.add(root);return actor;
  }
  function retire(key,actor){
    actor.mixer.stopAllAction();actor.mixer.uncacheRoot(actor.root);
    for(const skeleton of actor.skeletons)skeleton.dispose();
    if(actor.visor){actor.visor.material.dispose();actor.visor.geometry.dispose();}
    scene.remove(actor.root);entries.delete(key);
  }
  function begin(state,viewFrame){
    now=state.time;sequence++;frame=viewFrame;
    clipMatrix.multiplyMatrices(frame.camera.projectionMatrix,frame.camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(clipMatrix);
  }
  function draw(u,side,pos,rotation,pose='ground'){
    const type=typeFor(u,side),template=preload(type);
    if(template.failed)return false;
    if(!template.gltf)return true;
    visSphere.center.set(pos.x,pos.y+.93,pos.z);
    if(!frustum.intersectsSphere(visSphere))return true;
    const dist=visSphere.center.distanceTo(frame.camera.position);
    if(!frame.tactical && (dist<1.2 || (u.id===frame.localId && frame.clearance<.17)))return true;
    const style=side==='team'?(frame.chapter===5?'rescue':u.skin||'camo'):side==='enemy'?(type==='operative'?'enemy':'infected'):side==='merchant'?'camo':String((u.slot||0)%5);
    const key=side+':'+u.id;
    let actor=entries.get(key);
    if(!actor||actor.type!==type||actor.style!==style){
      if(actor)retire(key,actor);
      actor=spawn(u,type,side,style,template.gltf);entries.set(key,actor);
    }
    const far=!!actor.far&&dist>(frame.low?10.5:16);
    actor.root.visible=true;actor.seen=sequence;
    if(actor.near)actor.near.visible=!far;
    if(actor.far)actor.far.visible=far;
    const delta=now-actor.lastTime;
    if(!Number.isFinite(actor.lastX)||delta>.35||Math.hypot(pos.x-actor.lastX,pos.z-actor.lastZ)>3||pose!=='ground'){
      actor.root.rotation.y=rotation||0;
    }else if(delta>0){
      const diff=(rotation||0)-actor.root.rotation.y,limit=delta*(u.firing?23:12);
      actor.root.rotation.y+=THREE.MathUtils.clamp(Math.atan2(Math.sin(diff),Math.cos(diff)),-limit,limit);
    }
    actor.root.position.set(pos.x,pos.y,pos.z);
    actor.root.scale.setScalar(u.kind==='brute'?1.18:1+((u.slot||0)%5-2)*.008);
    for(const part of actor.weaponParts)part.visible=u.weapon!=='none'&&pose==='ground'&&u.hp>0;
    if(actor.visor){actor.visor.position.y=u.aiming?.06:.13;actor.visor.rotation.z=u.aiming?0:-.43;}
    if(u.firing)actor.fireUntil=now+.16;
    if(Number.isFinite(actor.lastX)&&actor.lastTime!==now){
      actor.dx=pos.x-actor.lastX;actor.dz=pos.z-actor.lastZ;
    }
    actor.lastX=pos.x;actor.lastZ=pos.z;actor.lastTime=now;
    const name=animationFor(u,side,pose,actor,now);
    if(actor.active?.getClip().name!==name){
      const clip=actor.clips.get(name)||actor.clips.get('Idle');
      if(clip&&actor.active?.getClip()!==clip){
        const next=actor.mixer.clipAction(clip);
        next.reset();next.time=['Walk','Run','Idle','Rifle run','Slouch walk'].includes(name)?((u.slot||0)*.317)%clip.duration:0;
        if(actor.active){actor.active.fadeOut(.12);next.fadeIn(.12);}
        next.play();actor.active=next;
      }
    }
    const dt=Math.max(0,Math.min(.20,now-actor.lastPose));
    if(!far||dt>1/24||actor.lastPose===now){
      actor.mixer.update(dt);actor.lastPose=now;
      if(side==='merchant'||u.salute>0){
        const weight=side==='merchant'?THREE.MathUtils.smoothstep(Math.sin(now*1.16),-.4,.55):Math.min(1,u.salute*3);
        salute(actor,weight);
      }
    }
    return true;
  }
  function finish(){
    for(const [key,actor] of entries)if(actor.seen!==sequence){
      actor.root.visible=false;
      if(sequence-actor.seen>150)retire(key,actor);
    }
  }
  function dispose(){for(const [key,actor] of entries)retire(key,actor);for(const m of materials.values())m.dispose();}
  return {begin,draw,finish,dispose};
}
