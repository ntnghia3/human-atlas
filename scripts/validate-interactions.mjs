import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PerspectiveCamera,Vector3} from 'three';
import {createExplosionLayout} from '../app/explosion-layout.ts';
import {cameraOrientationForDirection,captureFullBodyCameraState,focusCameraOn,presetViewForDirection,restoreFullBodyCameraState,setPresetCameraDirection,zoomCamera} from '../app/camera-state.ts';
import {PointerTap} from '../app/pointer-tap.ts';
import {nextModelChunk} from '../app/model-download.ts';
import {atlasTools} from '../app/agent-tools.ts';
import {createSearchMatcher} from '../app/search-normalization.ts';

const pageSource=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
const sceneSource=await readFile(new URL('../app/scene.tsx',import.meta.url),'utf8');
assert.match(pageSource,/chosen\.elements\.flatMap/,'member browsing must use the selected Concept.elements list');
assert.match(pageSource,/searchNames: \[englishName, part\.name, vietnameseName\]/,'member filtering must include English and Vietnamese labels');
assert.match(pageSource,/filteredMemberRows\.slice\(0, memberBrowse\.visibleCount\)/,'member browsing must render a limited list extent');
assert.match(pageSource,/selected: \[id\]/,'opening a member must select only that individual part');
assert.match(pageSource,/setMemberBrowse\(\{query: context\.query, visibleCount: context\.visibleCount\}\)/,'returning must restore the filter and displayed list extent');
assert.match(pageSource,/scrollTop: detailScroll\.current\?\.scrollTop/,'member selection must capture the parent list scroll position');
assert.match(pageSource,/detailScroll\.current\.scrollTop = context\.scrollTop/,'returning to a concept must restore the list scroll position');
assert.match(pageSource,/aria-label=\{t\('controls\.toggleSystem', \{system: displaySystemName\(item\)\}\)\}/,'system toggles must have distinct localized accessible names');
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
  assert.equal(atlas.parts.length,2234);
  assert.equal(atlas.concepts.length,3432);
  assert.equal(atlas.concepts.filter(concept=>concept.elements.length>50).length,113);
  assert.equal(Math.max(...atlas.concepts.map(concept=>concept.elements.length)),atlas.parts.length,'the atlas contains a concept with every modeled part');
  assert.equal(nextModelChunk([...atlas.chunks.keys()],heart.elements,chunkByPartId),8);
  assert.equal(nextModelChunk([...atlas.chunks.keys()].filter(chunk=>chunk!==8),heart.elements,chunkByPartId),9);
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
  console.log(`${file}: packing, progressive chunk priority, and search/inspection contracts passed.`);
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
console.log('Tap, drag, multitouch, cancellation, and empty-view checks passed.');
