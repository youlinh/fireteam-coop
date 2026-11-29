import * as THREE from 'three';

const clamp = THREE.MathUtils.clamp;
const tacticalPitch = .84;
const initialYaw = .19;
const vegetation = new Set(['tree','conifer','palm','cactus']);

// Keep the framebuffer at a stable resolution while objects move. Extra samples
// on HiDPI displays vary with the selected setting, within the device limit.
export function renderScale(width, height, deviceRatio, quality, bufferLimit=16384) {
  const density = quality === 'high' ? 3 : quality === 'low' ? 1 : 2;
  const budget = quality === 'high' ? 7600000 : 4200000;
  const sampling = Math.max(1, Math.min(deviceRatio || 1, density, Math.sqrt(budget / (width * height))));
  return Math.min(sampling,bufferLimit/Math.max(width,height));
}

function collisionBounds(props) {
  return props.filter(p=>p.solid || p.kind==='platform').map(p=>{
    const trunk = vegetation.has(p.kind);
    const hw=(trunk ? (p.hitW??p.w) : p.w)*.5 + .21;
    const hd=(trunk ? (p.hitD??p.d) : p.d)*.5 + .21;
    return {left:p.x-hw,right:p.x+hw,near:p.z-hd,far:p.z+hd,bottom:(p.base||0)-.13,top:(p.base||0)+p.h+.20};
  });
}

export function cameraClearance(bounds, from, to) {
  const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z;
  let fraction=1;
  for(const b of bounds) {
    if((from.x<b.left&&to.x<b.left)||(from.x>b.right&&to.x>b.right)||
       (from.z<b.near&&to.z<b.near)||(from.z>b.far&&to.z>b.far)||
       (from.y>b.top&&to.y>b.top)||(from.y<b.bottom&&to.y<b.bottom))continue;
    let enter=0,leave=1;
    if(Math.abs(dx)>.00001){const a=(b.left-from.x)/dx,c=(b.right-from.x)/dx;enter=Math.max(enter,Math.min(a,c));leave=Math.min(leave,Math.max(a,c));}
    if(Math.abs(dy)>.00001){const a=(b.bottom-from.y)/dy,c=(b.top-from.y)/dy;enter=Math.max(enter,Math.min(a,c));leave=Math.min(leave,Math.max(a,c));}
    if(Math.abs(dz)>.00001){const a=(b.near-from.z)/dz,c=(b.far-from.z)/dz;enter=Math.max(enter,Math.min(a,c));leave=Math.min(leave,Math.max(a,c));}
    if(leave>=enter && leave>0 && enter<fraction)fraction=Math.max(.025,enter-.012);
  }
  return fraction;
}

export function createBattleCamera(camera, initialMode) {
  let yaw=initialYaw,followPitch=.18,mode=initialMode==='tactical'?'tactical':'follow';
  let distance=0,pitch=tacticalPitch,fov=37,lead=0,shoulder=0,lift=0,initialized=false,clearance=1;
  let oldX=NaN,oldZ=NaN,oldMode='',wasAlive=true,bounds=[];
  const target=new THREE.Vector3(),wanted=new THREE.Vector3(),anchor=new THREE.Vector3();
  const ray=new THREE.Raycaster(),ndc=new THREE.Vector2(),plane=new THREE.Plane(new THREE.Vector3(0,1,0),0),hit=new THREE.Vector3();
  function setWorld(world){bounds=collisionBounds(world.props);initialized=false;}
  function orbit(dx,dy){yaw=THREE.MathUtils.euclideanModulo(yaw-dx,Math.PI*2);if(mode==='follow')followPitch=clamp(followPitch+dy,-.07,.66);}
  function setMode(value){mode=value==='tactical'?'tactical':'follow';}
  function screenVector(x,z){const s=Math.sin(yaw),c=Math.cos(yaw);return {x:x*c+z*s,z:z*c-x*s};}
  function worldVector(x,z){const s=Math.sin(yaw),c=Math.cos(yaw);return {x:x*c-z*s,z:z*c+x*s};}
  function update(state,player,focus,aspect,dt) {
    const fly=state.phase==='plane'||state.phase==='drop';
    const tactical=mode==='tactical'||fly;
    const cabin=state.config.chapter===3&&state.phase==='plane'&&state.phaseTime>.75;
    const aimed=!!player.aiming&&!fly;
    const targetFov=tactical?37:aimed?44:54;
    const span=Math.max(cabin?7.6:fly?16:aimed?14.2:18.2,(cabin?6.8:fly?14.4:aimed?11.6:13.8)/aspect);
    const targetDist=tactical?span/(2*Math.tan(THREE.MathUtils.degToRad(targetFov/2))):(aimed?5.5:6.9)+Math.max(0,1-aspect)*2.1;
    const targetPitch=tactical?tacticalPitch:followPitch;
    const targetLead=tactical?(fly?.65:1.05):(aimed?1.8:1.45);
    const targetSide=tactical?0:(aimed?.56:.67)*Math.min(1,.7+aspect*.3);
    const targetLift=tactical?(state.phase==='plane'?-.12:fly?.82:.55):(aimed?1.53:1.31);
    const cut=!initialized||Math.hypot(focus.x-oldX,focus.z-oldZ)>7||(!wasAlive&&player.hp>0)||oldMode!==mode;
    const mix=cut?1:1-Math.exp(-Math.min(dt,.16)*9);
    distance+= (targetDist-distance)*mix;pitch+=(targetPitch-pitch)*mix;
    lead+=(targetLead-lead)*mix;shoulder+=(targetSide-shoulder)*mix;lift+=(targetLift-lift)*mix;fov+=(targetFov-fov)*mix;
    initialized=true;oldX=focus.x;oldZ=focus.z;wasAlive=player.hp>0;oldMode=mode;
    const s=Math.sin(yaw),c=Math.cos(yaw),horizontal=Math.cos(pitch)*distance;
    target.set(focus.x-s*lead+c*shoulder,focus.y+lift,focus.z-c*lead-s*shoulder);
    wanted.set(target.x+s*horizontal,target.y+Math.sin(pitch)*distance,target.z+c*horizontal);
    if(!tactical) {
      anchor.set(focus.x,focus.y+1.58,focus.z);
      const allowed=cameraClearance(bounds,anchor,wanted);
      clearance=(cut||allowed<clearance)?allowed:THREE.MathUtils.lerp(clearance,allowed,1-Math.exp(-Math.min(dt,.16)*9));
      wanted.lerpVectors(anchor,wanted,clearance);
      // Keep looking forward against a wall, even when the camera must move to the shoulder.
      if(clearance<.70)target.addScaledVector(cameraForward(s,c),(.7-clearance)*4.6);
    } else clearance=1;
    camera.position.copy(wanted);
    camera.lookAt(target);
    if(Math.abs(camera.fov-fov)>.001 || camera.aspect!==aspect){camera.fov=fov;camera.aspect=aspect;camera.updateProjectionMatrix();}
    camera.updateMatrixWorld();
    return {yaw,pitch,tactical,fly,span,clearance};
  }
  const forward=new THREE.Vector3();
  function cameraForward(s,c){return forward.set(-s,0,-c);}
  function aimAt(canvas,x,y,player,floor) {
    const rect=canvas.getBoundingClientRect();
    ndc.set((x-rect.left)/rect.width*2-1,1-(y-rect.top)/rect.height*2);
    ray.setFromCamera(ndc,camera);
    const handHeight=mode==='follow'?1.0:0;
    plane.constant=-(player.y+handHeight);
    const meets=ray.ray.intersectPlane(plane,hit);
    if(!meets||hit.distanceToSquared(camera.position)>90*90) ray.ray.at(70,hit);
    else {
      plane.constant=-(floor(hit.x,hit.z)+handHeight);
      const onFloor=ray.ray.intersectPlane(plane,hit);
      if(!onFloor)ray.ray.at(70,hit);
    }
    return {x:hit.x,z:hit.z};
  }
  return {update,setWorld,screenVector,worldVector,aimAt,orbit,setMode,get mode(){return mode;},get yaw(){return yaw;}};
}
