import type {PerspectiveCamera,Vector3} from 'three';
import type {View} from './anatomy';

export interface FullBodyCameraState {
 position:Vector3;
 target:Vector3;
 up:Vector3;
 maxDistance:number;
 zoom:number;
 view:View|null;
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
