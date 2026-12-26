import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PerspectiveCamera,Box3,Vector3} from 'three';
import {createExplosionLayout} from '../app/explosion-layout.ts';
import {cameraOrientationForDirection,captureFullBodyCameraState,clampCameraTarget,computePanTargetBounds,flipCamera180,focusCameraOn,panCameraScreenSpace,presetViewForDirection,resolveControlsMode,restoreFullBodyCameraState,setCameraPose,setPresetCameraDirection,zoomCamera} from '../app/camera-state.ts';
import {computeClippingPlane,firstUnclippedHit} from '../app/clipping.ts';
import {buildHighYieldDeckIndex,HIGH_YIELD_DECK_IDS} from '../app/high-yield-decks.ts';
import {buildAnatomyReportText,deleteStudyNote,hasStudyNote,readStudyNotes,setStudyNote,STUDY_NOTES_STORAGE_KEY,writeStudyNotes} from '../app/study-notes.ts';
import {PointerTap} from '../app/pointer-tap.ts';
import {nextModelChunk} from '../app/model-download.ts';
import {createPartVisibility} from '../app/anatomy.ts';
import {buildAtlasRegionIndex, classifyPartRegion, REGION_IDS} from '../app/regions.ts';
import {
  arePartsLoaded,
  buildOspeCatalog,
  cleanStructuredFactText,
  clearOspeMistake,
  createMulberry32,
  generateOspeQuestions,
  generateSpotterQuestions,
  generateTheoryQuestions,
  OSPE_MISTAKES_STORAGE_KEY,
  readOspeMistakes,
  recordOspeMistake,
  resolveOspeOptionLabel,
  selectSpatialDistractors,
  stepOspeTimer,
  writeOspeMistakes,
} from '../app/ospe/engine.ts';
import {
  buildChallengePayloadFromConfig,
  createOspeChallengeHash,
  createOspeChallengeUrl,
  isShareableOspeSource,
  parseOspeChallengeHash,
} from '../app/ospe/challenge-link.ts';
import {resolveModelAssetUrl} from '../app/asset-url.ts';
import {
  activateProLicenseKey,
  BETA_PRO_KEYS,
  createOfflineProKey,
  deactivateProLicense,
  isOspeConfigProOnly,
  PRO_LICENSE_STORAGE_KEY,
  readStoredProLicense,
  validateOfflineProKey,
} from '../app/pro-inspect/pro-access.ts';
import {atlasTools} from '../app/agent-tools.ts';
import {createSearchMatcher} from '../app/search-normalization.ts';
import {addSavedAnatomy,readSavedAnatomy,removeSavedAnatomy,savedAnatomyKey,validateSavedAnatomy,writeSavedAnatomy} from '../app/saved-anatomy.ts';
import {createShareHash,createShareUrl,parseShareHash,shareViewForState} from '../app/share-link.ts';
import {DEFAULT_THEME_ID,STUDIO_THEMES,STUDIO_THEME_IDS,THEME_STORAGE_KEY,applyThemeToDocument,getStudioTheme,isStudioThemeId,persistTheme,readStoredTheme,readThemeFromSearch,resolveInitialTheme} from '../app/theme.ts';

const pageSource=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
const sceneSource=await readFile(new URL('../app/scene.tsx',import.meta.url),'utf8');
const globalsCssSource=await readFile(new URL('../app/globals.css',import.meta.url),'utf8');
const proInspectCssSource=await readFile(new URL('../app/pro-inspect/pro-inspect.css',import.meta.url),'utf8');
const engineSource=await readFile(new URL('../app/pro-inspect/engine.ts',import.meta.url),'utf8');
const indexHtmlSource=await readFile(new URL('../web/index.html',import.meta.url),'utf8');
const packageJson=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
assert.match(globalsCssSource,/\.studio-header\{z-index:40\}/,'header must sit above right camera rail');
assert.match(globalsCssSource,/\.orientation-indicator\{pointer-events:none;user-select:none\}/,'orientation indicator must never intercept clicks');
assert.match(globalsCssSource,/top:88px;bottom:52px;margin-block:auto;height:fit-content;max-height:calc\(100dvh - 140px\);transform:none;overflow-y:auto;scrollbar-width:none;z-index:35/,'desktop camera rail must stay inside header/footer vertical safe-zone');
assert.match(globalsCssSource,/@media\(min-width:768px\) and \(max-height:760px\) and \(min-height:601px\)/,'compact laptop heights must scale down the camera rail');
assert.match(globalsCssSource,/\.search-panel,\.saved-panel\{right:95px;top:94px;z-index:38\}/,'Saved and Search panels must clear the right camera rail');
assert.match(globalsCssSource,/\.studio \.view-controls\{top:auto;bottom:auto;margin-block:0;height:auto;max-height:none;overflow:visible;z-index:35\}/,'mobile camera menu dropdown must not be clipped');
assert.match(globalsCssSource,/\.saved-structure-remove,\.share-notice \.share-notice-close,\.panel-heading \.icon-button,\.panel-heading \.mobile-only\{min-width:44px;min-height:44px;width:44px;height:44px\}/,'mobile touch buttons must enforce 44px minimum target size');
assert.equal(packageJson.scripts?.preview,'vite preview','package.json must include preview script');
assert.match(sceneSource,/controls\.enablePan=true;\s*controls\.screenSpacePanning=true;/,'OrbitControls must enable screen-space panning at all times');
assert.match(sceneSource,/controls\.mouseButtons\.MIDDLE=T\.MOUSE\.PAN;\s*controls\.mouseButtons\.RIGHT=T\.MOUSE\.PAN;/,'middle and right mouse buttons must pan');
assert.match(sceneSource,/controls\.touches\.TWO=T\.TOUCH\.DOLLY_PAN;/,'two-finger touch must dolly and pan');
assert.match(sceneSource,/addEventListener\('contextmenu',preventContextMenu\)/,'canvas must prevent browser contextmenu on right-drag');
assert.match(sceneSource,/e\.pointerType==='mouse'&&e\.button!==0\)\{tap\.cancel\(e\.pointerId\);return;\}/,'non-primary mouse buttons must never trigger part picking');
assert.match(sceneSource,/e\.code==='Space'\|\|e\.key===' '/,'Space key must temporarily toggle pan mode');
assert.match(sceneSource,/ArrowUp[\s\S]*ArrowDown[\s\S]*ArrowLeft[\s\S]*ArrowRight/,'arrow keys must pan the camera');
assert.match(sceneSource,/isKeyboardShortcutBlocked/,'keyboard pan shortcuts must ignore focused inputs');
assert.match(pageSource,/camera\.modeOrbit/,'UI must expose bilingual Orbit label');
assert.match(pageSource,/camera\.modePan/,'UI must expose bilingual Pan label');
const chunkStateHandler=pageSource.match(/onChunkState=\{\(loaded, failed\) => \{([\s\S]*?)\n\s*\}\}/)?.[1];
assert.ok(chunkStateHandler,'the scene chunk-state handler must remain available');
assert.match(chunkStateHandler,/setProgress\(value\)/,'chunk progress must continue to update');
assert.doesNotMatch(chunkStateHandler,/setError\(\s*['"]['"]\s*\)/,'successful chunk loading must not clear an unresolved renderer error');
assert.match(pageSource,/onError=\{code => setError\(translate\(/,'renderer errors must continue to use the localized shared error state');
assert.match(pageSource,/chosen\.elements\.flatMap/,'member browsing must use the selected Concept.elements list');
assert.match(pageSource,/searchNames: \[englishName, part\.name, vietnameseName\]/,'member filtering must include English and Vietnamese labels');
assert.match(pageSource,/filteredMemberRows\.slice\(0, memberBrowse\.visibleCount\)/,'member browsing must render a limited list extent');
assert.match(pageSource,/selected: \[id\]/,'opening a member must select only that individual part');
assert.match(pageSource,/setMemberBrowse\(\{query: context\.query, visibleCount: context\.visibleCount\}\)/,'returning must restore the filter and displayed list extent');
assert.match(pageSource,/scrollTop: detailScroll\.current\?\.scrollTop/,'member selection must capture the parent list scroll position');
assert.match(pageSource,/detailScroll\.current\.scrollTop = context\.scrollTop/,'returning to a concept must restore the list scroll position');
assert.match(pageSource,/aria-label=\{t\('controls\.toggleSystem', \{system: displaySystemName\(item\)\}\)\}/,'system toggles must have distinct localized accessible names');
assert.match(pageSource,/state\.individualSelection === selected\?\.id/,'the individual hide action must not appear for concept selections');
assert.match(pageSource,/manuallyHidden: \[\.\.\.current\.manuallyHidden, id\]/,'manual hides must be appended in action order');
assert.match(pageSource,/current\.manuallyHidden\.slice\(0, -1\)/,'undo must restore manual hides in reverse order');
assert.match(pageSource,/const parentContext = memberReturnContext/,'hiding a browsed member must retain its parent-concept return context');
assert.match(pageSource,/selected: parentContext\?\.concept\.elements \?\? \[\]/,'hiding a browsed member must return to its parent concept');
assert.match(pageSource,/setMemberBrowse\(\{query: parentContext\.query, visibleCount: parentContext\.visibleCount\}\)/,'hiding a browsed member must preserve the parent filter and list extent');
assert.match(pageSource,/detailScroll\.current\.scrollTop = parentContext\.scrollTop/,'hiding a browsed member must restore the parent list position');
assert.match(pageSource,/readSavedAnatomy\(loadedAtlas\)/,'saved anatomy must be loaded and manifest-validated before the scene mounts');
assert.match(pageSource,/writeSavedAnatomy\(savedStructures\)/,'saved anatomy changes must persist through the safe storage helper');
assert.match(pageSource,/resolveConceptName\(concept, language, TERMINOLOGY_OVERLAY, TERMINOLOGY_SOURCES\)/,'saved anatomy names must follow the current interface language');
assert.match(pageSource,/openSavedStructure\(entry\)/,'saved anatomy must reopen through the existing selection handlers');
assert.match(pageSource,/createShareUrl\(window\.location\.href, chosen\.id/,'share links must use the current anatomy IDs and URL');
assert.match(pageSource,/parseShareHash\(window\.location\.hash, loadedAtlas\)/,'shared links must be validated against the fetched manifest');
assert.match(pageSource,/setState\(\{\.\.\.initial, selected: shared\.part \? \[shared\.part\.id\] : shared\.concept\.elements/,'shared selection state must be applied before the scene starts loading chunks');
assert.match(pageSource,/parts\.filter\(createPartVisibility\(state\)\)/,'visible-piece counts must use the shared effective visibility rule');
assert.match(sceneSource,/const visibleParts=atlas\.parts\.filter\(isVisible\)/,'exploded layout must use the shared effective visibility rule');
assert.match(sceneSource,/data\.set\(\[dx,dy,dz,isVisible\(p\)\?1:0\]/,'rendering and picking must use the shared effective visibility rule');
assert.match(pageSource,/camera\.zoomIn/,'camera zoom controls must be exposed in the UI');
assert.match(pageSource,/camera\.zoomOut/,'camera zoom controls must include zoom out');
assert.match(pageSource,/camera\.focusSelection/,'camera focus control must be exposed in the UI');
assert.match(sceneSource,/focusCameraOn\(camera,controls,selectedBounds\.getCenter/,'focus must recenter the current selection through the existing camera');
assert.match(sceneSource,/zoomCamera\(camera,controls,Math\.pow\(\.85,delta\)\)/,'zoom controls must update the existing camera distance');
assert.match(sceneSource,/prefers-reduced-motion: reduce/,'camera damping must respect reduced-motion preferences');
assert.equal(createSearchMatcher('than trai')('Thận trái'),true,'member search should tolerate missing Vietnamese diacritics');
assert.equal(createSearchMatcher('left anterior cusp')('Left anterior cusp of pulmonary valve'),true,'member search should match English names');
assert.equal(createSearchMatcher('liver')('Thận trái'),false,'member search should exclude unrelated names');

for (const file of ['atlas.json']) {
  const atlas=JSON.parse(await readFile(new URL(`../public/models/${file}`,import.meta.url)));
  const chunkByPartId=new Map(atlas.parts.map(part=>[part.id,part.chunk]));
  const heart=atlas.concepts.find(concept=>concept.id==='FMA7088');
  assert.equal(heart?.elements.length,83);
  assert.equal(atlas.parts.length,2455);
  assert.equal(atlas.concepts.length,3686);
  assert.equal(atlas.concepts.filter(concept=>concept.elements.length>50).length,113);
  assert.equal(Math.max(...atlas.concepts.map(concept=>concept.elements.length)),atlas.parts.length,'the atlas contains a concept with every modeled part');
  const heartParts=heart.elements.map(id=>atlas.parts.find(part=>part.id===id));
  const hiddenHeartPart=heartParts[0],visibleHeartPeer=heartParts[1];
  const visibilityState={explode:0,visible:[...new Set(heartParts.map(part=>part.system))],selected:[],individualSelection:hiddenHeartPart.id,manuallyHidden:[hiddenHeartPart.id],isolate:false,view:'three-quarter',rotate:false,reset:0,zoom:0,focus:0};
  let isVisible=createPartVisibility(visibilityState);
  assert.equal(isVisible(hiddenHeartPart),false,'manual hide must suppress only the hidden member of a multi-part concept');
  assert.equal(isVisible(visibleHeartPeer),true,'other members of the same concept must remain visible');
  const selectedDisabledSystem={...hiddenHeartPart,id:'selected-disabled-system',system:'integumentary'};
  assert.equal(createPartVisibility({...visibilityState,selected:[selectedDisabledSystem.id]})(selectedDisabledSystem),true,'individual selection must continue to override a disabled body system');
  assert.equal(createPartVisibility({...visibilityState,selected:[hiddenHeartPart.id]})(hiddenHeartPart),false,'normal selection must not undo a manual hide');
  assert.equal(createPartVisibility({...visibilityState,selected:[hiddenHeartPart.id],isolate:true})(hiddenHeartPart),true,'isolation must reveal a previously hidden selected part');
  const visibleHeartParts=heartParts.filter(isVisible);
  assert.equal(visibleHeartParts.length,heartParts.length-1,'visible-part counts must exclude each manual hide');
  const explodedHeart=createExplosionLayout(visibleHeartParts);
  assert.equal(explodedHeart.cells.has(hiddenHeartPart.id),false,'hidden parts must be omitted from the exploded layout');
  assert.equal(explodedHeart.cells.has(visibleHeartPeer.id),true,'visible concept peers must remain in the exploded layout');
  assert.equal(nextModelChunk([...atlas.chunks.keys()],heart.elements,chunkByPartId),8);
  assert.equal(nextModelChunk([...atlas.chunks.keys()].filter(chunk=>chunk!==8),heart.elements,chunkByPartId),9);
  const conceptHash=createShareHash(heart.id,undefined,'posterior',false);
  const conceptShare=parseShareHash(conceptHash,atlas);
  assert.equal(conceptShare.status,'valid');
  assert.equal(conceptShare.status==='valid'&&conceptShare.concept.id,heart.id);
  assert.equal(conceptShare.status==='valid'&&conceptShare.part,null);
  assert.equal(conceptShare.status==='valid'&&conceptShare.view,'posterior');
  assert.equal(conceptShare.status==='valid'&&conceptShare.isolate,false);
  if(conceptShare.status==='valid')assert.equal(nextModelChunk([...atlas.chunks.keys()],conceptShare.concept.elements,chunkByPartId),8,'shared concepts must prioritize their own geometry chunks');
  const individualPart=heartParts.find(part=>part&&atlas.concepts.some(concept=>concept.id===part.conceptId&&concept.elements.includes(part.id)));
  assert.ok(individualPart,'the atlas must map a heart member to a selectable individual concept');
  const individualHash=createShareHash(individualPart.conceptId,individualPart.id,'right-lateral',true);
  const individualShare=parseShareHash(individualHash,atlas);
  assert.equal(individualShare.status,'valid');
  assert.equal(individualShare.status==='valid'&&individualShare.part?.id,individualPart.id);
  assert.equal(individualShare.status==='valid'&&individualShare.view,'right-lateral');
  assert.equal(individualShare.status==='valid'&&individualShare.isolate,true);
  if(individualShare.status==='valid')assert.equal(nextModelChunk([...atlas.chunks.keys()],[individualShare.part.id],chunkByPartId),individualPart.chunk,'shared parts must prioritize the selected part geometry');
  assert.equal(parseShareHash('',atlas).status,'none','ordinary startup without a share hash must remain unchanged');
  assert.equal(parseShareHash('#ha=2&c=FMA7088&view=anterior&i=0',atlas).status,'invalid','unsupported share versions must be rejected');
  assert.equal(parseShareHash('#ha=1&c=FMA7088&view=anterior',atlas).status,'invalid','incomplete share payloads must be rejected');
  assert.equal(parseShareHash('#ha=1&ha=1&c=FMA7088&view=anterior&i=0',atlas).status,'invalid','duplicate share parameters must be rejected');
  assert.equal(parseShareHash('#ha=1&c=TEST_ONLY_UNKNOWN_CONCEPT&view=anterior&i=0',atlas).status,'unavailable','unknown concepts must be reported as unavailable');
  assert.equal(parseShareHash(createShareHash(heart.id,'TEST_ONLY_UNKNOWN_PART','anterior',false),atlas).status,'unavailable','unknown parts must be reported as unavailable');
  assert.equal(parseShareHash(createShareHash(heart.id,individualPart.id,'anterior',false),atlas).status,'unavailable','a part cannot be shared under a different concept');
  assert.equal(shareViewForState(null),'three-quarter','free camera angles must fall back to three-quarter');
  assert.equal(shareViewForState('front'),'three-quarter','legacy camera labels must use the documented preset fallback');
  const fullUrl=createShareUrl('https://atlas.example/view?mode=3d#old',heart.id,undefined,'anterior',true);
  assert.match(fullUrl,/\?mode=3d#ha=1&c=FMA7088&view=anterior&i=1/,'share links must preserve the app route and replace the old hash');
  assert.doesNotMatch(fullUrl,/language|lang=/i,'share links must not include the interface language');

  const conceptEntry={conceptId:heart.id},partEntry={conceptId:individualPart.conceptId,partId:individualPart.id};
  const deduplicated=validateSavedAnatomy([conceptEntry,conceptEntry,partEntry,partEntry,{conceptId:'TEST_ONLY_UNKNOWN_CONCEPT'}],atlas);
  assert.deepEqual(deduplicated,[conceptEntry,partEntry],'saved anatomy must retain valid concept/part entries and remove duplicates or stale IDs');
  assert.equal(addSavedAnatomy([conceptEntry],conceptEntry).length,1,'saving the same structure twice must not create a duplicate');
  assert.equal(removeSavedAnatomy([conceptEntry,partEntry],conceptEntry).length,1,'saved concepts and individual parts must be removable independently');
  assert.notEqual(savedAnatomyKey(conceptEntry),savedAnatomyKey(partEntry),'concept and part saves must have separate keys');
  const storageValues=new Map();
  const testStorage={getItem:key=>storageValues.get(key)??null,setItem:(key,value)=>storageValues.set(key,value)};
  assert.equal(writeSavedAnatomy([conceptEntry,partEntry],testStorage),true);
  assert.deepEqual(readSavedAnatomy(atlas,testStorage),[conceptEntry,partEntry],'saved anatomy must persist and reload through local storage');
  storageValues.set('human-atlas.saved-structures','{malformed');
  assert.deepEqual(readSavedAnatomy(atlas,testStorage),[],'malformed saved data must be ignored');
  storageValues.set('human-atlas.saved-structures',JSON.stringify({version:99,entries:[conceptEntry]}));
  assert.deepEqual(readSavedAnatomy(atlas,testStorage),[],'outdated saved-data formats must be ignored');
  const unavailableStorage={getItem(){throw new Error('TEST_ONLY storage failure');},setItem(){throw new Error('TEST_ONLY storage failure');}};
  assert.deepEqual(readSavedAnatomy(atlas,unavailableStorage),[],'unavailable local storage must not prevent startup');
  assert.equal(writeSavedAnatomy([conceptEntry],unavailableStorage),false,'unavailable local storage must report persistence failure safely');
  const kidneyCenter=id=>{
    const concept=atlas.concepts.find(item=>item.id===id),part=atlas.parts.find(item=>item.conceptId===id);
    assert.ok(concept&&part,`${id} kidney landmark must exist`);
    return new Vector3(...part.bounds[0]).add(new Vector3(...part.bounds[1])).multiplyScalar(.5);
  };
  const leftKidney=kidneyCenter('FMA7205'),rightKidney=kidneyCenter('FMA7204'),target=new Vector3(0,.85,0),anterior=new Vector3(),posterior=new Vector3(),leftLateral=new Vector3(),rightLateral=new Vector3();
  assert.ok(leftKidney.x>rightKidney.x,'the model left kidney must use positive X');
  setPresetCameraDirection(anterior,'anterior');setPresetCameraDirection(posterior,'posterior');setPresetCameraDirection(leftLateral,'left-lateral');setPresetCameraDirection(rightLateral,'right-lateral');
  assert.equal(presetViewForDirection(anterior),'anterior');assert.equal(presetViewForDirection(posterior),'posterior');
  assert.equal(presetViewForDirection(leftLateral),'left-lateral');assert.equal(presetViewForDirection(rightLateral),'right-lateral');
  assert.equal(cameraOrientationForDirection(anterior,1).leftOnScreenRight,true,'anterior view must put model left on screen right');
  assert.equal(cameraOrientationForDirection(posterior,-1).leftOnScreenRight,false,'posterior view must reverse screen-side orientation');
  assert.equal(cameraOrientationForDirection(leftLateral,0).viewingFromLeft,true,'left lateral must face the model left side');
  assert.equal(cameraOrientationForDirection(rightLateral,0).viewingFromRight,true,'right lateral must face the model right side');
  const leftEye=target.clone().addScaledVector(leftLateral,10),rightEye=target.clone().addScaledVector(rightLateral,10);
  assert.ok(leftKidney.distanceTo(leftEye)<rightKidney.distanceTo(leftEye),'left lateral view must place the left kidney nearer');
  assert.ok(rightKidney.distanceTo(rightEye)<leftKidney.distanceTo(rightEye),'right lateral view must place the right kidney nearer');
  const groups=[atlas.parts,...[...new Set(atlas.parts.map(p=>p.system))].map(system=>atlas.parts.filter(p=>p.system===system))];
  for(const group of groups) for(const aspect of [.46,1,1.7]) {
    const layout=createExplosionLayout(group,aspect),cells=[...layout.cells.values()];
    assert.equal(cells.length,group.length);
    for(let i=0;i<cells.length;i++) {
      const a=cells[i];
      assert.ok(Math.abs(a.x)+a.width/2<=layout.width/2+1e-8);
      assert.ok(Math.abs(a.y)+a.height/2<=layout.height/2+1e-8);
      for(let j=i+1;j<cells.length;j++) {
        const b=cells[j];
        assert.ok(Math.abs(a.x-b.x)>=(a.width+b.width)/2-1e-8 || Math.abs(a.y-b.y)>=(a.height+b.height)/2-1e-8,'Exploded pieces overlap');
      }
    }
  }
  let selected=null;
  const [find,inspect]=atlasTools(atlas,c=>{selected=c;});
  const results=find.execute({query:'femur'});
  assert.ok(results.length>0);
  inspect.execute({id:results[0].id});
  const previous=selected;
  assert.throws(()=>inspect.execute({id:'nonexistent-structure'}));
  assert.equal(selected,previous);
  assert.throws(()=>find.execute({query:' '}));
  console.log(`${file}: packing, saved anatomy, share links, progressive chunk priority, and search/inspection contracts passed.`);
}
const tap=new PointerTap();
tap.down(1,10,10,5);assert.equal(tap.up(1,12,11),true);
tap.down(1,10,10,5);tap.move(1,40,10);assert.equal(tap.up(1,10,10),false);
tap.down(1,10,10,12);tap.down(2,20,20,12);assert.equal(tap.up(2,20,20),false);assert.equal(tap.up(1,10,10),false);
tap.down(1,10,10,5);tap.cancel(1);assert.equal(tap.up(1,10,10),false);
tap.down(1,10,10,5);assert.equal(tap.up(1,10,10),true);
assert.equal(createExplosionLayout([]).cells.size,0);
const camera=new PerspectiveCamera(34,1,.005,100),controls={target:new Vector3(0,.8,0),maxDistance:40,enableDamping:true,autoRotate:true,pendingDamping:true,updates:0,update(){assert.equal(this.enableDamping,false);assert.equal(this.autoRotate,false);this.updates++;if(this.pendingDamping){camera.position.x+=10;this.pendingDamping=false;}}},cameraDirection=new Vector3();
camera.position.set(1.4,1.05,3.6);camera.up.set(0,1,0);camera.zoom=1.25;
const saved=captureFullBodyCameraState(camera,controls,'three-quarter');
camera.position.set(-3,2,-4);controls.target.set(1,1,1);controls.maxDistance=90;camera.up.set(0,0,1);camera.zoom=2;
const restoredView=restoreFullBodyCameraState(camera,controls,cameraDirection,saved);
assert.deepEqual(camera.position.toArray(),saved.position.toArray());
assert.deepEqual(controls.target.toArray(),saved.target.toArray());
assert.deepEqual(camera.up.toArray(),saved.up.toArray());
assert.equal(camera.zoom,saved.zoom);assert.equal(controls.maxDistance,saved.maxDistance);assert.equal(controls.updates,2);
assert.equal(controls.enableDamping,true);assert.equal(controls.autoRotate,true);assert.equal(controls.pendingDamping,false);
assert.ok(cameraDirection.distanceTo(saved.position.clone().sub(saved.target).normalize())<1e-12);
assert.equal(restoredView,'three-quarter');
const presetDirection=new Vector3();setPresetCameraDirection(presetDirection,'posterior');
assert.equal(presetViewForDirection(presetDirection),'posterior');
assert.equal(presetViewForDirection(new Vector3(.7,.2,.7)),null);
const commandCamera=new PerspectiveCamera(34,1,.005,100),commandControls={target:new Vector3(0,.85,0),minDistance:.07,maxDistance:40,enableDamping:false,autoRotate:false,update(){}};
commandCamera.position.set(1.4,1.05,3.6);
const originalOffset=commandCamera.position.clone().sub(commandControls.target),selectionCenter=new Vector3(.4,1.2,-.1);
focusCameraOn(commandCamera,commandControls,selectionCenter);
assert.deepEqual(commandControls.target.toArray(),selectionCenter.toArray());
assert.ok(commandCamera.position.clone().sub(commandControls.target).distanceTo(originalOffset)<1e-12,'focus must preserve the current view direction and distance');
const beforeZoom=commandCamera.position.distanceTo(commandControls.target),beforeZoomDirection=commandCamera.position.clone().sub(commandControls.target).normalize();
zoomCamera(commandCamera,commandControls,.85);
assert.ok(Math.abs(commandCamera.position.distanceTo(commandControls.target)-beforeZoom*.85)<1e-10,'zoom in must reduce camera distance');
assert.ok(commandCamera.position.clone().sub(commandControls.target).normalize().distanceTo(beforeZoomDirection)<1e-12,'zoom must preserve the viewing direction');

// Orbit/Pan mode resolution & exploded > 80% preservation
const orbitDefault=resolveControlsMode('orbit',0,false);
assert.equal(orbitDefault.effectiveMode,'orbit');
assert.equal(orbitDefault.forcedByExplode,false);
assert.equal(orbitDefault.enableRotate,true);
assert.equal(orbitDefault.enablePan,true);
assert.equal(orbitDefault.leftAction,'rotate');
assert.equal(orbitDefault.middleAction,'pan');
assert.equal(orbitDefault.rightAction,'pan');
assert.equal(orbitDefault.oneFingerTouch,'rotate');
assert.equal(orbitDefault.twoFingerTouch,'dolly-pan');

const userPan=resolveControlsMode('pan',0,false);
assert.equal(userPan.effectiveMode,'pan');
assert.equal(userPan.enableRotate,true);
assert.equal(userPan.leftAction,'pan');
assert.equal(userPan.oneFingerTouch,'pan');

const spacePan=resolveControlsMode('orbit',0.25,true);
assert.equal(spacePan.effectiveMode,'pan');
assert.equal(spacePan.leftAction,'pan');

const atThreshold=resolveControlsMode('orbit',0.8,false);
assert.equal(atThreshold.forcedByExplode,false);
assert.equal(atThreshold.effectiveMode,'orbit');

const aboveThreshold=resolveControlsMode('orbit',0.81,false);
assert.equal(aboveThreshold.forcedByExplode,true);
assert.equal(aboveThreshold.effectiveMode,'pan');
assert.equal(aboveThreshold.enableRotate,false);
assert.equal(aboveThreshold.leftAction,'pan');
assert.equal(aboveThreshold.oneFingerTouch,'pan');

const backBelowOrbit=resolveControlsMode('orbit',0.75,false);
assert.equal(backBelowOrbit.effectiveMode,'orbit');
assert.equal(backBelowOrbit.leftAction,'rotate');
const backBelowPan=resolveControlsMode('pan',0.75,false);
assert.equal(backBelowPan.effectiveMode,'pan');
assert.equal(backBelowPan.leftAction,'pan');

// Target clamping & bounds expansion during explode
const bodyBounds={min:new Vector3(-0.35,0,-0.15),max:new Vector3(0.35,1.73,0.15)};
const assembledPanBounds=computePanTargetBounds(bodyBounds,0,4,3);
const explodedPanBounds=computePanTargetBounds(bodyBounds,1,4,3);
assert.ok(assembledPanBounds.min.y<0&&assembledPanBounds.max.y>1.73,'assembled bounds must pad head and feet');
assert.ok(explodedPanBounds.max.x>assembledPanBounds.max.x&&explodedPanBounds.min.x<assembledPanBounds.min.x,'exploded bounds must expand horizontally for packed grid');
assert.ok(explodedPanBounds.max.y>assembledPanBounds.max.y&&explodedPanBounds.min.y<assembledPanBounds.min.y,'exploded bounds must expand vertically for packed grid');

const clampCamera=new PerspectiveCamera(34,1,.005,100);
const clampControls={target:new Vector3(0,5,0),minDistance:.07,maxDistance:40,enableDamping:false,autoRotate:false,update(){}};
clampCamera.position.set(0,5.2,2.5);
const clampOffset=clampCamera.position.clone().sub(clampControls.target);
assert.equal(clampCameraTarget(clampCamera,clampControls,assembledPanBounds),true);
assert.equal(clampControls.target.y,assembledPanBounds.max.y);
assert.ok(clampCamera.position.clone().sub(clampControls.target).distanceTo(clampOffset)<1e-12,'clamping must preserve camera offset and zoom distance');
assert.equal(clampCameraTarget(clampCamera,clampControls,assembledPanBounds),false,'already in-bounds target must not be modified');

// Screen-space panning proportionality and clamping
const panCamera=new PerspectiveCamera(34,1,.005,100);
const panControls={target:new Vector3(0,.85,0),minDistance:.07,maxDistance:40,enableDamping:false,autoRotate:false,update(){}};
panCamera.position.set(0,.85,1.2);
panCamera.lookAt(panControls.target);
const zoomedInStartY=panControls.target.y;
assert.equal(panCameraScreenSpace(panCamera,panControls,0,1,assembledPanBounds),true);
const zoomedInStepY=panControls.target.y-zoomedInStartY;
assert.ok(zoomedInStepY>0,'upward screen-space pan must raise target Y');
assert.ok(Math.abs(panCamera.position.y-panControls.target.y)<1e-12,'screen-space vertical pan must shift camera and target together');

panControls.target.set(0,.85,0);
panCamera.position.set(0,.85,3.6);
panCamera.lookAt(panControls.target);
assert.equal(panCameraScreenSpace(panCamera,panControls,0,1,assembledPanBounds),true);
const zoomedOutStepY=panControls.target.y-.85;
assert.ok(zoomedOutStepY>zoomedInStepY*2,'pan step must scale proportionally with zoom distance');

// Reset pose clears damping inertia and sets exact target & position
const poseCamera=new PerspectiveCamera(34,1,.005,100);
let poseUpdates=0;
const poseControls={target:new Vector3(0.2,1.6,0),maxDistance:40,enableDamping:true,autoRotate:true,update(){assert.equal(this.enableDamping,false);assert.equal(this.autoRotate,false);poseUpdates++;}};
setCameraPose(poseCamera,poseControls,new Vector3(0,.85,0),new Vector3(1.4,1.05,3.6));
assert.deepEqual(poseControls.target.toArray(),[0,.85,0]);
assert.deepEqual(poseCamera.position.toArray(),[1.4,1.05,3.6]);
assert.equal(poseUpdates,2);
assert.equal(poseControls.enableDamping,true);
assert.equal(poseControls.autoRotate,true);

// Studio background themes: 5 themes, persistence, URL override, anti-flash, 3D sync, and safe-zone layout
assert.equal(THEME_STORAGE_KEY,'human-atlas.theme');
assert.deepEqual([...STUDIO_THEME_IDS],['studio-light','cinematic-dark','neutral-gray','clinical-slate','warm-parchment']);
assert.equal(STUDIO_THEMES.length,5,'must define exactly 5 studio themes');
assert.equal(getStudioTheme('studio-light').polarity,'light');
assert.equal(getStudioTheme('cinematic-dark').polarity,'dark');
assert.equal(getStudioTheme('neutral-gray').polarity,'dark');
assert.equal(getStudioTheme('clinical-slate').polarity,'dark');
assert.equal(getStudioTheme('warm-parchment').polarity,'light');
assert.equal(isStudioThemeId('clinical-slate'),true);
assert.equal(isStudioThemeId('invalid-theme'),false);

const themeMap=new Map();
const themeStorage={getItem:k=>themeMap.get(k)??null,setItem:(k,v)=>themeMap.set(k,v)};
assert.equal(readStoredTheme(themeStorage),DEFAULT_THEME_ID);
assert.equal(persistTheme('cinematic-dark',themeStorage),true);
assert.equal(themeMap.get('human-atlas.theme'),'cinematic-dark');
assert.equal(readStoredTheme(themeStorage),'cinematic-dark');
themeMap.set('human-atlas.theme','unknown-theme');
assert.equal(readStoredTheme(themeStorage),DEFAULT_THEME_ID);
const blockedStorage={getItem(){throw new Error('blocked');},setItem(){throw new Error('blocked');}};
assert.equal(readStoredTheme(blockedStorage),DEFAULT_THEME_ID);
assert.equal(persistTheme('warm-parchment',blockedStorage),false);

assert.equal(readThemeFromSearch('?theme=clinical-slate'),'clinical-slate');
assert.equal(readThemeFromSearch('?theme=nonexistent'),null);
themeMap.set('human-atlas.theme','neutral-gray');
assert.equal(resolveInitialTheme({search:'?theme=warm-parchment',storage:themeStorage}),'warm-parchment','URL ?theme parameter must take precedence');
assert.equal(resolveInitialTheme({search:'?theme=invalid',storage:themeStorage}),'neutral-gray','invalid URL theme must fall back to stored theme');

const docAttrs=new Map();
let themeMetaColor='';
const mockDoc={
  documentElement:{style:{colorScheme:''},setAttribute:(k,v)=>docAttrs.set(k,v)},
  querySelector:sel=>sel==='meta[name="theme-color"]'?{setAttribute:(k,v)=>{if(k==='content')themeMetaColor=v;}}:null,
};
applyThemeToDocument('clinical-slate',mockDoc);
assert.equal(docAttrs.get('data-theme'),'clinical-slate');
assert.equal(docAttrs.get('data-theme-polarity'),'dark');
assert.equal(mockDoc.documentElement.style.colorScheme,'dark');
assert.equal(themeMetaColor,'#0F1924');

assert.match(indexHtmlSource,/human-atlas\.theme/,'web/index.html must hydrate theme from localStorage pre-mount');
assert.match(indexHtmlSource,/data-theme-polarity/,'web/index.html must apply polarity pre-mount to avoid white flash');
assert.match(sceneSource,/new T\.WebGLRenderer\(\{antialias:true,alpha:true/,'3D canvas must enable alpha transparency for smooth radial backdrop');
assert.match(sceneSource,/scene\.background=null/,'3D scene background must remain transparent so radial studio backdrop shows cleanly');
assert.match(sceneSource,/inspectEngine\.setTheme\(cfg\)/,'theme changes must update DetailInspectEngine live without reloading geometry');
assert.match(engineSource,/public setTheme\(theme: StudioThemeConfig\)/,'DetailInspectEngine must support live theme synchronization');
assert.match(proInspectCssSource,/--pin-callout-stroke/,'DetailInspect pin callouts must follow theme tokens');
assert.match(pageSource,/className="theme-picker"/,'header must render theme picker');
assert.match(pageSource,/className="theme-popover"/,'header must render compact theme popover');
for (const id of STUDIO_THEME_IDS) {
  assert.match(globalsCssSource,new RegExp(`\\[data-theme="${id}"\\]`),`globals.css must define CSS tokens for ${id}`);
}
assert.match(globalsCssSource,/\.studio-header:has\(\.theme-popover\)\s*\{\s*z-index:\s*70/,'open theme popover header must sit above .view-controls');
assert.match(globalsCssSource,/\.theme-picker-trigger\s*\{[^}]*width:\s*44px;\s*min-width:\s*44px;\s*height:\s*44px;\s*min-height:\s*44px/,'mobile theme trigger must meet 44x44px minimum touch target');

// Mobile-first responsive layout contracts
const detailInspectPanelSource=await readFile(new URL('../app/pro-inspect/DetailInspectPanel.tsx',import.meta.url),'utf8');
assert.match(globalsCssSource,/\.studio-header \.identity \.eyebrow[\s\S]*?\.studio-header \.identity \.identity-meta[\s\S]*?\.studio-footer\s*\{\s*display:\s*none !important;/,'mobile header must hide eyebrow, subtitle, and bottom footer');
assert.match(pageSource,/mobile-options-trigger/,'mobile header must provide consolidated Options trigger');
assert.match(pageSource,/mobile-options-popover/,'mobile header must provide Options popover');
assert.match(pageSource,/action-badge/,'saved button must render count badge when entries exist');
assert.match(pageSource,/const mobileOverlayOpen = panel !== null \|\| detailSheetOpen \|\| detailInspectActive \|\| studioMode \|\| about;/,'page must compute mutually exclusive mobileOverlayOpen state');
assert.match(pageSource,/has-mobile-overlay/,'studio root must apply has-mobile-overlay class when overlay is open');
assert.match(pageSource,/is-mobile-hidden/,'bottom dock must receive is-mobile-hidden class when overlay is open');
assert.match(globalsCssSource,/\.studio\.has-mobile-overlay \.bottom-dock,\s*\.bottom-dock\.is-mobile-hidden,\s*body:has\(\.detail-sheet\) \.bottom-dock,\s*body:has\(\.mobile-options-popover\) \.bottom-dock\s*\{\s*display:\s*none !important;/,'bottom dock must hide cleanly when any mobile sheet/overlay opens');
assert.match(pageSource,/mobile-dock-bar/,'mobile bottom dock must render compact 1-row 4-button pill bar');
assert.match(pageSource,/dock-popover/,'mobile bottom dock must render floating Explode/View popovers');
assert.match(pageSource,/useState<'peek' \| 'expanded'>\('peek'\)/,'Detail Sheet must default to peek detent');
assert.match(pageSource,/data-detent=\{detailDetent\}/,'Detail Sheet must expose data-detent attribute');
assert.match(pageSource,/sheet-drag-handle/,'Detail Sheet must render accessible drag handle');
assert.match(pageSource,/detail-peek-bar/,'Detail Sheet must render compact peek action bar');
assert.match(globalsCssSource,/\.detail-sheet\[data-detent="peek"\][\s\S]*?max-height:\s*185px !important;/,'Detail Sheet peek detent must stay compact <= 185px');
assert.match(globalsCssSource,/\.detail-sheet\[data-detent="expanded"\][\s\S]*?max-height:\s*76dvh !important;/,'Detail Sheet expanded detent must cap at 76dvh');
assert.match(globalsCssSource,/\.detail-sheet\[data-detent="expanded"\] \.detail-scroll\s*\{[\s\S]*?overflow-y:\s*auto;\s*overscroll-behavior:\s*contain;/,'Detail Sheet expanded body must scroll independently');
assert.match(globalsCssSource,/max-height:\s*calc\(100dvh - 150px\) !important;/,'Desktop Detail Sheet must constrain max-height to avoid overlap');
assert.match(globalsCssSource,/width:\s*300px !important;/,'Mobile landscape Detail Sheet must use 300px right side drawer');
assert.match(globalsCssSource,/\.studio-header \.top-actions button,[\s\S]*?width:\s*44px;\s*min-width:\s*44px;\s*height:\s*44px;\s*min-height:\s*44px;/,'Mobile header buttons must enforce 44x44px touch targets');
assert.match(globalsCssSource,/\.mobile-dock-bar \.dock-tab-btn\s*\{[\s\S]*?min-width:\s*44px;\s*min-height:\s*44px;/,'Mobile dock buttons must enforce 44x44px touch targets');
assert.match(globalsCssSource,/\.detail-peek-icon-btn\s*\{[\s\S]*?min-width:\s*44px;\s*min-height:\s*44px;/,'Mobile peek action buttons must enforce 44x44px touch targets');
assert.match(detailInspectPanelSource,/useState<'peek' \| 'expanded'>\('peek'\)/,'DetailInspectPanel must default to peek detent on mobile');
assert.match(detailInspectPanelSource,/data-detent=\{mobileDetent\}/,'DetailInspectPanel must expose data-detent attribute');
assert.match(detailInspectPanelSource,/pro-mobile-quick-bar/,'DetailInspectPanel must render compact mobile layer quick bar');
assert.match(proInspectCssSource,/\.pro-inspect-panel\[data-detent="peek"\]\s*\{\s*max-height:\s*185px;\s*\}/,'DetailInspectPanel peek height must stay compact <= 185px');
assert.match(proInspectCssSource,/\.pro-inspect-panel\[data-detent="expanded"\]\s*\{\s*max-height:\s*68dvh;\s*\}/,'DetailInspectPanel expanded height must cap at 68dvh');
assert.match(proInspectCssSource,/\.pro-inspect-panel\[data-detent="expanded"\]\s*\{\s*top:\s*54px;[\s\S]*?width:\s*300px;/,'DetailInspectPanel must use 300px right side drawer in mobile landscape');

// Batch 3A unit contracts: 6 anatomical regions, regional visibility, X-Ray share hash
{
  const atlas3a = JSON.parse(await readFile(new URL('../public/models/atlas.json', import.meta.url), 'utf8'));
  const regIndex = buildAtlasRegionIndex(atlas3a);
  assert.deepEqual([...REGION_IDS], ['head-neck', 'thorax', 'abdomen-pelvis', 'back-spine', 'upper-limb', 'lower-limb']);
  const totalAssigned = REGION_IDS.reduce((sum, id) => sum + regIndex.countsByRegion[id], 0);
  assert.equal(totalAssigned, atlas3a.parts.length, 'every atlas part must map to exactly one of the 6 regions');
  for (const rid of REGION_IDS) {
    assert.ok(regIndex.countsByRegion[rid] > 20, `region ${rid} must contain anatomical structures`);
  }
  const byName = re => atlas3a.parts.find(p => re.test(p.name));
  const checkRegion = (re, expected) => {
    const p = byName(re);
    assert.ok(p, `expected atlas part matching ${re}`);
    assert.equal(classifyPartRegion(p), expected, `${p.name} should classify as ${expected}`);
  };
  checkRegion(/\bright internal carotid artery\b/i, 'head-neck');
  checkRegion(/\bleft vagus nerve\b/i, 'head-neck');
  checkRegion(/\bleft anterior cruciate ligament\b/i, 'lower-limb');
  checkRegion(/\bleft femur\b/i, 'lower-limb');
  checkRegion(/\bacromial part of right deltoid\b/i, 'upper-limb');
  checkRegion(/\bascending part of right trapezius\b/i, 'back-spine');
  checkRegion(/\bdiaphragm\b/i, 'thorax');
  const heartPart = atlas3a.parts.find(p => p.system === 'cardiac');
  assert.ok(heartPart, 'atlas must include a cardiac part');
  assert.equal(classifyPartRegion(heartPart), 'thorax', 'cardiac structures must classify as thorax');

  const thoraxOnlyVis = createPartVisibility({
    explode: 0,
    visible: ['skeletal', 'cardiac', 'muscular', 'connective', 'arterial', 'nervous'],
    selected: [],
    individualSelection: null,
    manuallyHidden: [],
    isolate: false,
    activeRegion: 'thorax',
    regionPartIds: regIndex.partIdSetsByRegion.thorax,
    view: 'three-quarter',
    rotate: false,
    reset: 0,
    zoom: 0,
    focus: 0,
  });
  const femurPart = byName(/\bleft femur\b/i);
  assert.equal(thoraxOnlyVis(heartPart), true, 'thorax filter must keep cardiac part visible');
  assert.equal(thoraxOnlyVis(femurPart), false, 'thorax filter must hide femur');

  const xrayHash = createShareHash('FMA7088', undefined, 'three-quarter', false, true);
  assert.match(xrayHash, /#ha=1&c=FMA7088&view=three-quarter&i=0&x=1/);
  const parsedXray = parseShareHash(xrayHash, atlas3a);
  assert.equal(parsedXray.status, 'valid');
  assert.equal(parsedXray.status === 'valid' && parsedXray.xray, true);
  const plainHash = createShareHash('FMA7088', undefined, 'three-quarter', false, false);
  assert.doesNotMatch(plainHash, /[&?]x=/, 'plain share hash must stay backwards compatible when xray is false');
  assert.equal(parseShareHash('#ha=1&c=FMA7088&view=anterior&i=0&x=9', atlas3a).status, 'invalid', 'invalid x flag must be rejected');
  assert.match(pageSource, /detail\.xray/, 'UI must expose X-Ray action');
  assert.match(pageSource, /peel-pill/, 'UI must render floating Quick Peel pill');
  assert.match(pageSource, /search-filter-chips/, 'UI must render Search system filter chips');
  assert.match(pageSource, /region-chip-grid/, 'UI must render 6 anatomical region chips');
  assert.match(engineSource, /onHighLodLoadingChange/, 'DetailInspectEngine must report High-LOD GLB loading state');
  console.log('Batch 3A region counts:', regIndex.countsByRegion);
}

// Batch 3B unit contracts: OSPE spatial distractors, bilateral pairing, mistakes persistence, and structuredFacts theory generation
{
  const atlas3b = JSON.parse(await readFile(new URL('../public/models/atlas.json', import.meta.url), 'utf8'));
  const inspectIdx3b = JSON.parse(await readFile(new URL('../public/pro-inspect/index.json', import.meta.url), 'utf8'));
  const regIndex3b = buildAtlasRegionIndex(atlas3b);
  const catalog3b = buildOspeCatalog(atlas3b, regIndex3b, inspectIdx3b);
  const byConcept3b = new Map(catalog3b.map(item => [item.conceptId, item]));

  // Seeded deterministic PRNG
  let seed = 42;
  const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  // Bilateral pair priority: Left kidney (FMA7205) should include Right kidney (FMA7204)
  const leftKidneyItem = byConcept3b.get('FMA7205');
  assert.ok(leftKidneyItem, 'OSPE catalog must include left kidney FMA7205');
  const kidneyOptsVi = selectSpatialDistractors(leftKidneyItem, catalog3b, 'vi', 3, rng);
  assert.equal(kidneyOptsVi.length, 4, 'MCQ must return exactly 4 options');
  assert.equal(kidneyOptsVi.filter(o => o.isCorrect).length, 1, 'MCQ must have exactly 1 correct option');
  assert.ok(kidneyOptsVi.some(o => o.conceptId === 'FMA7204'), 'paired structure distractors should include contralateral kidney');
  assert.equal(new Set(kidneyOptsVi.map(o => o.label.toLowerCase().trim())).size, 4, 'VI MCQ options must be 100% distinct');

  const kidneyOptsEn = selectSpatialDistractors(leftKidneyItem, catalog3b, 'en', 3, rng);
  assert.equal(new Set(kidneyOptsEn.map(o => o.label.toLowerCase().trim())).size, 4, 'EN MCQ options must be 100% distinct');

  // Full-body skin exclusion check
  const wholeBodyQuestions = generateSpotterQuestions({
    config: {sourceType: 'region', regionId: 'head-neck', systemId: 'skeletal', mode: 'mcq', questionCount: 20, timerSeconds: 0},
    catalog: catalog3b,
    atlas: atlas3b,
    regionIndex: regIndex3b,
    language: 'vi',
    savedStructures: [],
    mistakes: [],
    inspectIndex: inspectIdx3b,
    rng,
  });
  assert.equal(wholeBodyQuestions.length, 20, 'head-neck region must yield 20 MCQ questions');
  for (const q of wholeBodyQuestions) {
    assert.notEqual(q.system, 'integumentary', 'default quiz must exclude integumentary skin');
    assert.equal(q.options?.length, 4);
    assert.equal(new Set(q.options.map(o => o.label.toLowerCase().trim())).size, 4, 'all 4 labels must be unique');
    for (const o of q.options) {
      assert.doesNotMatch(o.label, /\b(?:ZA_|ZB_|FMA\d+|undefined|NaN)\b/, 'option label must not leak raw IDs');
    }
  }

  // Mistakes localStorage persistence: add, deduplicate, clear on correct, malformed, blocked
  const mMap = new Map();
  const mStore = {getItem: k => mMap.get(k) ?? null, setItem: (k, v) => mMap.set(k, v)};
  let mList = recordOspeMistake([], {conceptId: 'FMA7088'}, 1000);
  mList = recordOspeMistake(mList, {conceptId: 'FMA7088'}, 2000);
  assert.equal(mList.length, 1, 'recording same mistake twice must deduplicate');
  assert.equal(mList[0].wrongCount, 2, 'wrongCount must increment');
  mList = recordOspeMistake(mList, {conceptId: 'FMA7148'}, 3000);
  assert.equal(writeOspeMistakes(mList, mStore), true);
  assert.equal(readOspeMistakes(atlas3b, mStore).length, 2);
  mList = clearOspeMistake(mList, {conceptId: 'FMA7088'});
  assert.equal(mList.length, 1, 'clearing correct answer must remove from mistakes');
  assert.equal(mList[0].conceptId, 'FMA7148');
  mMap.set(OSPE_MISTAKES_STORAGE_KEY, '{corrupted');
  assert.deepEqual(readOspeMistakes(atlas3b, mStore), [], 'malformed mistakes storage must fail safely');
  const blockedM = {getItem(){throw new Error('blocked');}, setItem(){throw new Error('blocked');}};
  assert.deepEqual(readOspeMistakes(atlas3b, blockedM), []);
  assert.equal(writeOspeMistakes(mList, blockedM), false);

  // Theory fact cleaning & generation against real public/pro-inspect JSON files
  assert.equal(cleanStructuredFactText('Vi trí, kích thước, hình thể và liên quan'), null, 'OCR heading stub must be filtered');
  assert.equal(cleanStructuredFactText('Sự cấp máu, dẫn lưu bạch huyết và chi phối thần kinh'), null, 'OCR heading stub must be filtered');
  assert.equal(cleanStructuredFactText('short'), null, 'too-short string must be filtered');
  assert.ok(cleanStructuredFactText('Nhánh trâm-móng của thần kinh mặt (TK sọ VII).'), 'valid innervation fact must pass cleaning');

  const fetchLocalConcept = async cid => {
    try {
      return JSON.parse(await readFile(new URL(`../public/pro-inspect/${cid}.json`, import.meta.url), 'utf8'));
    } catch {
      return null;
    }
  };
  const theoryVi = await generateTheoryQuestions({
    config: {sourceType: 'system', regionId: 'all', systemId: 'muscular', mode: 'theory', questionCount: 5, timerSeconds: 0},
    catalog: catalog3b,
    atlas: atlas3b,
    regionIndex: regIndex3b,
    language: 'vi',
    savedStructures: [],
    mistakes: [],
    inspectIndex: inspectIdx3b,
    fetchConcept: fetchLocalConcept,
    rng,
  });
  assert.ok(theoryVi.length >= 3, `muscular VI theory mode must yield >= 3 questions, got ${theoryVi.length}`);
  for (const q of theoryVi) {
    assert.equal(q.options?.length, 4);
    assert.equal(new Set(q.options.map(o => o.label.toLowerCase().trim())).size, 4, 'theory VI options must be distinct');
    for (const o of q.options) {
      assert.doesNotMatch(o.label, /\b(?:ZA_|ZB_|FMA\d+|undefined|NaN)\b/);
    }
  }
  const theoryEn = await generateTheoryQuestions({
    config: {sourceType: 'region', regionId: 'all', systemId: 'cardiac', mode: 'theory', questionCount: 5, timerSeconds: 0},
    catalog: catalog3b,
    atlas: atlas3b,
    regionIndex: regIndex3b,
    language: 'en',
    savedStructures: [],
    mistakes: [],
    inspectIndex: inspectIdx3b,
    fetchConcept: fetchLocalConcept,
    rng,
  });
  assert.ok(theoryEn.length >= 2, `whole-body EN theory mode must yield >= 2 questions, got ${theoryEn.length}`);
  console.log(`Batch 3B OSPE unit contracts passed (catalog=${catalog3b.length}, theoryVi=${theoryVi.length}, theoryEn=${theoryEn.length}).`);
}

// Batch 4A unit contracts: Clipping Plane, 180° flip, 8 High-Yield Decks, Study Notes, OSPE edge cases
{
  const clipBounds = new Box3(new Vector3(-0.35, 0, -0.15), new Vector3(0.35, 1.75, 0.15));
  assert.equal(computeClippingPlane({axis: 'off', position: 0.5, flip: false}, clipBounds), null, 'off axis must return null plane');
  const axialPlane = computeClippingPlane({axis: 'axial', position: 0.5, flip: false}, clipBounds);
  assert.ok(axialPlane, 'axial plane must be created');
  assert.ok(axialPlane.distanceToPoint(new Vector3(0, 0.4, 0)) > 0, 'default axial keeps inferior half');
  assert.ok(axialPlane.distanceToPoint(new Vector3(0, 1.3, 0)) < 0, 'default axial clips superior half');
  const axialFlip = computeClippingPlane({axis: 'axial', position: 0.5, flip: true}, clipBounds);
  assert.ok(axialFlip && axialFlip.distanceToPoint(new Vector3(0, 1.3, 0)) > 0, 'flipped axial keeps superior half');
  const sagPlane = computeClippingPlane({axis: 'sagittal', position: 0.5, flip: false}, clipBounds);
  assert.ok(sagPlane && sagPlane.distanceToPoint(new Vector3(-0.2, 0.9, 0)) > 0 && sagPlane.distanceToPoint(new Vector3(0.2, 0.9, 0)) < 0, 'sagittal plane splits left/right');
  const corPlane = computeClippingPlane({axis: 'coronal', position: 0.5, flip: false}, clipBounds);
  assert.ok(corPlane && corPlane.distanceToPoint(new Vector3(0, 0.9, -0.1)) > 0 && corPlane.distanceToPoint(new Vector3(0, 0.9, 0.1)) < 0, 'coronal plane splits anterior/posterior');

  const sampleHits = [
    {point: new Vector3(0, 1.4, 0), distance: 1.0, id: 'outer-clipped'},
    {point: new Vector3(0, 0.7, 0), distance: 2.0, id: 'inner-visible'},
  ];
  assert.equal(firstUnclippedHit(sampleHits, null)?.id, 'outer-clipped', 'without clipping returns first hit');
  assert.equal(firstUnclippedHit(sampleHits, axialPlane)?.id, 'inner-visible', 'with clipping skips clipped outer hit and picks inner structure');

  const flipCam = new PerspectiveCamera(34, 1, 0.005, 100);
  const flipControls = {target: new Vector3(0, 0.85, 0), maxDistance: 40, enableDamping: true, autoRotate: false, update(){}};
  const flipDir = new Vector3();
  flipCam.position.set(0, 0.9, 3.2);
  const afterAnt = flipCamera180(flipCam, flipControls, flipDir);
  assert.equal(afterAnt, 'posterior', 'flip180 from anterior must land on posterior');
  assert.ok(flipCam.position.z < 0, 'posterior camera z must be negative');
  const afterPost = flipCamera180(flipCam, flipControls, flipDir);
  assert.equal(afterPost, 'anterior', 'flip180 twice returns to anterior');

  // 8 High-Yield Decks against real atlas.json
  const atlas4a = JSON.parse(await readFile(new URL('../public/models/atlas.json', import.meta.url), 'utf8'));
  const inspectIdx4a = JSON.parse(await readFile(new URL('../public/pro-inspect/index.json', import.meta.url), 'utf8'));
  const regIdx4a = buildAtlasRegionIndex(atlas4a);
  const deckIdx = buildHighYieldDeckIndex(atlas4a);
  const validConceptIds = new Set(atlas4a.concepts.map(c => c.id));
  const validPartIds = new Set(atlas4a.parts.map(p => p.id));
  assert.equal(HIGH_YIELD_DECK_IDS.length, 8, 'must define exactly 8 high-yield decks');
  const deckSummary = {};
  for (const id of HIGH_YIELD_DECK_IDS) {
    const deck = deckIdx[id];
    assert.ok(deck, `deck ${id} must exist`);
    assert.ok(deck.conceptCount >= 6, `deck ${id} must have >= 6 valid concepts, got ${deck.conceptCount}`);
    assert.ok(deck.partCount >= 6, `deck ${id} must have >= 6 valid parts, got ${deck.partCount}`);
    for (const cid of deck.conceptIds) assert.ok(validConceptIds.has(cid), `deck ${id} contains dead concept ${cid}`);
    for (const pid of deck.partIds) assert.ok(validPartIds.has(pid), `deck ${id} contains dead part ${pid}`);
    deckSummary[id] = {concepts: deck.conceptCount, parts: deck.partCount};
  }
  console.log('Batch 4A High-Yield Deck counts:', deckSummary);

  // Study notes persistence + safety + report formatting
  const noteStoreMap = new Map();
  const noteStore = {getItem: k => noteStoreMap.get(k) ?? null, setItem: (k, v) => noteStoreMap.set(k, v)};
  let notes = setStudyNote({}, 'FMA7088', '  Liệt TK quay -> bàn tay rũ  ', 12345);
  assert.equal(hasStudyNote(notes, 'FMA7088'), true);
  assert.equal(notes.FMA7088.text, 'Liệt TK quay -> bàn tay rũ');
  assert.equal(writeStudyNotes(notes, noteStore), true);
  assert.equal(readStudyNotes(noteStore).FMA7088.text, 'Liệt TK quay -> bàn tay rũ');
  notes = deleteStudyNote(notes, 'FMA7088');
  assert.equal(hasStudyNote(notes, 'FMA7088'), false);
  noteStoreMap.set(STUDY_NOTES_STORAGE_KEY, '{corrupt');
  assert.deepEqual(readStudyNotes(noteStore), {});
  const blockedNoteStore = {getItem(){throw new Error('blocked');}, setItem(){throw new Error('blocked');}};
  assert.deepEqual(readStudyNotes(blockedNoteStore), {});
  assert.equal(writeStudyNotes(notes, blockedNoteStore), false);
  const reportText = buildAnatomyReportText({
    categoryLabel: 'Sai vị trí/hình khối',
    conceptId: 'FMA7088',
    nameVi: 'Tim',
    nameEn: 'heart',
    systemName: 'Tim',
    shareUrl: 'https://example.com/#ha=1&c=FMA7088&view=anterior&i=0',
    description: 'Kiểm tra van hai lá',
  });
  assert.match(reportText, /FMA7088/);
  assert.match(reportText, /Tim/);
  assert.match(reportText, /#ha=1/);

  // OSPE timer=0, slow-4G chunk readiness, and instant VI<->EN option label switch
  assert.deepEqual(stepOspeTimer(null), {next: null, timedOut: false});
  assert.deepEqual(stepOspeTimer(2), {next: 1, timedOut: false});
  assert.deepEqual(stepOspeTimer(0), {next: 0, timedOut: true});
  const chunkMap = new Map([['p1', 0], ['p2', 3]]);
  assert.equal(arePartsLoaded(['p1', 'p2'], chunkMap, new Set([0])), false, 'unloaded chunk 3 must pause timer');
  assert.equal(arePartsLoaded(['p1', 'p2'], chunkMap, new Set([0, 3])), true, 'all chunks loaded must resume timer');

  const catalog4a = buildOspeCatalog(atlas4a, regIdx4a, inspectIdx4a);
  const deckMcq = generateSpotterQuestions({
    config: {sourceType: 'deck', regionId: 'all', systemId: 'cardiac', deckId: 'heart-coronaries', mode: 'mcq', questionCount: 5, timerSeconds: 30},
    catalog: catalog4a,
    atlas: atlas4a,
    regionIndex: regIdx4a,
    language: 'vi',
    savedStructures: [],
    mistakes: [],
    inspectIndex: inspectIdx4a,
  });
  assert.equal(deckMcq.length, 5, 'heart-coronaries deck must generate 5 MCQ questions');
  for (const opt of deckMcq[0].options) {
    assert.ok(opt.labelVi && opt.labelEn, 'MCQ options must carry both VI and EN labels');
    assert.equal(resolveOspeOptionLabel(opt, 'vi'), opt.labelVi);
    assert.equal(resolveOspeOptionLabel(opt, 'en'), opt.labelEn);
  }

  console.log('Batch 4A unit contracts passed (clipping, flip180, 8 decks, study notes, OSPE timer/bilingual/chunks).');
}

// Batch 4B unit contracts: mulberry32 determinism, #ospe=1 challenge links, asset base URL, offline Pro keys & gating
{
  // 1) mulberry32 PRNG determinism
  const r1 = createMulberry32(12345678);
  const r2 = createMulberry32(12345678);
  const r3 = createMulberry32(87654321);
  const seq1 = Array.from({length: 8}, () => r1());
  const seq2 = Array.from({length: 8}, () => r2());
  const seq3 = Array.from({length: 8}, () => r3());
  assert.deepEqual(seq1, seq2, 'mulberry32 must produce identical sequences for identical seeds');
  assert.notDeepEqual(seq1, seq3, 'mulberry32 must produce different sequences for different seeds');

  // 2) generateOspeQuestions determinism (100% identical questions + option order across calls)
  const atlas4b = JSON.parse(await readFile(new URL('../public/models/atlas.json', import.meta.url), 'utf8'));
  const inspectIdx4b = JSON.parse(await readFile(new URL('../public/pro-inspect/index.json', import.meta.url), 'utf8'));
  const regIdx4b = buildAtlasRegionIndex(atlas4b);
  const catalog4b = buildOspeCatalog(atlas4b, regIdx4b, inspectIdx4b);
  const chCfg = {sourceType: 'region', regionId: 'head-neck', systemId: 'skeletal', deckId: 'heart-coronaries', mode: 'mcq', questionCount: 5, timerSeconds: 0};
  const runA = await generateOspeQuestions({config: chCfg, catalog: catalog4b, atlas: atlas4b, regionIndex: regIdx4b, language: 'vi', savedStructures: [], mistakes: [], inspectIndex: inspectIdx4b, seed: 24681357});
  const runB = await generateOspeQuestions({config: chCfg, catalog: catalog4b, atlas: atlas4b, regionIndex: regIdx4b, language: 'vi', savedStructures: [], mistakes: [], inspectIndex: inspectIdx4b, seed: 24681357});
  const runC = await generateOspeQuestions({config: chCfg, catalog: catalog4b, atlas: atlas4b, regionIndex: regIdx4b, language: 'vi', savedStructures: [], mistakes: [], inspectIndex: inspectIdx4b, seed: 13572468});
  assert.equal(runA.seed, 24681357);
  assert.equal(runA.questions.length, 5);
  assert.deepEqual(runA.questions, runB.questions, 'identical seed must produce 100% identical questions and 4 option orders');
  assert.notDeepEqual(runA.questions.map(q => q.conceptId), runC.questions.map(q => q.conceptId), 'different seeds must produce different question sets');

  // 3) #ospe=1&... challenge link encode/decode
  assert.equal(isShareableOspeSource('region'), true);
  assert.equal(isShareableOspeSource('system'), true);
  assert.equal(isShareableOspeSource('deck'), true);
  assert.equal(isShareableOspeSource('saved'), false);
  assert.equal(isShareableOspeSource('mistakes'), false);
  assert.equal(buildChallengePayloadFromConfig({...chCfg, sourceType: 'saved'}, 123456), null, 'private saved source must not be shareable');
  assert.equal(buildChallengePayloadFromConfig({...chCfg, sourceType: 'mistakes'}, 123456), null, 'private mistakes source must not be shareable');

  const payload = buildChallengePayloadFromConfig(chCfg, 24681357, {score: 4, total: 5});
  assert.ok(payload);
  const hash = createOspeChallengeHash(payload);
  assert.match(hash, /^#ospe=1&/);
  const parsed = parseOspeChallengeHash(hash);
  assert.equal(parsed.status, 'valid');
  if (parsed.status === 'valid') {
    assert.equal(parsed.challenge.seed, 24681357);
    assert.equal(parsed.challenge.regionId, 'head-neck');
    assert.equal(parsed.challenge.refScore, 4);
    assert.equal(parsed.challenge.refTotal, 5);
  }
  const deckHash = createOspeChallengeHash({mode: 'theory', sourceType: 'deck', regionId: 'all', systemId: 'cardiac', deckId: 'heart-coronaries', questionCount: 10, timerSeconds: 30, seed: 9876543, refScore: 8, refTotal: 10});
  const parsedDeck = parseOspeChallengeHash(deckHash);
  assert.equal(parsedDeck.status, 'valid');
  if (parsedDeck.status === 'valid') {
    assert.equal(parsedDeck.challenge.deckId, 'heart-coronaries');
    assert.equal(parsedDeck.challenge.mode, 'theory');
    assert.equal(parsedDeck.challenge.questionCount, 10);
  }
  const shareUrlNoPro = createOspeChallengeUrl('https://atlas.example/?pro=1#ha=1&c=FMA7088&view=anterior&i=0', payload);
  assert.doesNotMatch(shareUrlNoPro, /pro=/i, 'challenge share URL must strip ?pro=1');
  assert.match(shareUrlNoPro, /#ospe=1&/);
  assert.equal(parseOspeChallengeHash('#ha=1&c=FMA7088&view=anterior&i=0').status, 'none');
  assert.equal(parseOspeChallengeHash('#ospe=2&m=mcq&s=region&f=all&n=5&t=0&seed=123').status, 'invalid');
  assert.equal(parseOspeChallengeHash('#ospe=1&m=mcq&s=saved&f=all&n=5&t=0&seed=123').status, 'invalid');
  assert.equal(parseOspeChallengeHash('#ospe=1&m=mcq&s=region&f=all&n=5&t=0&seed=123&rs=9').status, 'invalid', 'refScore > total must be rejected');

  // 4) resolveModelAssetUrl with and without VITE_ASSET_BASE_URL
  assert.equal(resolveModelAssetUrl('/models/high-lod/FMA9603.glb', ''), '/models/high-lod/FMA9603.glb');
  assert.equal(resolveModelAssetUrl('models/high-lod/FMA9603.glb', ''), '/models/high-lod/FMA9603.glb');
  assert.equal(resolveModelAssetUrl('/models/high-lod/FMA9603.glb', 'https://cdn.example.com/'), 'https://cdn.example.com/models/high-lod/FMA9603.glb');
  assert.equal(resolveModelAssetUrl('/models/atlas.json', 'https://r2.example.com/v1'), 'https://r2.example.com/v1/models/atlas.json');
  assert.equal(resolveModelAssetUrl('https://other.example.com/x.glb', 'https://cdn.example.com'), 'https://other.example.com/x.glb');

  // 5) Pro license key generation, validation, persistence, and OSPE Free/Pro gating
  assert.ok(BETA_PRO_KEYS.length >= 1, 'must expose valid Beta keys');
  const betaKey = BETA_PRO_KEYS[0];
  const validBeta = validateOfflineProKey(betaKey);
  assert.equal(validBeta.valid, true);
  assert.equal(validBeta.valid && validBeta.kind, 'beta');
  const customKey = createOfflineProKey('TEST');
  assert.equal(validateOfflineProKey(customKey.toLowerCase()).valid, true, 'lowercase input must normalize and validate');
  assert.equal(validateOfflineProKey('').errorCode, 'empty');
  assert.equal(validateOfflineProKey('WRONG-FORMAT').errorCode, 'format');
  assert.equal(validateOfflineProKey('HA-PRO-TEST-ZZZZ').errorCode, 'invalid');

  const licMap = new Map();
  const licStore = {getItem: k => licMap.get(k) ?? null, setItem: (k, v) => licMap.set(k, v), removeItem: k => licMap.delete(k)};
  const badAct = await activateProLicenseKey('HA-PRO-TEST-ZZZZ', {verifyUrl: '', storage: licStore});
  assert.equal(badAct.ok, false);
  const okAct = await activateProLicenseKey(betaKey, {verifyUrl: '', storage: licStore});
  assert.equal(okAct.ok, true);
  assert.equal(readStoredProLicense(licStore)?.key, betaKey);
  licMap.set(PRO_LICENSE_STORAGE_KEY, JSON.stringify({version: 1, key: 'HA-PRO-TEST-ZZZZ', mode: 'offline', activatedAt: Date.now()}));
  assert.equal(readStoredProLicense(licStore), null, 'tampered offline key in storage must be rejected');
  deactivateProLicense(licStore);
  assert.equal(readStoredProLicense(licStore), null);

  assert.equal(isOspeConfigProOnly({mode: 'mcq', sourceType: 'region', questionCount: 5}), false);
  assert.equal(isOspeConfigProOnly({mode: 'recall', sourceType: 'deck', questionCount: 5}), false);
  assert.equal(isOspeConfigProOnly({mode: 'mcq', sourceType: 'region', questionCount: 10}), true);
  assert.equal(isOspeConfigProOnly({mode: 'mcq', sourceType: 'region', questionCount: 20}), true);
  assert.equal(isOspeConfigProOnly({mode: 'theory', sourceType: 'region', questionCount: 5}), true);
  assert.equal(isOspeConfigProOnly({mode: 'mcq', sourceType: 'saved', questionCount: 5}), true);
  assert.equal(isOspeConfigProOnly({mode: 'mcq', sourceType: 'mistakes', questionCount: 5}), true);

  console.log(`Batch 4B unit contracts passed (mulberry32, challenge links, asset URL, Pro keys, beta=${betaKey}).`);
}

console.log('Tap, drag, multitouch, pan, clamping, studio theme, and empty-view checks passed.');
