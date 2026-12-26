import type {PerspectiveCamera,Vector3} from 'three';
import type {NavigationMode,View} from './anatomy';

export type {NavigationMode};

export interface FullBodyCameraState {
 position:Vector3;
 target:Vector3;
 up:Vector3;
 maxDistance:number;
 zoom:number;
 view:View|null;
}

export interface PanTargetBounds {
 min:Vector3;
 max:Vector3;
}

export interface EffectiveControlsMode {
 effectiveMode:NavigationMode;
 forcedByExplode:boolean;
 enableRotate:boolean;
 enablePan:boolean;
 leftAction:'rotate'|'pan';
 middleAction:'pan';
 rightAction:'pan';
 oneFingerTouch:'rotate'|'pan';
 twoFingerTouch:'dolly-pan';
}

interface CameraControlsState {target:Vector3;maxDistance:number;enableDamping:boolean;autoRotate:boolean;update:()=>void}
interface ZoomCameraControlsState extends CameraControlsState {minDistance:number}

export interface CameraOrientation {leftOnScreenRight:boolean;viewingFromLeft:boolean;viewingFromRight:boolean}

const presetDirections:Record<View,readonly [number,number,number]>={
 'three-quarter':[.35,.06,1],
 anterior:[0,.02,1],
 posterior:[0,.02,-1],
 'left-lateral':[1,.02,0],
 'right-lateral':[-1,.02,0],
 front:[0,.02,1],
 side:[1,.02,0],
 back:[0,.02,-1],
};

export function setPresetCameraDirection(direction:Vector3,view:View){
 direction.set(...presetDirections[view]).normalize();
}

export function presetViewForDirection(direction:Vector3):View|null{
 const normalized=direction.clone().normalize();let match:View|null=null,best=Math.cos(5*Math.PI/180);
 for(const [view,vector] of Object.entries(presetDirections) as [View,readonly [number,number,number]][]){
  const candidate=direction.clone().set(...vector).normalize(),score=normalized.dot(candidate);
  if(score>best){best=score;match=view;}
 }
 return match;
}

export function cameraOrientationForDirection(direction:Vector3,cameraRightX:number,previousLeftOnScreenRight=true):CameraOrientation{
 const leftOnScreenRight=Math.abs(cameraRightX)<.08?previousLeftOnScreenRight:cameraRightX>0;
 return {leftOnScreenRight,viewingFromLeft:direction.x>.7,viewingFromRight:direction.x<-.7};
}

function withStableOrbitControls(controls:CameraControlsState,updateCamera:()=>void){
 const enableDamping=controls.enableDamping,autoRotate=controls.autoRotate;
 controls.enableDamping=false;controls.autoRotate=false;controls.update();
 updateCamera();controls.update();
 controls.enableDamping=enableDamping;controls.autoRotate=autoRotate;
}

export function focusCameraOn(camera:PerspectiveCamera,controls:CameraControlsState,target:Vector3){
 withStableOrbitControls(controls,()=>{
  const offset=camera.position.clone().sub(controls.target);
  if(offset.lengthSq()===0)return;
  controls.target.copy(target);camera.position.copy(target).add(offset);
 });
}

export function zoomCamera(camera:PerspectiveCamera,controls:ZoomCameraControlsState,scale:number){
 withStableOrbitControls(controls,()=>{
  const offset=camera.position.clone().sub(controls.target),distance=offset.length();
  if(distance===0)return;
  const nextDistance=Math.max(controls.minDistance,Math.min(controls.maxDistance,distance*scale));
  camera.position.copy(controls.target).addScaledVector(offset,nextDistance/distance);
 });
}

export function captureFullBodyCameraState(camera:PerspectiveCamera,controls:CameraControlsState,view:View|null):FullBodyCameraState{
 return {position:camera.position.clone(),target:controls.target.clone(),up:camera.up.clone(),maxDistance:controls.maxDistance,zoom:camera.zoom,view};
}

export function restoreFullBodyCameraState(camera:PerspectiveCamera,controls:CameraControlsState,cameraDirection:Vector3,saved:FullBodyCameraState):View|null{
 const enableDamping=controls.enableDamping,autoRotate=controls.autoRotate;
 controls.enableDamping=false;controls.autoRotate=false;controls.update();
 camera.position.copy(saved.position);camera.up.copy(saved.up);camera.zoom=saved.zoom;camera.updateProjectionMatrix();
 controls.target.copy(saved.target);controls.maxDistance=saved.maxDistance;
 cameraDirection.copy(saved.position).sub(saved.target).normalize();controls.update();
 controls.enableDamping=enableDamping;controls.autoRotate=autoRotate;
 return saved.view;
}

export function setCameraPose(camera:PerspectiveCamera,controls:CameraControlsState,target:Vector3,position:Vector3){
 withStableOrbitControls(controls,()=>{
  controls.target.copy(target);
  camera.position.copy(position);
 });
}

export function flipCamera180(camera:PerspectiveCamera,controls:CameraControlsState,cameraDirection:Vector3):View|null{
 withStableOrbitControls(controls,()=>{
  const offset=camera.position.clone().sub(controls.target);
  if(offset.lengthSq()===0)return;
  offset.x=-offset.x;
  offset.z=-offset.z;
  camera.position.copy(controls.target).add(offset);
  cameraDirection.copy(offset).normalize();
 });
 return presetViewForDirection(cameraDirection);
}

export function resolveControlsMode(userMode:NavigationMode,explodeAmount:number,temporaryPan=false):EffectiveControlsMode{
 const forcedByExplode=explodeAmount>0.8;
 const effectiveMode:NavigationMode=forcedByExplode||temporaryPan||userMode==='pan'?'pan':'orbit';
 return {
  effectiveMode,
  forcedByExplode,
  enableRotate:!forcedByExplode,
  enablePan:true,
  leftAction:effectiveMode==='pan'?'pan':'rotate',
  middleAction:'pan',
  rightAction:'pan',
  oneFingerTouch:effectiveMode==='pan'?'pan':'rotate',
  twoFingerTouch:'dolly-pan',
 };
}

export function computePanTargetBounds(bodyBounds:{min:Vector3;max:Vector3},explodeAmount:number,packingWidth:number,packingHeight:number,outMin?:Vector3,outMax?:Vector3):PanTargetBounds{
 const t=Math.max(0,Math.min(1,explodeAmount));
 const radial=t<=0.45?t/0.45:Math.max(0,1-(t-0.45)/0.55);
 const grid=t<=0.45?0:(t-0.45)/0.55;
 const assembledMinX=bodyBounds.min.x-0.25,assembledMaxX=bodyBounds.max.x+0.25;
 const assembledMinY=bodyBounds.min.y-0.18,assembledMaxY=bodyBounds.max.y+0.18;
 const assembledMinZ=bodyBounds.min.z-0.25,assembledMaxZ=bodyBounds.max.z+0.25;
 const gridMinX=-packingWidth*0.5-0.35,gridMaxX=packingWidth*0.5+0.35;
 const gridMinY=0.85-packingHeight*0.5-0.35,gridMaxY=0.85+packingHeight*0.5+0.35;
 const minX=Math.min(assembledMinX-0.48*radial,assembledMinX+(gridMinX-assembledMinX)*grid);
 const maxX=Math.max(assembledMaxX+0.48*radial,assembledMaxX+(gridMaxX-assembledMaxX)*grid);
 const minY=Math.min(assembledMinY-0.28*radial,assembledMinY+(gridMinY-assembledMinY)*grid);
 const maxY=Math.max(assembledMaxY+0.28*radial,assembledMaxY+(gridMaxY-assembledMaxY)*grid);
 const minZ=assembledMinZ-0.48*radial;
 const maxZ=assembledMaxZ+0.48*radial;
 const min=outMin??bodyBounds.min.clone();
 const max=outMax??bodyBounds.max.clone();
 min.set(minX,minY,minZ);
 max.set(maxX,maxY,maxZ);
 return {min,max};
}

export function clampCameraTarget(camera:PerspectiveCamera,controls:{target:Vector3},bounds:PanTargetBounds):boolean{
 const prevX=controls.target.x,prevY=controls.target.y,prevZ=controls.target.z;
 const nextX=Math.max(bounds.min.x,Math.min(bounds.max.x,prevX));
 const nextY=Math.max(bounds.min.y,Math.min(bounds.max.y,prevY));
 const nextZ=Math.max(bounds.min.z,Math.min(bounds.max.z,prevZ));
 const dx=nextX-prevX,dy=nextY-prevY,dz=nextZ-prevZ;
 if(dx===0&&dy===0&&dz===0)return false;
 controls.target.set(nextX,nextY,nextZ);
 camera.position.x+=dx;
 camera.position.y+=dy;
 camera.position.z+=dz;
 return true;
}

export function panCameraScreenSpace(camera:PerspectiveCamera,controls:CameraControlsState,deltaRight:number,deltaUp:number,bounds?:PanTargetBounds,stepFraction=0.08):boolean{
 if(deltaRight===0&&deltaUp===0)return false;
 let moved=false;
 withStableOrbitControls(controls,()=>{
  const offset=controls.target.clone().sub(camera.position);
  const distance=offset.length();
  if(distance===0)return;
  const prevTarget=controls.target.clone();
  const forward=offset.divideScalar(distance);
  const right=forward.clone().cross(camera.up);
  if(right.lengthSq()<1e-8)right.set(1,0,0).applyQuaternion(camera.quaternion);
  right.normalize();
  const up=right.clone().cross(forward).normalize();
  const step=Math.max(0.002,2*distance*Math.tan(camera.fov*Math.PI/360)*stepFraction);
  const shift=right.multiplyScalar(deltaRight*step).addScaledVector(up,deltaUp*step);
  controls.target.add(shift);
  camera.position.add(shift);
  if(bounds)clampCameraTarget(camera,controls,bounds);
  moved=controls.target.distanceToSquared(prevTarget)>0;
 });
 return moved;
}
