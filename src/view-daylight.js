import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import daySky from '../assets/sky/day.webp';
import dayLight from '../assets/sky/day.hdr';
import greySky from '../assets/sky/overcast.webp';
import greyLight from '../assets/sky/overcast.hdr';
import eveningSky from '../assets/sky/dusk.webp';
import eveningLight from '../assets/sky/dusk.hdr';

// The directional source uses the photographed bright spot in the same panorama as the reflections.
const skies = {
  day: { image:daySky, light:dayLight, u:.595, v:.234, color:0xffe7c4, power:2.24, ambient:.48, fog:0xb9c7cc },
  grey: { image:greySky, light:greyLight, u:.582, v:.372, color:0xd9e5ee, power:.84, ambient:1.05, fog:0xaab8bd },
  dusk: { image:eveningSky, light:eveningLight, u:.608, v:.448, color:0xffcd9a, power:1.68, ambient:.93, fog:0xc2ad9a }
};
function radiance(bytes) {
  const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  const {data,width,height,type}=new HDRLoader().parse(buffer);
  const tex=new THREE.DataTexture(data,width,height,THREE.RGBAFormat,type);
  tex.colorSpace=THREE.LinearSRGBColorSpace;
  tex.mapping=THREE.EquirectangularReflectionMapping;
  tex.minFilter=tex.magFilter=THREE.LinearFilter;
  tex.flipY=true;tex.needsUpdate=true;
  return tex;
}
export function createDaylight(scene, renderer) {
  const sun=new THREE.DirectionalLight();
  const hemisphere=new THREE.HemisphereLight(0xc5dbef,0xb09c84,.46);
  sun.castShadow=true;
  sun.shadow.normalBias=.018;
  sun.shadow.bias=-.00018;
  sun.shadow.camera.near=.5;
  sun.shadow.camera.far=175;
  scene.add(sun,sun.target,hemisphere);
  let background=null, environment=null, current='', disposed=false;
  function apply(chapter,weather,worldSize,quality,software){
    const storm=weather==='rain'||weather==='tornado';
    const key=storm||chapter===4?'grey':chapter===5?'dusk':'day';
    const sky=skies[key];
    if(current!==key){
      current=key;
      background?.dispose();environment?.dispose();
      environment=radiance(sky.light);scene.environment=environment;
      scene.background=new THREE.Color(sky.fog);
      background=new THREE.TextureLoader().load(sky.image,tex=>{
        if(!disposed&&tex===background)scene.background=tex;
      });
      background.colorSpace=THREE.SRGBColorSpace;background.mapping=THREE.EquirectangularReflectionMapping;
      scene.environmentIntensity=sky.ambient;scene.backgroundIntensity=1;
    }else if(background?.image){scene.background=background;}
    const phi=sky.v*Math.PI,theta=(sky.u-.5)*2*Math.PI;
    sun.position.set(Math.cos(theta)*Math.sin(phi),Math.cos(phi),Math.sin(theta)*Math.sin(phi)).multiplyScalar(85);
    sun.color.setHex(sky.color);sun.intensity=sky.power;
    hemisphere.intensity=storm?.53:chapter===4?.65:.42;
    hemisphere.groundColor.setHex(chapter===4?0xc9dfeb:chapter===2?0xc0a173:0x9b9982);
    scene.fog=new THREE.FogExp2(sky.fog,storm?.021:chapter===4?.013:chapter===5?.015:.010);
    renderer.shadowMap.enabled=quality!=='low'&&!software;
    const extent=worldSize+6,shadowCamera=sun.shadow.camera;
    shadowCamera.left=shadowCamera.bottom=-extent;shadowCamera.right=shadowCamera.top=extent;shadowCamera.updateProjectionMatrix();
    const pixels=quality==='high'?3072:2048;
    if(sun.shadow.mapSize.x!==pixels){
      sun.shadow.mapSize.set(pixels,pixels);
      sun.shadow.map?.dispose();sun.shadow.map=null;
    }
    sun.shadow.needsUpdate=true;
  }
  function dispose(){
    disposed=true;scene.environment=null;scene.background=null;
    background?.dispose();environment?.dispose();sun.shadow.dispose();scene.remove(sun,sun.target,hemisphere);
  }
  return {apply,dispose};
}
