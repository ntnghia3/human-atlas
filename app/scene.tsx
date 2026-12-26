import {useEffect,useRef} from 'react';
import * as T from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {createExplosionLayout} from './explosion-layout';
import {cameraOrientationForDirection,captureFullBodyCameraState,clampCameraTarget,computePanTargetBounds,flipCamera180,focusCameraOn,panCameraScreenSpace,presetViewForDirection,resolveControlsMode,restoreFullBodyCameraState,setCameraPose,setPresetCameraDirection,zoomCamera,type CameraOrientation,type FullBodyCameraState} from './camera-state';
import {computeClippingPlane,firstUnclippedHit} from './clipping';
import {decodeModelResponse,nextModelChunk} from './model-download';
import {PointerTap} from './pointer-tap';
import {createPartVisibility,SYSTEMS,type Atlas,type Part,type SceneState,type View} from './anatomy';
import {isFullBodySurfacePart,type RegionId} from './regions';
import {getStudioTheme,type StudioThemeId} from './theme';
import {computeMuscleFiberFrame} from './muscle-fiber';
import {classifyTissueKind,deterministicTissueSeed,getSystemBaseMaterialParams,getTissueShaderSnippets,tissueThemeDarkFactor,usesFiberFrameForSystem} from './tissue-shading';
import type {SystemId} from './anatomy';
import {resolveModelAssetUrl} from './asset-url';
import type {DetailInspectCallbacks,DetailInspectEngine} from './pro-inspect/engine';
import type {DetailInspectEngineHandle,DetailInspectLayers,ProInspectConceptData,ProjectedPin,StudioPinCapture,StudioToolConfig} from './pro-inspect/types';
export type SceneError = 'webgl'|'atlasLoad'|'chunkLoad'|'contextLost';
export type ChunkFailure={chunk:number;attempts:number};
export const MAX_CHUNK_ATTEMPTS=3;
export interface DetailInspectSceneBridge {
 active:boolean;
 sessionKey:string;
 metadataKey:string;
 conceptId:string;
 partIds:string[];
 data:ProInspectConceptData|null;
 studioMode:boolean;
 layers:DetailInspectLayers;
 selectedDetailId:string|null;
 focusSeq:number;
 detailLabels:Record<string,string>;
 studioTool:StudioToolConfig;
 onHoverDetail?:(detailId:string|null)=>void;
 onSelectDetail?:(detailId:string|null)=>void;
 onPinsProjected?:(pins:ProjectedPin[])=>void;
 onStudioBrushCommit?:(faceRegions:Uint16Array,positions:Float32Array,indices:Uint32Array|null)=>void;
 onStudioPinPlace?:(capture:StudioPinCapture)=>void;
 onHandleReady?:(handle:DetailInspectEngineHandle|null)=>void;
 onHighLodLoadingChange?:(loading:boolean)=>void;
}
interface Props {atlas:Atlas;state:SceneState;theme:StudioThemeId;ariaLabel:string;peelMode?:boolean;ospeActive?:boolean;disableKeyboardShortcuts?:boolean;getPartLabel:(part:Part)=>string;onSelect:(id:string)=>void;onViewChange:(view:SceneState['view'])=>void;onOrientationChange:(orientation:CameraOrientation)=>void;onTemporaryPanChange?:(active:boolean)=>void;retryRequests:Readonly<Record<number,number>>;onChunkState:(loaded:number[],failed:ChunkFailure[])=>void;onError:(error:SceneError)=>void;detailInspect?:DetailInspectSceneBridge}
export default function AnatomyScene({atlas,state,theme,ariaLabel,peelMode=false,ospeActive=false,disableKeyboardShortcuts=false,getPartLabel,onSelect,onViewChange,onOrientationChange,onTemporaryPanChange,retryRequests,onChunkState,onError,detailInspect}:Props){
 const host=useRef<HTMLDivElement>(null),latest=useRef(state),themeRef=useRef<StudioThemeId>(theme),peelModeRef=useRef(peelMode),ospeActiveRef=useRef(ospeActive),disableKeyboardRef=useRef(disableKeyboardShortcuts),applyThemeRef=useRef<(id:StudioThemeId)=>void>(()=>{}),detailInspectRef=useRef(detailInspect),select=useRef(onSelect),viewChange=useRef(onViewChange),orientationChange=useRef(onOrientationChange),temporaryPanChange=useRef(onTemporaryPanChange),labelForPart=useRef(getPartLabel),reportError=useRef(onError),chunkStateReport=useRef(onChunkState),retryChunk=useRef<(chunk:number)=>void>(()=>{}),handledRetryRequests=useRef<Record<number,number>>({});
 latest.current=state;themeRef.current=theme;peelModeRef.current=peelMode;ospeActiveRef.current=ospeActive;disableKeyboardRef.current=disableKeyboardShortcuts;detailInspectRef.current=detailInspect;select.current=onSelect;viewChange.current=onViewChange;orientationChange.current=onOrientationChange;temporaryPanChange.current=onTemporaryPanChange;labelForPart.current=getPartLabel;reportError.current=onError;chunkStateReport.current=onChunkState;
 useEffect(()=>{for(const [chunk,value] of Object.entries(retryRequests)){const index=Number(chunk);if(value<=(handledRetryRequests.current[index]??0))continue;handledRetryRequests.current[index]=value;retryChunk.current(index);}},[retryRequests]);
 useEffect(()=>{
   const el=host.current!;let disposed=false,frame=0,dirty=true,lastView:SceneState['view']|''='',lastReset=-1,lastIsolate='',lastXray='',lastRegion:RegionId|null=null,layoutKey='',amount=0,indicatedView=latest.current.view,lastZoom=latest.current.zoom,lastFocus=latest.current.focus,lastFlip180=latest.current.flip180??0,lastClipKey='';
  const syncViewIndicator=(view:SceneState['view'])=>{if(indicatedView===view)return;indicatedView=view;lastView=view;viewChange.current(view);};
  let lastState:SceneState|null=null;
  const abort=new AbortController();
  let renderer:T.WebGLRenderer;
  try{renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});}catch{reportError.current('webgl');return;}
  renderer.setPixelRatio(Math.min(devicePixelRatio,innerWidth<768?1.5:2));renderer.setClearColor(0x000000,0);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;el.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('aria-label',ariaLabel);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(34,1,.001,100),controls=new OrbitControls(camera,renderer.domElement);
  scene.background=null;
   camera.position.set(1.4,1.05,3.6);controls.target.set(0,.85,0);controls.dampingFactor=.16;controls.minDistance=.07;controls.maxDistance=40;controls.maxPolarAngle=Math.PI*.96;
   controls.enablePan=true;controls.screenSpacePanning=true;
   controls.mouseButtons.LEFT=T.MOUSE.ROTATE;controls.mouseButtons.MIDDLE=T.MOUSE.PAN;controls.mouseButtons.RIGHT=T.MOUSE.PAN;
   controls.touches.ONE=T.TOUCH.ROTATE;controls.touches.TWO=T.TOUCH.DOLLY_PAN;
   const preventContextMenu=(e:MouseEvent)=>{e.preventDefault();};
   renderer.domElement.addEventListener('contextmenu',preventContextMenu);
   const motionPreference=window.matchMedia('(prefers-reduced-motion: reduce)');controls.enableDamping=!motionPreference.matches;
   const updateMotionPreference=()=>{controls.enableDamping=!motionPreference.matches;};motionPreference.addEventListener('change',updateMotionPreference);
   const cameraDirection=camera.position.clone().sub(controls.target).normalize(),cameraRight=new T.Vector3();
   let indicatedOrientation:CameraOrientation={leftOnScreenRight:true,viewingFromLeft:false,viewingFromRight:false};
   let spacePanActive=false;
  const pmrem=new T.PMREMGenerator(renderer),room=new RoomEnvironment(),env=pmrem.fromScene(room,.04);scene.environment=env.texture;room.dispose();pmrem.dispose();
  const hemi=new T.HemisphereLight(0xffffff,0xa7acb2,1.02);scene.add(hemi);
  const ambient=new T.AmbientLight(0xffffff,.08);scene.add(ambient);
  const key=new T.DirectionalLight(0xfffaf4,2.25);key.position.set(-2,4,3);scene.add(key);
  const rim=new T.DirectionalLight(0xe9f0ff,1.75);rim.position.set(2,2,-3);scene.add(rim);
  const createFloorAlpha=()=>{
   const c=document.createElement('canvas');c.width=128;c.height=128;
   const ctx=c.getContext('2d');
   if(ctx){
    const grad=ctx.createRadialGradient(64,64,12,64,64,64);
    grad.addColorStop(0,'rgba(255,255,255,1)');
    grad.addColorStop(.55,'rgba(255,255,255,.35)');
    grad.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle=grad;ctx.fillRect(0,0,128,128);
   }
   const tex=new T.CanvasTexture(c);
   tex.needsUpdate=true;
   return tex;
  };
  const groundAlphaMap=createFloorAlpha();
  const groundMat=new T.MeshBasicMaterial({color:0x8e99a6,alphaMap:groundAlphaMap,transparent:true,opacity:.22,depthWrite:false});
  const ground=new T.Mesh(new T.CircleGeometry(2.6,96),groundMat);ground.rotation.x=-Math.PI/2;ground.position.y=-.019;scene.add(ground);
  const platformMat=new T.MeshStandardMaterial({color:0xedeff2,metalness:.1,roughness:.68});
  const platform=new T.Mesh(new T.CylinderGeometry(.68,.7,.028,100),platformMat);platform.position.y=-.016;scene.add(platform);
  const ringMat=new T.MeshBasicMaterial({color:0x6f7c88,transparent:true,opacity:.36,side:T.DoubleSide});
  const ring=new T.Mesh(new T.RingGeometry(.63,.632,128),ringMat);ring.rotation.x=-Math.PI/2;ring.position.y=.001;scene.add(ring);
  const innerRingMat=new T.MeshBasicMaterial({color:0x8a97a3,transparent:true,opacity:.18,side:T.DoubleSide});
  const innerRing=new T.Mesh(new T.RingGeometry(.55,.551,128),innerRingMat);innerRing.rotation.x=-Math.PI/2;innerRing.position.y=.001;scene.add(innerRing);
  const width=T.MathUtils.ceilPowerOfTwo(atlas.parts.length),data=new Float32Array(width*4),partTexture=new T.DataTexture(data,width,1,T.RGBAFormat,T.FloatType);partTexture.needsUpdate=true;
  const selectedData=new Uint8Array(width*4),selectionTexture=new T.DataTexture(selectedData,width,1);selectionTexture.needsUpdate=true;
  atlas.parts.forEach((p,i)=>{selectedData[i*4+2]=classifyTissueKind(p.name,p.system);selectedData[i*4+3]=Math.round(deterministicTissueSeed(i)*255);});
  const fiberAxisData=new Float32Array(width*4),fiberOriginData=new Float32Array(width*4),fiberWideData=new Float32Array(width*4);
  for(let i=0;i<width;i++){fiberAxisData.set([0,1,0,0],i*4);fiberOriginData.set([0,0,0,1],i*4);fiberWideData.set([1,0,0,.5],i*4);}
  const fiberAxisTexture=new T.DataTexture(fiberAxisData,width,1,T.RGBAFormat,T.FloatType);fiberAxisTexture.needsUpdate=true;
  const fiberOriginTexture=new T.DataTexture(fiberOriginData,width,1,T.RGBAFormat,T.FloatType);fiberOriginTexture.needsUpdate=true;
  const fiberWideTexture=new T.DataTexture(fiberWideData,width,1,T.RGBAFormat,T.FloatType);fiberWideTexture.needsUpdate=true;
  const muscleThemeDarkUniform={value:tissueThemeDarkFactor(getStudioTheme(themeRef.current).polarity,themeRef.current)};
  const xrayModeUniform={value:0};
  const clipActiveUniform={value:0};
  const clipPlane=new T.Plane();
  let activeClipPlane:T.Plane|null=null;
  const visibleBounds=new T.Box3();
  let visibleBoundsKey='';
  const materials:T.Material[]=[],geometries:T.BufferGeometry[]=[],chunkMeshesList:T.Mesh[]=[],ghostMeshesList:T.Mesh[]=[],pickers:(T.Mesh|undefined)[]=[],centers=atlas.parts.map(p=>new T.Vector3().fromArray(p.bounds[0]).add(new T.Vector3().fromArray(p.bounds[1])).multiplyScalar(.5));
  const ghostMaterial=new T.ShaderMaterial({
   transparent:true,
   depthWrite:false,
   depthTest:true,
   clipping:true,
   side:T.FrontSide,
   uniforms:{
    partState:{value:partTexture},
    selectionState:{value:selectionTexture},
    stateWidth:{value:width},
    uXrayThemeDark:muscleThemeDarkUniform,
   },
   vertexShader:`
    #include <clipping_planes_pars_vertex>
    attribute float partIndex;
    uniform sampler2D partState;
    uniform sampler2D selectionState;
    uniform float stateWidth;
    varying float vGhostVisible;
    varying float vGhostFocused;
    varying float vGhostTissue;
    varying vec3 vGhostNormal;
    varying vec3 vGhostViewDir;
    void main() {
      vec2 stateUv = vec2((partIndex + 0.5) / stateWidth, 0.5);
      vec4 st = texture2D(partState, stateUv);
      vec4 sel = texture2D(selectionState, stateUv);
      vGhostVisible = st.w;
      vGhostFocused = step(0.2, sel.g);
      vGhostTissue = floor(sel.b * 255.0 + 0.5);
      vec3 displaced = position + st.xyz;
      vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
      vGhostNormal = normalize(normalMatrix * normal);
      vGhostViewDir = normalize(-mvPosition.xyz);
      #include <clipping_planes_vertex>
      gl_Position = (vGhostVisible < 0.5 || vGhostFocused > 0.5) ? vec4(2.0, 2.0, 2.0, 1.0) : (projectionMatrix * mvPosition);
    }
   `,
   fragmentShader:`
    #include <clipping_planes_pars_fragment>
    uniform float uXrayThemeDark;
    varying float vGhostVisible;
    varying float vGhostFocused;
    varying float vGhostTissue;
    varying vec3 vGhostNormal;
    varying vec3 vGhostViewDir;
    void main() {
      #include <clipping_planes_fragment>
      if (vGhostVisible < 0.5 || vGhostFocused > 0.5) discard;
      float ndotv = clamp(abs(dot(normalize(vGhostNormal), normalize(vGhostViewDir))), 0.0, 1.0);
      float rim = pow(1.0 - ndotv, 2.15);
      float isBone = step(0.5, vGhostTissue) * step(vGhostTissue, 2.5);
      vec3 lightCol = mix(vec3(0.45, 0.53, 0.62), vec3(0.18, 0.28, 0.39), rim);
      vec3 darkCol = mix(vec3(0.52, 0.72, 0.88), vec3(0.86, 0.95, 1.0), rim);
      vec3 col = mix(lightCol, darkCol, uXrayThemeDark);
      float baseAlpha = mix(0.032, 0.038, uXrayThemeDark);
      float rimAlpha = mix(0.165, 0.20, uXrayThemeDark);
      float alpha = mix(baseAlpha, rimAlpha, rim) * mix(0.88, 1.42, isBone);
      gl_FragColor = vec4(col, clamp(alpha, 0.025, 0.28));
    }
   `,
  });
  materials.push(ghostMaterial);
  const partIndexById=new Map(atlas.parts.map((p,i)=>[p.id,i]));
  const offsets:T.Vector3[]=[],bounds=atlas.parts.map(p=>new T.Box3(new T.Vector3().fromArray(p.bounds[0]),new T.Vector3().fromArray(p.bounds[1])));
  const fullBodyBounds=new T.Box3();
  bounds.forEach(b=>fullBodyBounds.union(b));
  if(fullBodyBounds.isEmpty())fullBodyBounds.set(new T.Vector3(-.35,0,-.15),new T.Vector3(.35,1.75,.15));
  const panBoundsMin=new T.Vector3(),panBoundsMax=new T.Vector3(),fitTarget=new T.Vector3(),fitPosition=new T.Vector3(),isolatePosition=new T.Vector3();
  let packingWidth=1,packingHeight=1,fullBodyCameraState:FullBodyCameraState|null=null;
  const currentPanBounds=()=>computePanTargetBounds(fullBodyBounds,amount,packingWidth,packingHeight,panBoundsMin,panBoundsMax);
  const applyNavigationControls=()=>{
   const mode=resolveControlsMode(latest.current.navigationMode??'orbit',amount,spacePanActive);
   controls.enableRotate=mode.enableRotate;
   controls.enablePan=mode.enablePan;
   controls.screenSpacePanning=true;
   controls.mouseButtons.LEFT=mode.leftAction==='pan'?T.MOUSE.PAN:T.MOUSE.ROTATE;
   controls.mouseButtons.MIDDLE=T.MOUSE.PAN;
   controls.mouseButtons.RIGHT=T.MOUSE.PAN;
   controls.touches.ONE=mode.oneFingerTouch==='pan'?T.TOUCH.PAN:T.TOUCH.ROTATE;
   controls.touches.TWO=T.TOUCH.DOLLY_PAN;
   renderer.domElement.dataset.navigationMode=mode.effectiveMode;
   return mode;
  };
  applyNavigationControls();
  let controlsDragging=false,dampingSettleAt=0;
  let cameraGlide:{startPos:T.Vector3;endPos:T.Vector3;startTarget:T.Vector3;endTarget:T.Vector3;elapsed:number;duration:number}|null=null;
  let lastTap={time:0,x:0,y:0,partIndex:-1};
  controls.addEventListener('start',()=>{controlsDragging=true;cameraGlide=null;dirty=true;});
  controls.addEventListener('end',()=>{controlsDragging=false;dampingSettleAt=performance.now()+340;syncViewIndicator(presetViewForDirection(cameraDirection));});
  controls.addEventListener('change',()=>{if(!controlsDragging)dampingSettleAt=Math.max(dampingSettleAt,performance.now()+260);clampCameraTarget(camera,controls,currentPanBounds());cameraDirection.copy(camera.position).sub(controls.target).normalize();syncViewIndicator(presetViewForDirection(cameraDirection));const cameraRightX=cameraRight.set(1,0,0).applyQuaternion(camera.quaternion).x,nextOrientation=cameraOrientationForDirection(cameraDirection,cameraRightX,indicatedOrientation.leftOnScreenRight);if(nextOrientation.leftOnScreenRight!==indicatedOrientation.leftOnScreenRight||nextOrientation.viewingFromLeft!==indicatedOrientation.viewingFromLeft||nextOrientation.viewingFromRight!==indicatedOrientation.viewingFromRight){indicatedOrientation=nextOrientation;orientationChange.current(nextOrientation);}dirty=true;});
  const markerPositions=new Float32Array(atlas.parts.length*3),markerGeometry=new T.BufferGeometry();markerGeometry.setAttribute('position',new T.BufferAttribute(markerPositions,3));
  const markerMaterial=new T.PointsMaterial({color:0x64748b,size:5,sizeAttenuation:false,transparent:true,opacity:.72,depthTest:false});
  markerMaterial.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif (distance(gl_PointCoord, vec2(0.5)) > 0.5) discard;');};
  const markers=new T.Points(markerGeometry,markerMaterial);markers.frustumCulled=false;markers.renderOrder=10;markers.visible=false;scene.add(markers);
  let inspectEngine:DetailInspectEngine|null=null,inspectEngineLoading=false,lastInspectSession='',lastInspectMetadata='',lastInspectSelected:string|null=null,lastInspectFocusSeq=-1,lastInspectLayersKey='',lastInspectStudioKey='',lastChunkEpoch=0;
  const applySceneTheme=(id:StudioThemeId,inspectActiveNow?:boolean)=>{
   const cfg=getStudioTheme(id),L=cfg.lighting;
   const dim=(inspectActiveNow??Boolean(detailInspectRef.current?.active))?L.inspectLights.baseLightDimFactor:1;
   renderer.toneMappingExposure=L.exposure;
   hemi.color.setHex(L.hemiSky);hemi.groundColor.setHex(L.hemiGround);hemi.intensity=L.hemiIntensity;
   ambient.color.setHex(L.ambientColor);ambient.intensity=L.ambientIntensity;
   key.color.setHex(L.keyColor);key.intensity=L.keyIntensity*dim;
   rim.color.setHex(L.rimColor);rim.intensity=L.rimIntensity*dim;
   groundMat.color.setHex(L.groundColor);groundMat.opacity=L.groundOpacity;
   platformMat.color.setHex(L.platformColor);platformMat.metalness=L.platformMetalness;platformMat.roughness=L.platformRoughness;
   ringMat.color.setHex(L.ringColor);ringMat.opacity=L.ringOpacity;
   innerRingMat.color.setHex(L.innerRingColor);innerRingMat.opacity=L.innerRingOpacity;
   markerMaterial.color.setHex(L.markerColor);markerMaterial.opacity=L.markerOpacity;
   muscleThemeDarkUniform.value=tissueThemeDarkFactor(cfg.polarity,cfg.id);
   if(inspectEngine)inspectEngine.setTheme(cfg);
   dirty=true;
  };
  applySceneTheme(themeRef.current,false);
  applyThemeRef.current=id=>applySceneTheme(id);
  const hover=document.createElement('div');hover.className='part-hover';hover.setAttribute('role','tooltip');hover.hidden=true;el.appendChild(hover);
  type Target={index:number;x:number;y:number;left:number;right:number;top:number;bottom:number};let targets:Target[]=[];
  const projected=new T.Vector3();
  const findTarget=(x:number,y:number,radius:number)=>{
   let best=-1,score=Infinity;
   for(const t of targets){const dx=Math.max(t.left-x,0,x-t.right),dy=Math.max(t.top-y,0,y-t.bottom),distance=Math.hypot(dx,dy);if(distance>radius)continue;const candidate=distance+Math.hypot(t.x-x,t.y-y)*.025;if(candidate<score){score=candidate;best=t.index;}}
   return best;
  };
  const materialFor=(system:string)=>{
   const sysId=system as SystemId;
   const isMuscle=sysId==='muscular';
   const isInteg=sysId==='integumentary';
   const basePbr=getSystemBaseMaterialParams(sysId);
   const snippets=getTissueShaderSnippets(sysId);
   const needsFiber=usesFiberFrameForSystem(sysId);
   const m=new T.MeshStandardMaterial({color:SYSTEMS.find(s=>s.id===system)?.color??'#aebbb8',metalness:basePbr.metalness,roughness:basePbr.roughness,side:T.DoubleSide,transparent:isInteg,opacity:isInteg?.1:1,depthWrite:!isInteg});
   m.customProgramCacheKey=()=>isMuscle?'atlas-muscular-fiber-v5':isInteg?'atlas-integumentary-v5':`atlas-tissue-${sysId}-v5`;
   m.onBeforeCompile=shader=>{
    shader.uniforms.partState={value:partTexture};shader.uniforms.selectionState={value:selectionTexture};shader.uniforms.stateWidth={value:width};shader.uniforms.uXrayMode=xrayModeUniform;shader.uniforms.uClipActive=clipActiveUniform;
    if(isInteg){
     shader.vertexShader='attribute float partIndex; uniform sampler2D partState; uniform sampler2D selectionState; uniform float stateWidth; uniform float uXrayMode; varying float partVisible; varying float partSelected; varying float partSubHighlight; varying float partXrayFocus;\n'+shader.vertexShader;
     shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvec2 stateUv = vec2((partIndex + 0.5) / stateWidth, 0.5); vec4 state = texture2D(partState, stateUv); vec4 selState = texture2D(selectionState, stateUv); transformed += state.xyz; partVisible = state.w; partSelected = selState.r; partSubHighlight = selState.g; partXrayFocus = step(0.2, selState.g);');
     shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nif (partVisible < 0.5 || (uXrayMode > 0.5 && partXrayFocus < 0.5)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }');
     shader.fragmentShader='uniform float uXrayMode; uniform float uClipActive; varying float partVisible; varying float partSelected; varying float partSubHighlight; varying float partXrayFocus;\n'+shader.fragmentShader;
     shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif (partVisible < 0.5 || (uXrayMode > 0.5 && partXrayFocus < 0.5)) discard;');
     shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.85, 0.78), partSelected * 0.75);\nif (uClipActive > 0.5 && !gl_FrontFacing) { diffuseColor.rgb = mix(diffuseColor.rgb * 0.46, vec3(0.18, 0.12, 0.11), 0.22); }');
     shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>\nif (partSubHighlight > 0.5) {\n float subRim = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.2);\n totalEmissiveRadiance += diffuseColor.rgb * 0.14 + vec3(0.96, 0.90, 0.72) * subRim * 0.34;\n}\nif (uClipActive > 0.5 && !gl_FrontFacing) { totalEmissiveRadiance *= 0.22; }`);
     return;
    }
    if(isMuscle){
     shader.uniforms.uFiberAxisTex={value:fiberAxisTexture};shader.uniforms.uFiberOriginTex={value:fiberOriginTexture};shader.uniforms.uFiberWideTex={value:fiberWideTexture};shader.uniforms.uMuscleThemeDark=muscleThemeDarkUniform;
     shader.vertexShader='attribute float partIndex; uniform sampler2D partState; uniform sampler2D selectionState; uniform sampler2D uFiberAxisTex; uniform sampler2D uFiberOriginTex; uniform sampler2D uFiberWideTex; uniform float stateWidth; uniform float uXrayMode; varying float partVisible; varying float partSelected; varying float partSubHighlight; varying float partXrayFocus; varying vec3 vFiberCoord; varying vec3 vFiberMeta; varying vec3 vFiberAcrossView;\n'+shader.vertexShader;
     shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
vec2 stateUv = vec2((partIndex + 0.5) / stateWidth, 0.5);
vec4 state = texture2D(partState, stateUv);
vec4 selState = texture2D(selectionState, stateUv);
vec4 mfAxisTex = texture2D(uFiberAxisTex, stateUv);
vec4 mfOriginTex = texture2D(uFiberOriginTex, stateUv);
vec4 mfWideTex = texture2D(uFiberWideTex, stateUv);
vec3 mfAxis = normalize(mfAxisTex.xyz);
vec3 mfWide = normalize(mfWideTex.xyz);
vec3 mfThin = normalize(cross(mfAxis, mfWide));
vec3 mfRel = position - mfOriginTex.xyz;
float mfAxialV = clamp(dot(mfRel, mfAxis) * mfOriginTex.w, 0.0, 1.0);
vFiberCoord = vec3(dot(mfRel, mfWide), dot(mfRel, mfThin), mfAxialV);
float mfNw = abs(dot(objectNormal, mfWide));
float mfNt = abs(dot(objectNormal, mfThin));
float mfBlendWV = smoothstep(0.18, 0.82, mfNt / max(mfNw + mfNt, 1e-4));
vFiberMeta = vec3(mfBlendWV, mfAxisTex.w, mfWideTex.w);
vec3 mfAcrossObj = normalize(mix(mfThin, mfWide, mfBlendWV));
vFiberAcrossView = normalMatrix * mfAcrossObj;
transformed += state.xyz;
partVisible = state.w;
partSelected = selState.r;
partSubHighlight = selState.g;
partXrayFocus = step(0.2, selState.g);`);
     shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nif (partVisible < 0.5 || (uXrayMode > 0.5 && partXrayFocus < 0.5)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }');
     shader.fragmentShader='uniform float uXrayMode; uniform float uClipActive; varying float partVisible; varying float partSelected; varying float partSubHighlight; varying float partXrayFocus;\n'+snippets.fragPars+'\n'+shader.fragmentShader;
     shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif (partVisible < 0.5 || (uXrayMode > 0.5 && partXrayFocus < 0.5)) discard;');
     shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>\n${snippets.colorSnippet}\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.85, 0.78), partSelected * 0.75);\nif (uClipActive > 0.5 && !gl_FrontFacing) { diffuseColor.rgb = mix(diffuseColor.rgb * 0.46, vec3(0.18, 0.12, 0.11), 0.22); }`);
     shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>\n${snippets.roughnessSnippet}\nif (uClipActive > 0.5 && !gl_FrontFacing) { roughnessFactor = clamp(roughnessFactor + 0.26, 0.68, 0.94); }`);
     shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>\n${snippets.normalSnippet}`);
     shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>\n${snippets.emissiveSnippet}\ntotalEmissiveRadiance += mfRimCol * mfRim * mfRimScale * (1.0 - partSelected * 0.65);\nif (partSubHighlight > 0.5) {\n float subRim = pow(1.0 - mfNdotV, 2.2);\n totalEmissiveRadiance += diffuseColor.rgb * 0.14 + vec3(0.96, 0.90, 0.72) * subRim * 0.34;\n}\nif (uClipActive > 0.5 && !gl_FrontFacing) { totalEmissiveRadiance *= 0.22; }`);
    }else{
     shader.uniforms.uTissueThemeDark=muscleThemeDarkUniform;
     if(needsFiber){
      shader.uniforms.uFiberAxisTex={value:fiberAxisTexture};shader.uniforms.uFiberOriginTex={value:fiberOriginTexture};shader.uniforms.uFiberWideTex={value:fiberWideTexture};
     }
     const fiberVertPars=needsFiber?'uniform sampler2D uFiberAxisTex; uniform sampler2D uFiberOriginTex; uniform sampler2D uFiberWideTex; varying vec3 vFiberCoord; varying vec3 vFiberMeta; varying vec3 vFiberAcrossView; ':'';
     const fiberVertBody=needsFiber?`
vec4 mfAxisTex = texture2D(uFiberAxisTex, stateUv);
vec4 mfOriginTex = texture2D(uFiberOriginTex, stateUv);
vec4 mfWideTex = texture2D(uFiberWideTex, stateUv);
vec3 mfAxis = normalize(mfAxisTex.xyz);
vec3 mfWide = normalize(mfWideTex.xyz);
vec3 mfThin = normalize(cross(mfAxis, mfWide));
vec3 mfRel = position - mfOriginTex.xyz;
float mfAxialV = clamp(dot(mfRel, mfAxis) * mfOriginTex.w, 0.0, 1.0);
vFiberCoord = vec3(dot(mfRel, mfWide), dot(mfRel, mfThin), mfAxialV);
float mfNw = abs(dot(objectNormal, mfWide));
float mfNt = abs(dot(objectNormal, mfThin));
float mfBlendWV = smoothstep(0.18, 0.82, mfNt / max(mfNw + mfNt, 1e-4));
vFiberMeta = vec3(mfBlendWV, mfAxisTex.w, mfWideTex.w);
vec3 mfAcrossObj = normalize(mix(mfThin, mfWide, mfBlendWV));
vFiberAcrossView = normalMatrix * mfAcrossObj;`:'';
     shader.vertexShader=`attribute float partIndex; uniform sampler2D partState; uniform sampler2D selectionState; uniform float stateWidth; uniform float uXrayMode; varying float partVisible; varying float partSelected; varying float partSubHighlight; varying float partXrayFocus; varying float vTissueKind; varying float vTissueSeed; varying vec3 vTissueObjPos; ${fiberVertPars}\n`+shader.vertexShader;
     shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
vec2 stateUv = vec2((partIndex + 0.5) / stateWidth, 0.5);
vec4 state = texture2D(partState, stateUv);
vec4 selState = texture2D(selectionState, stateUv);
vTissueKind = floor(selState.b * 255.0 + 0.5);
vTissueSeed = selState.a;
vTissueObjPos = position;${fiberVertBody}
transformed += state.xyz;
partVisible = state.w;
partSelected = selState.r;
partSubHighlight = selState.g;
partXrayFocus = step(0.2, selState.g);`);
     shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nif (partVisible < 0.5 || (uXrayMode > 0.5 && partXrayFocus < 0.5)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }');
     shader.fragmentShader='uniform float uXrayMode; uniform float uClipActive; varying float partVisible; varying float partSelected; varying float partSubHighlight; varying float partXrayFocus;\n'+snippets.fragPars+'\n'+shader.fragmentShader;
     shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif (partVisible < 0.5 || (uXrayMode > 0.5 && partXrayFocus < 0.5)) discard;');
     shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>\n${snippets.colorSnippet}\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.85, 0.78), partSelected * 0.75);\nif (uClipActive > 0.5 && !gl_FrontFacing) { diffuseColor.rgb = mix(diffuseColor.rgb * 0.46, vec3(0.18, 0.12, 0.11), 0.22); }`);
     if(snippets.roughnessSnippet){
      shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>\n${snippets.roughnessSnippet}\nif (uClipActive > 0.5 && !gl_FrontFacing) { roughnessFactor = clamp(roughnessFactor + 0.26, 0.68, 0.94); }`);
     }else{
      shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>\nif (uClipActive > 0.5 && !gl_FrontFacing) { roughnessFactor = clamp(roughnessFactor + 0.26, 0.68, 0.94); }`);
     }
     if(snippets.normalSnippet){
      shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>\n${snippets.normalSnippet}`);
     }
     shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>\nfloat tsPartSelectedMask = partSelected;\n${snippets.emissiveSnippet}\nif (partSubHighlight > 0.5) {\n float subRim = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.2);\n totalEmissiveRadiance += diffuseColor.rgb * 0.14 + vec3(0.96, 0.90, 0.72) * subRim * 0.34;\n}\nif (uClipActive > 0.5 && !gl_FrontFacing) { totalEmissiveRadiance *= 0.22; }`);
    }
   };materials.push(m);return m;
  };
  const mats=new Map(SYSTEMS.map(s=>[s.id,materialFor(s.id)]));
  type ChunkStatus='pending'|'loading'|'loaded'|'failed';
  const chunkStatus:ChunkStatus[]=atlas.chunks.map(()=> 'pending'),chunkAttempts=atlas.chunks.map(()=>0),loadedChunks=new Set<number>();
  const chunkByPartId=new Map(atlas.parts.map(part=>[part.id,part.chunk]));
  const publishChunkState=()=>chunkStateReport.current([...loadedChunks].sort((a,b)=>a-b),chunkStatus.flatMap((status,chunk)=>status==='failed'?[{chunk,attempts:chunkAttempts[chunk]}]:[]));
  const loadChunk=async(ci:number)=>{
   const chunk=atlas.chunks[ci],compressed=!!chunk.gzip&&typeof DecompressionStream!=='undefined';const response=await fetch(resolveModelAssetUrl(compressed?chunk.gzip!:chunk.url),{signal:abort.signal});const buffer=await decodeModelResponse(response,chunk.bytes,compressed);if(disposed)return;
   const groups=new Map<string,T.BufferGeometry[]>(),partGeometries:T.BufferGeometry[]=[],mergedGeometries:T.BufferGeometry[]=[],chunkPickers:{index:number;mesh:T.Mesh}[]=[],chunkMeshes:T.Mesh[]=[];
   try{
    let hasMuscleInChunk=false;
    atlas.parts.forEach((p,i)=>{
     if(p.chunk!==ci)return;
     const posArray=new Float32Array(buffer,p.positions,p.vertexCount*3);
     if(usesFiberFrameForSystem(p.system)){
      const f=computeMuscleFiberFrame(posArray,p.vertexCount,i);
      fiberAxisData.set([f.axis[0],f.axis[1],f.axis[2],f.tendonStrength],i*4);
      fiberOriginData.set([f.origin[0],f.origin[1],f.origin[2],f.invLength],i*4);
      fiberWideData.set([f.wide[0],f.wide[1],f.wide[2],f.seed],i*4);
      hasMuscleInChunk=true;
     }
     const g=new T.BufferGeometry();partGeometries.push(g);g.setAttribute('position',new T.BufferAttribute(posArray,3));
     // GPU normalized signed-short normals keep the complete atlas compact in memory.
     g.setAttribute('normal',new T.BufferAttribute(new Int16Array(buffer,p.normals,p.vertexCount*3),3,true));g.setIndex(new T.BufferAttribute(new Uint32Array(buffer,p.indices,p.indexCount),1));
     g.boundingBox=bounds[i].clone();g.computeBoundingSphere();const pick=new T.Mesh(g);pick.matrixAutoUpdate=false;chunkPickers.push({index:i,mesh:pick});
     g.setAttribute('partIndex',new T.BufferAttribute(new Float32Array(p.vertexCount).fill(i),1));
     const list=groups.get(p.system)??[];list.push(g);groups.set(p.system,list);
    });
    if(hasMuscleInChunk){fiberAxisTexture.needsUpdate=true;fiberOriginTexture.needsUpdate=true;fiberWideTexture.needsUpdate=true;}
    groups.forEach((gs,system)=>{const geometry=mergeGeometries(gs,false);if(!geometry)throw new Error('Could not assemble anatomy geometry.');mergedGeometries.push(geometry);const mesh=new T.Mesh(geometry,mats.get(system as never));mesh.frustumCulled=false;chunkMeshes.push(mesh);});
    if(disposed){partGeometries.forEach(g=>g.dispose());mergedGeometries.forEach(g=>g.dispose());return;}
    chunkPickers.forEach(({index,mesh})=>{pickers[index]=mesh;});partGeometries.forEach(g=>geometries.push(g));
    const hideBase=Boolean(detailInspectRef.current?.active);
    chunkMeshes.forEach(mesh=>{
     mesh.visible=!hideBase;chunkMeshesList.push(mesh);geometries.push(mesh.geometry);scene.add(mesh);
     const ghostMesh=new T.Mesh(mesh.geometry,ghostMaterial);ghostMesh.frustumCulled=false;ghostMesh.renderOrder=2;ghostMesh.visible=false;ghostMeshesList.push(ghostMesh);scene.add(ghostMesh);
    });
    lastChunkEpoch++;lastState=null;dirty=true;
   }catch(error){partGeometries.forEach(g=>g.dispose());mergedGeometries.forEach(g=>g.dispose());throw error;}
  };
  const takeNextChunk=()=>{
   const pending=chunkStatus.flatMap((status,index)=>status==='pending'?[index]:[]),index=nextModelChunk(pending,latest.current.selected,chunkByPartId);
   if(index===undefined)return -1;chunkStatus[index]='loading';chunkAttempts[index]++;publishChunkState();return index;
  };
  let queueRunning=false;
  const runChunkQueue=async()=>{
   if(queueRunning||disposed||abort.signal.aborted)return;queueRunning=true;
   try{await Promise.all(Array.from({length:3},async()=>{while(!disposed&&!abort.signal.aborted){const index=takeNextChunk();if(index<0)return;try{await loadChunk(index);if(disposed||abort.signal.aborted)return;chunkStatus[index]='loaded';loadedChunks.add(index);}catch{if(disposed||abort.signal.aborted)return;chunkStatus[index]='failed';}publishChunkState();}}));}
   finally{queueRunning=false;if(!disposed&&!abort.signal.aborted&&chunkStatus.includes('pending'))void runChunkQueue();}
  };
  retryChunk.current=index=>{if(chunkStatus[index]!=='failed'||chunkAttempts[index]>=MAX_CHUNK_ATTEMPTS)return;chunkStatus[index]='pending';publishChunkState();void runChunkQueue();};
  publishChunkState();void runChunkQueue();
  const fit=(extent=0)=>{
   const mobile=el.clientWidth<768,normalDistance=mobile?Math.max(4.5,1.8*el.clientHeight/Math.max(160,el.clientHeight-350)/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2)))):4;
   const reservedHeight=mobile?350:270;const availableAspect=Math.max(.35,(el.clientWidth-(mobile?40:340))/Math.max(160,el.clientHeight-reservedHeight));const atlasDistance=Math.max(packingHeight,packingWidth/availableAspect)/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2)))*(el.clientHeight/Math.max(160,el.clientHeight-reservedHeight))*1.08;
   const distance=T.MathUtils.lerp(normalDistance,Math.max(.2,atlasDistance),extent);
    if(extent>.8)setPresetCameraDirection(cameraDirection,'anterior');
   fitTarget.set(extent>.1&&el.clientWidth>767?-packingWidth*.12:0,extent>.1||mobile?.85:.68,0);
   fitPosition.copy(fitTarget).addScaledVector(cameraDirection,distance);
   setCameraPose(camera,controls,fitTarget,fitPosition);
   dirty=true;
  };
   const setViewDirection=(view:View)=>setPresetCameraDirection(cameraDirection,view);
  const resize=()=>{layoutKey='';lastState=null;renderer.setPixelRatio(Math.min(devicePixelRatio,el.clientWidth<768||el.clientHeight<600?1.5:2));camera.aspect=el.clientWidth/el.clientHeight;camera.updateProjectionMatrix();renderer.setSize(el.clientWidth,el.clientHeight);if(latest.current.isolate){lastIsolate='';dirty=true;}else fit(amount);};const observer=new ResizeObserver(resize);observer.observe(el);
  const raycaster=new T.Raycaster(),pointer=new T.Vector2(),tap=new PointerTap(),worldBox=new T.Box3(),hitPoint=new T.Vector3();
  const down=(e:PointerEvent)=>{if(document.activeElement instanceof HTMLElement&&document.activeElement!==renderer.domElement)document.activeElement.blur();hover.hidden=true;if(e.pointerType==='mouse'&&e.button!==0){tap.cancel(e.pointerId);return;}if(detailInspectRef.current?.active&&inspectEngine?.handlePointerDown(e.clientX,e.clientY,e.button))return;tap.down(e.pointerId,e.clientX,e.clientY,e.pointerType==='touch'?12:5);};
  const move=(e:PointerEvent)=>{tap.move(e.pointerId,e.clientX,e.clientY);if(detailInspectRef.current?.active&&inspectEngine){hover.hidden=true;inspectEngine.handlePointerMove(e.clientX,e.clientY,e.buttons);return;}if(e.buttons||amount<.5||e.pointerType==='touch'){hover.hidden=true;return;}const rect=el.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top,index=findTarget(x,y,12);hover.hidden=index<0;renderer.domElement.style.cursor=index<0?'grab':'pointer';if(index>=0){hover.textContent=labelForPart.current(atlas.parts[index]);hover.style.left=`${Math.max(8,Math.min(x+14,el.clientWidth-260))}px`;hover.style.top=`${Math.max(8,Math.min(y+18,el.clientHeight-55))}px`;}};
  const cancel=(e:PointerEvent)=>tap.cancel(e.pointerId);
  const up=(e:PointerEvent)=>{
   if(e.pointerType==='mouse'&&e.button!==0){tap.cancel(e.pointerId);return;}
   const validTap=tap.up(e.pointerId,e.clientX,e.clientY);if(detailInspectRef.current?.active&&inspectEngine){inspectEngine.handlePointerUp(e.clientX,e.clientY,validTap);return;}if(!validTap)return;const rect=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);raycaster.setFromCamera(pointer,camera);
   let nearest=Infinity,found=-1;const hasSolid=atlas.parts.some((p,i)=>p.system!=='integumentary'&&data[i*4+3]>.5);
   const sNow=latest.current;
   if(sNow.xray&&!sNow.isolate&&sNow.selected.length>0&&!peelModeRef.current){
    const selectedSet=new Set(sNow.selected);
    let selNearest=Infinity,selFound=-1;
    pickers.forEach((mesh,i)=>{if(!mesh||data[i*4+3]<.5||!selectedSet.has(atlas.parts[i].id))return;worldBox.copy(bounds[i]).translate(mesh.position);if(!raycaster.ray.intersectBox(worldBox,hitPoint))return;const hits=raycaster.intersectObject(mesh,false);const hit=firstUnclippedHit(hits,activeClipPlane);if(hit&&hit.distance<selNearest){selNearest=hit.distance;selFound=i;}});
    found=selFound;
   }
   if(found<0){
    pickers.forEach((mesh,i)=>{if(!mesh||data[i*4+3]<.5||(hasSolid&&atlas.parts[i].system==='integumentary'))return;worldBox.copy(bounds[i]).translate(mesh.position);if(!raycaster.ray.intersectBox(worldBox,hitPoint))return;const hits=raycaster.intersectObject(mesh,false);const hit=firstUnclippedHit(hits,activeClipPlane);if(hit&&hit.distance<nearest){nearest=hit.distance;found=i;}});
   }
   if(found<0&&amount>.45)found=findTarget(e.clientX-rect.left,e.clientY-rect.top,e.pointerType==='touch'?24:16);
   if(found>=0){
    hover.hidden=true;
    const tapTime=Number.isFinite(e.timeStamp)&&e.timeStamp>0?e.timeStamp:performance.now();
    const canSmoothFocus=!peelModeRef.current&&!ospeActiveRef.current&&!detailInspectRef.current?.active&&amount<.05;
    if(canSmoothFocus&&lastTap.time>0&&tapTime-lastTap.time<=450&&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<=32){
     const targetBox=bounds[found].clone().translate(new T.Vector3(data[found*4],data[found*4+1],data[found*4+2]));
     const endTarget=targetBox.getCenter(new T.Vector3());
     const partSize=targetBox.getSize(new T.Vector3());
     const maxDim=Math.max(partSize.x,partSize.y,partSize.z,.02);
     const curDist=camera.position.distanceTo(controls.target);
     const idealDist=T.MathUtils.clamp(maxDim*4.5,.24,1.35);
     const targetDist=curDist>idealDist*.95?idealDist:Math.max(.18,curDist*.78);
     const endPos=endTarget.clone().addScaledVector(cameraDirection,targetDist);
     cameraGlide={startPos:camera.position.clone(),endPos,startTarget:controls.target.clone(),endTarget,elapsed:0,duration:motionPreference.matches?0:.34};
     renderer.domElement.dataset.doubleTapFocus=atlas.parts[found].id;
     lastTap.time=0;
    }else{
     lastTap={time:tapTime,x:e.clientX,y:e.clientY,partIndex:found};
    }
    select.current(atlas.parts[found].id);
   }
  };
  renderer.domElement.addEventListener('pointerdown',down);renderer.domElement.addEventListener('pointermove',move);renderer.domElement.addEventListener('pointerup',up);renderer.domElement.addEventListener('pointercancel',cancel);
  const isKeyboardShortcutBlocked=(target:EventTarget|null,allowFocusedButton:boolean)=>{
   if(!(target instanceof Element))return false;
   if(target instanceof HTMLInputElement||target instanceof HTMLTextAreaElement||target instanceof HTMLSelectElement)return true;
   if(target instanceof HTMLElement&&target.isContentEditable)return true;
   if(target.closest('[contenteditable="true"],[role="combobox"],[role="textbox"],[role="listbox"],[role="slider"]'))return true;
   if(!allowFocusedButton){const interactive=target.closest('button,a[href],summary');if(interactive){try{if(interactive.matches(':focus-visible'))return true;}catch{return true;}}}
   return false;
  };
  const releaseSpacePan=()=>{if(!spacePanActive)return;spacePanActive=false;applyNavigationControls();temporaryPanChange.current?.(false);dirty=true;};
  const onWindowKeyDown=(e:KeyboardEvent)=>{
   if(disableKeyboardRef.current)return;
   if(e.altKey||e.ctrlKey||e.metaKey)return;
   if(e.code==='Space'||e.key===' '){
    if(isKeyboardShortcutBlocked(e.target,false))return;
    e.preventDefault();
    if(!spacePanActive){spacePanActive=true;applyNavigationControls();temporaryPanChange.current?.(true);dirty=true;}
    return;
   }
   let dx=0,dy=0;
   if(e.key==='ArrowUp')dy=1;
   else if(e.key==='ArrowDown')dy=-1;
   else if(e.key==='ArrowLeft')dx=-1;
   else if(e.key==='ArrowRight')dx=1;
   else return;
   if(isKeyboardShortcutBlocked(e.target,true))return;
   e.preventDefault();
   if(panCameraScreenSpace(camera,controls,dx,dy,currentPanBounds()))dirty=true;
  };
  const onWindowKeyUp=(e:KeyboardEvent)=>{if(e.code==='Space'||e.key===' ')releaseSpacePan();};
  const onVisibilityChange=()=>{if(document.hidden)releaseSpacePan();};
  window.addEventListener('keydown',onWindowKeyDown);window.addEventListener('keyup',onWindowKeyUp);window.addEventListener('blur',releaseSpacePan);document.addEventListener('visibilitychange',onVisibilityChange);
  const clock=new T.Clock();let lastExtent=-1;
  const animate=()=>{
   if(disposed)return;frame=requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.05),s=latest.current;
   const changed=lastState?.visible!==s.visible||lastState?.selected!==s.selected||lastState?.individualSelection!==s.individualSelection||lastState?.manuallyHidden!==s.manuallyHidden||lastState?.isolate!==s.isolate||lastState?.xray!==s.xray||lastState?.activeRegion!==s.activeRegion;
   const manuallyHiddenChanged=lastState?.manuallyHidden!==s.manuallyHidden;
   const moving=Math.abs(amount-s.explode)>.0001;
   if(moving){amount=T.MathUtils.damp(amount,s.explode,8,dt);if(Math.abs(amount-s.explode)<=.0001)amount=s.explode;dirty=true;}
   const xrayActive=Boolean(s.xray&&s.selected.length>0&&!s.isolate&&amount<.05);
   if(changed||moving||lastExtent<0){
    const isVisible=createPartVisibility(s);
    const visibleParts=atlas.parts.filter(isVisible);
    const nextLayoutKey=visibleParts.map(p=>p.id).join(',')+':'+camera.aspect.toFixed(3);
    if(nextLayoutKey!==layoutKey){const layout=createExplosionLayout(visibleParts,camera.aspect);packingWidth=layout.width;packingHeight=layout.height;atlas.parts.forEach((p,i)=>{const cell=layout.cells.get(p.id);offsets[i]=cell?new T.Vector3(cell.x,cell.y+.85,0):centers[i].clone();});layoutKey=nextLayoutKey;if(amount>.05&&!s.isolate&&!manuallyHiddenChanged)fit(Math.max(0,(amount-.3)/.7));}

    xrayModeUniform.value=xrayActive?1:0;
    visibleBounds.makeEmpty();
    atlas.parts.forEach((p,i)=>{
     const c=centers[i],destination=offsets[i];let dx=0,dy=0,dz=0;
     if(amount<=.45){const t=amount/.45;const group=SYSTEMS.findIndex(sys=>sys.id===p.system);const angle=group/SYSTEMS.length*Math.PI*2;dx=Math.sin(angle)*t*.48;dy=(c.y-.85)*t*.28;dz=Math.cos(angle)*t*.48;}
     else {const t=(amount-.45)/.55,group=SYSTEMS.findIndex(sys=>sys.id===p.system),angle=group/SYSTEMS.length*Math.PI*2;dx=T.MathUtils.lerp(Math.sin(angle)*.48,destination.x-c.x,t);dy=T.MathUtils.lerp((c.y-.85)*.28,destination.y-c.y,t);dz=T.MathUtils.lerp(Math.cos(angle)*.48,-c.z,t);}
     const selected=s.selected.includes(p.id);
     const subHighlight=s.isolate&&s.selected.length>1&&s.individualSelection===p.id;
     const partVis=isVisible(p);
     data.set([dx,dy,dz,isVisible(p)?1:0],i*4);selectedData[i*4]=selected&&!s.isolate&&!xrayActive?255:0;selectedData[i*4+1]=subHighlight?255:(xrayActive&&selected?85:0);
     markerPositions.set(partVis?[c.x+dx,c.y+dy,c.z+dz]:[10000,10000,10000],i*3);const mesh=pickers[i];if(mesh){mesh.position.set(dx,dy,dz);mesh.updateMatrix();mesh.updateMatrixWorld(true);}
     if(partVis&&!isFullBodySurfacePart(p)){worldBox.copy(bounds[i]);worldBox.min.x+=dx;worldBox.min.y+=dy;worldBox.min.z+=dz;worldBox.max.x+=dx;worldBox.max.y+=dy;worldBox.max.z+=dz;visibleBounds.union(worldBox);}
    });
    if(visibleBounds.isEmpty())visibleBounds.copy(fullBodyBounds);
    visibleBoundsKey=`${visibleBounds.min.x.toFixed(3)},${visibleBounds.min.y.toFixed(3)},${visibleBounds.min.z.toFixed(3)}:${visibleBounds.max.x.toFixed(3)},${visibleBounds.max.y.toFixed(3)},${visibleBounds.max.z.toFixed(3)}`;
    partTexture.needsUpdate=true;selectionTexture.needsUpdate=true;markerGeometry.attributes.position.needsUpdate=true;lastState=s;lastExtent=amount;dirty=true;
   }
   const presetChanged=s.view!==lastView||s.reset!==lastReset,resetChanged=s.reset!==lastReset;
   if(presetChanged){cameraGlide=null;if(resetChanged)renderer.domElement.dataset.doubleTapFocus='';if(s.view!==null){setViewDirection(s.view);fit(amount);}lastView=s.view;indicatedView=s.view;lastReset=s.reset;}
   const nextFlip180=s.flip180??0;
   if(nextFlip180!==lastFlip180){lastFlip180=nextFlip180;cameraGlide=null;if(amount<=.8){const nextView=flipCamera180(camera,controls,cameraDirection);syncViewIndicator(nextView);dirty=true;}}
    if(moving&&!s.isolate){if(amount>.5)setViewDirection('anterior');else if(s.view!==null)setViewDirection(s.view);fit(Math.max(0,(amount-.3)/.7));}
   const insetKey=s.cameraFrameInset?`${s.cameraFrameInset.top},${s.cameraFrameInset.bottom},${s.cameraFrameInset.left},${s.cameraFrameInset.right}`:'';
   const isolateKey=s.isolate?s.selected.join(',')+':'+s.reset+':'+s.inspectorOpen+':'+camera.aspect+':'+insetKey:'';
   if(isolateKey!==lastIsolate||(s.isolate&&moving)){
    cameraGlide=null;
    if(s.isolate){if(!lastIsolate&&!lastXray)fullBodyCameraState=captureFullBodyCameraState(camera,controls,s.view);const box=new T.Box3();atlas.parts.forEach((p,i)=>{if(s.selected.includes(p.id))box.union(bounds[i].clone().translate(new T.Vector3(data[i*4],data[i*4+1],data[i*4+2])));});
     if(!box.isEmpty()){const center=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3());const maxDim=Math.max(size.x,size.y,size.z,.003),minIsoDist=Math.max(.012,maxDim*1.15);const w=el.clientWidth,h=el.clientHeight,mobile=w<768,landscape=w>h&&h<=600;let left=20,right=w-20,top=mobile?175:110,bottom=h-170;if(s.cameraFrameInset){left=s.cameraFrameInset.left;right=w-s.cameraFrameInset.right;top=s.cameraFrameInset.top;bottom=h-s.cameraFrameInset.bottom;}else if(s.inspectorOpen){if(landscape){right=w-335;top=100;bottom=h-125;}else if(mobile){const sheet=document.querySelector('.detail-sheet')?.getBoundingClientRect(),header=document.querySelector('.identity')?.getBoundingClientRect();top=(header?.bottom??94)+16;bottom=(sheet?.top??h*.58-139)-16;}else{right=w-370;left=w>1100?285:25;}}const availableWidth=Math.max(150,right-left),availableHeight=Math.max(40,bottom-top);camera.setViewOffset(w,h,w/2-(left+right)/2,h/2-(top+bottom)/2,w,h);const distance=Math.max(minIsoDist,Math.max(size.y*h/availableHeight,size.x*w/availableWidth/camera.aspect,size.z)/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2)))*1.35);controls.minDistance=Math.min(.07,Math.max(.004,maxDim*.45));controls.maxDistance=Math.max(40,distance*2);setCameraPose(camera,controls,center,isolatePosition.copy(center).addScaledVector(cameraDirection,distance));dirty=true;}
    }else if(lastIsolate){camera.clearViewOffset();controls.minDistance=.07;if(!xrayActive){if(fullBodyCameraState&&!resetChanged){const restoredView=restoreFullBodyCameraState(camera,controls,cameraDirection,fullBodyCameraState);syncViewIndicator(restoredView);dirty=true;}else if(!presetChanged)fit(amount);fullBodyCameraState=null;}}
    lastIsolate=isolateKey;
   }
   const xrayKey=xrayActive?s.selected.join(',')+':'+s.reset+':'+camera.aspect+':'+insetKey:'';
   if(xrayKey!==lastXray){
    cameraGlide=null;
    if(xrayActive){
     if(!fullBodyCameraState&&!lastXray)fullBodyCameraState=captureFullBodyCameraState(camera,controls,s.view);
     const box=new T.Box3();atlas.parts.forEach((p,i)=>{if(s.selected.includes(p.id))box.union(bounds[i].clone().translate(new T.Vector3(data[i*4],data[i*4+1],data[i*4+2])));});
     if(!box.isEmpty()){
      const center=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3()),maxDim=Math.max(size.x,size.y,size.z,.03),w=el.clientWidth,h=el.clientHeight,mobile=w<768;
      if(s.cameraFrameInset){
       const left=s.cameraFrameInset.left,right=w-s.cameraFrameInset.right,top=s.cameraFrameInset.top,bottom=h-s.cameraFrameInset.bottom;
       const availableWidth=Math.max(140,right-left),availableHeight=Math.max(140,bottom-top);
       camera.setViewOffset(w,h,w/2-(left+right)/2,h/2-(top+bottom)/2,w,h);
       const fitDist=Math.max(size.y*h/availableHeight,size.x*w/availableWidth/camera.aspect,size.z)/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2)))*1.4;
       const distance=Math.max(fitDist,T.MathUtils.clamp(maxDim*5.8,.62,2.15));
       controls.minDistance=.07;
       setCameraPose(camera,controls,center,isolatePosition.copy(center).addScaledVector(cameraDirection,distance));dirty=true;
      }else if(s.selected.length>15){
       const left=w>1100?285:20,right=w-(mobile?16:80),top=mobile?80:90,bottom=h-(mobile?120:140);
       const availW=Math.max(160,right-left),availH=Math.max(140,bottom-top);
       const fitDist=Math.max(size.y*h/availH,size.x*w/availW/camera.aspect,size.z)/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2)))*1.42;
       const distance=T.MathUtils.clamp(fitDist,.65,2.8);
       camera.clearViewOffset();controls.minDistance=.07;
       setCameraPose(camera,controls,center,isolatePosition.copy(center).addScaledVector(cameraDirection,distance));dirty=true;
      }else{
       const distance=T.MathUtils.clamp(maxDim*7.2,.95,2.25)*(mobile?1.15:1);
       camera.clearViewOffset();controls.minDistance=.07;
       setCameraPose(camera,controls,center,isolatePosition.copy(center).addScaledVector(cameraDirection,distance));dirty=true;
      }
     }
    }else if(lastXray&&!s.isolate){
     camera.clearViewOffset();controls.minDistance=.07;
     if(fullBodyCameraState&&!resetChanged&&!s.activeRegion){const restoredView=restoreFullBodyCameraState(camera,controls,cameraDirection,fullBodyCameraState);syncViewIndicator(restoredView);dirty=true;}
     else if(!presetChanged&&!s.activeRegion)fit(amount);
     fullBodyCameraState=null;
    }
    lastXray=xrayKey;
   }
   const nextRegion=s.activeRegion??null;
   if(nextRegion!==lastRegion){
    lastRegion=nextRegion;
    if(nextRegion&&!s.isolate&&!xrayActive){
     const regionBox=new T.Box3();
     atlas.parts.forEach((p,i)=>{if(data[i*4+3]>.5&&!isFullBodySurfacePart(p))regionBox.union(bounds[i].clone().translate(new T.Vector3(data[i*4],data[i*4+1],data[i*4+2])));});
     if(!regionBox.isEmpty()){
      const targetView:View=nextRegion==='back-spine'?'posterior':'three-quarter';
      setViewDirection(targetView);syncViewIndicator(targetView);
      const center=regionBox.getCenter(new T.Vector3()),size=regionBox.getSize(new T.Vector3());
      const w=el.clientWidth,h=el.clientHeight,mobile=w<768,left=w>1100?285:20,right=w-(mobile?16:80),top=mobile?80:90,bottom=h-(mobile?120:140);
      const availW=Math.max(160,right-left),availH=Math.max(140,bottom-top);
      const maxDim=Math.max(size.x,size.y,size.z,.05);
      const distance=Math.max(maxDim*1.25,Math.max(size.y*h/availH,size.x*w/availW/camera.aspect,size.z)/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2)))*1.32);
      camera.clearViewOffset();
      setCameraPose(camera,controls,center,fitPosition.copy(center).addScaledVector(cameraDirection,distance));dirty=true;
     }
    }else if(!nextRegion&&!s.isolate&&!xrayActive&&!resetChanged){
     fit(amount);
    }
   }
    if(s.zoom!==lastZoom){const delta=s.zoom-lastZoom;lastZoom=s.zoom;if(delta!==0){zoomCamera(camera,controls,Math.pow(.85,delta));dirty=true;}}
    if(s.focus!==lastFocus){lastFocus=s.focus;if(s.selected.length){const selectedBounds=new T.Box3();atlas.parts.forEach((p,i)=>{if(s.selected.includes(p.id))selectedBounds.union(bounds[i].clone().translate(new T.Vector3(data[i*4],data[i*4+1],data[i*4+2])));});if(!selectedBounds.isEmpty()){focusCameraOn(camera,controls,selectedBounds.getCenter(new T.Vector3()));dirty=true;}}}
   const di=detailInspectRef.current;
   const inspectActive=Boolean(di?.active&&di.data);
   if(inspectActive&&di?.data){
    chunkMeshesList.forEach(m=>{if(m.visible)m.visible=false;});
    ghostMeshesList.forEach(m=>{if(m.visible)m.visible=false;});
    const inspectCallbacks:DetailInspectCallbacks={
     onHoverDetail:id=>detailInspectRef.current?.onHoverDetail?.(id),
     onSelectDetail:id=>detailInspectRef.current?.onSelectDetail?.(id),
     onPinsProjected:pins=>detailInspectRef.current?.onPinsProjected?.(pins),
     onStudioBrushCommit:(r,pos,idx)=>detailInspectRef.current?.onStudioBrushCommit?.(r,pos,idx),
     onStudioPinPlace:cap=>detailInspectRef.current?.onStudioPinPlace?.(cap),
     onHandleReady:h=>detailInspectRef.current?.onHandleReady?.(h),
     onHighLodLoadingChange:loading=>detailInspectRef.current?.onHighLodLoadingChange?.(loading),
    };
    if(!inspectEngine&&!inspectEngineLoading){
     inspectEngineLoading=true;
     void import('./pro-inspect/engine').then(({DetailInspectEngine:EngineClass})=>{
      inspectEngineLoading=false;
      if(disposed)return;
      inspectEngine=new EngineClass({
       scene,camera,controls,renderer,atlas,
       getPartGeometry:idx=>pickers[idx]?.geometry,
       onDirty:()=>{dirty=true;},
       callbacks:inspectCallbacks,
      });
      lastInspectSession='';
      dirty=true;
     }).catch(()=>{inspectEngineLoading=false;});
    }else if(inspectEngine){
     inspectEngine.setCallbacks(inspectCallbacks);
     const readyPartCount=di.partIds.filter(pid=>{const idx=partIndexById.get(pid);return idx!==undefined&&Boolean(pickers[idx]);}).length;
     const sessionSig=`${di.sessionKey}:${readyPartCount}`;
     const allReady=readyPartCount>0;
     if(sessionSig!==lastInspectSession&&allReady){
      lastInspectSession=sessionSig;
      lastInspectMetadata=di.metadataKey;
      lastInspectSelected=di.selectedDetailId;
      lastInspectFocusSeq=di.focusSeq;
      lastInspectLayersKey=JSON.stringify(di.layers);
      lastInspectStudioKey=JSON.stringify(di.studioTool);
      inspectEngine.activate({
       sessionKey:di.sessionKey,
       conceptId:di.conceptId,
       partIds:di.partIds,
       data:di.data,
       studioMode:di.studioMode,
       layers:di.layers,
       selectedDetailId:di.selectedDetailId,
       detailLabels:di.detailLabels,
       theme:getStudioTheme(themeRef.current),
      });
      if(di.studioMode)inspectEngine.setStudioTool(di.studioTool);
     }else if(lastInspectSession!==''){
      if(di.metadataKey!==lastInspectMetadata){lastInspectMetadata=di.metadataKey;inspectEngine.updateDetailMetadata(di.data,di.detailLabels);}
      const lKey=JSON.stringify(di.layers);
      if(lKey!==lastInspectLayersKey){lastInspectLayersKey=lKey;inspectEngine.setLayers(di.layers);}
      const sKey=JSON.stringify(di.studioTool);
      if(sKey!==lastInspectStudioKey){lastInspectStudioKey=sKey;inspectEngine.setStudioTool(di.studioTool);}
      if(di.selectedDetailId!==lastInspectSelected||di.focusSeq!==lastInspectFocusSeq){
       const shouldFocus=di.focusSeq!==lastInspectFocusSeq;
       lastInspectSelected=di.selectedDetailId;
       lastInspectFocusSeq=di.focusSeq;
       inspectEngine.setSelectedDetail(di.selectedDetailId,shouldFocus);
      }
     }
     inspectEngine.tick(dt);
    }
   }else if(lastInspectSession!==''||chunkMeshesList.some(m=>!m.visible)){
    lastInspectSession='';lastInspectMetadata='';lastInspectSelected=null;lastInspectLayersKey='';lastInspectStudioKey='';
    inspectEngine?.dispose();
    applySceneTheme(themeRef.current,false);
    chunkMeshesList.forEach(m=>{if(!m.visible)m.visible=true;});
    lastState=null;dirty=true;
   }
   const effectiveClip=!inspectActive&&!ospeActiveRef.current&&s.clip&&s.clip.axis!=='off'?s.clip:null;
   const nextClipKey=effectiveClip?`${effectiveClip.axis}:${effectiveClip.position.toFixed(4)}:${effectiveClip.flip?1:0}:${visibleBoundsKey}`:'off';
   if(nextClipKey!==lastClipKey){
    lastClipKey=nextClipKey;
    if(effectiveClip){
     activeClipPlane=computeClippingPlane(effectiveClip,visibleBounds,clipPlane);
     if(activeClipPlane){
      renderer.clippingPlanes=[activeClipPlane];
      clipActiveUniform.value=1;
     }else{
      renderer.clippingPlanes=[];
      clipActiveUniform.value=0;
     }
    }else{
     activeClipPlane=null;
     if(renderer.clippingPlanes.length)renderer.clippingPlanes=[];
     clipActiveUniform.value=0;
    }
    dirty=true;
   }
   if(cameraGlide){
    cameraGlide.elapsed+=dt;
    const u=cameraGlide.duration<=0?1:Math.min(1,cameraGlide.elapsed/cameraGlide.duration);
    const eased=1-Math.pow(1-u,3);
    const gTarget=cameraGlide.startTarget.clone().lerp(cameraGlide.endTarget,eased);
    const gPos=cameraGlide.startPos.clone().lerp(cameraGlide.endPos,eased);
    setCameraPose(camera,controls,gTarget,gPos);
    dirty=true;
    if(u>=1)cameraGlide=null;
   }
   const showGhost=xrayActive&&!inspectActive;
   ghostMeshesList.forEach(m=>{if(m.visible!==showGhost)m.visible=showGhost;});
   renderer.domElement.dataset.peelMode=peelModeRef.current?'true':'false';
   renderer.domElement.dataset.clipAxis=effectiveClip?effectiveClip.axis:'off';
   applyNavigationControls();ground.visible=platform.visible=ring.visible=innerRing.visible=amount<.5&&!s.isolate&&!inspectActive&&!activeClipPlane;markers.visible=amount>.75&&!inspectActive;controls.autoRotate=s.rotate&&!s.isolate&&!xrayActive&&amount<.4&&!inspectActive;controls.autoRotateSpeed=.65;
   const nowMs=performance.now();
   if(controls.autoRotate||controlsDragging||(dampingSettleAt>0&&nowMs<dampingSettleAt)){
    if(controls.update()||controls.autoRotate)dirty=true;
   }else if(dampingSettleAt>0){
    const prevDamp=controls.enableDamping;
    controls.enableDamping=false;controls.update();controls.enableDamping=prevDamp;
    dampingSettleAt=0;
   }
   if(dirty){renderer.render(scene,camera);targets=[];if(amount>.45){const hasSolid=atlas.parts.some((p,i)=>p.system!=='integumentary'&&data[i*4+3]>.5);atlas.parts.forEach((p,i)=>{if(!pickers[i]||data[i*4+3]<.5||(hasSolid&&p.system==='integumentary'))return;let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;for(let corner=0;corner<8;corner++){projected.set(p.bounds[(corner&1)?1:0][0]+data[i*4],p.bounds[(corner&2)?1:0][1]+data[i*4+1],p.bounds[(corner&4)?1:0][2]+data[i*4+2]).project(camera);const x=(projected.x+1)*el.clientWidth/2,y=(1-projected.y)*el.clientHeight/2;left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}projected.copy(centers[i]).add(new T.Vector3(data[i*4],data[i*4+1],data[i*4+2])).project(camera);if(projected.z< -1||projected.z>1)return;targets.push({index:i,x:(projected.x+1)*el.clientWidth/2,y:(1-projected.y)*el.clientHeight/2,left,right,top,bottom});});}dirty=false;}

  };animate();
  const contextLost=(e:Event)=>{e.preventDefault();reportError.current('contextLost');};renderer.domElement.addEventListener('webglcontextlost',contextLost);
   return()=>{disposed=true;applyThemeRef.current=()=>{};inspectEngine?.dispose();inspectEngine=null;temporaryPanChange.current?.(false);retryChunk.current=()=>{};abort.abort();cancelAnimationFrame(frame);observer.disconnect();motionPreference.removeEventListener('change',updateMotionPreference);window.removeEventListener('keydown',onWindowKeyDown);window.removeEventListener('keyup',onWindowKeyUp);window.removeEventListener('blur',releaseSpacePan);document.removeEventListener('visibilitychange',onVisibilityChange);renderer.domElement.removeEventListener('contextmenu',preventContextMenu);renderer.domElement.removeEventListener('pointerdown',down);renderer.domElement.removeEventListener('pointermove',move);renderer.domElement.removeEventListener('pointerup',up);renderer.domElement.removeEventListener('pointercancel',cancel);renderer.domElement.removeEventListener('webglcontextlost',contextLost);controls.dispose();geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());scene.traverse(o=>{if(o instanceof T.Mesh&&!geometries.includes(o.geometry)){o.geometry.dispose();const ms=Array.isArray(o.material)?o.material:[o.material];ms.forEach(m=>m.dispose());}});groundAlphaMap.dispose();env.dispose();partTexture.dispose();selectionTexture.dispose();fiberAxisTexture.dispose();fiberOriginTexture.dispose();fiberWideTexture.dispose();markerGeometry.dispose();markerMaterial.dispose();hover.remove();renderer.dispose();renderer.domElement.remove();};
 },[atlas]);
 useEffect(()=>{applyThemeRef.current(theme);},[theme]);
 useEffect(()=>{const canvas=host.current?.querySelector('canvas');if(canvas)canvas.setAttribute('aria-label',ariaLabel);},[ariaLabel]);
 return <div className="scene" ref={host}/>;
}
