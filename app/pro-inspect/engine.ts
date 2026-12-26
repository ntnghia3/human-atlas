import * as T from 'three';
import type {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import type {Atlas, Part, SystemId} from '../anatomy';
import {DEFAULT_THEME_ID, getStudioTheme, type StudioThemeConfig} from '../theme';
import {resolveModelAssetUrl} from '../asset-url';
import {computeMuscleFiberFrame, muscleThemeDarkFactor} from '../muscle-fiber';
import {classifyTissueKind, deterministicTissueSeed, usesFiberFrameForSystem} from '../tissue-shading';
import {
  angleAwareFloodFill,
  buildTriangleAdjacency,
  computeBorderEdgeAttributes,
  paintTrianglesInRadius,
  type TriangleMeshGraph,
} from './brush';
import {evaluatePinOcclusion} from './pins';
import {decodeFaceRegionsRle} from './rle';
import {
  applyGhostTheme,
  createDetailInspectMaterial,
  createRegionMetaTexture,
  updateRegionMetaTexture,
  type InspectMaterialUniforms,
} from './tissue-materials';
import type {
  DetailInspectEngineHandle,
  DetailInspectLayers,
  DetailInspectSnapshot,
  ProInspectConceptData,
  ProInspectDetailItem,
  ProjectedPin,
  StudioPinCapture,
  StudioToolConfig,
} from './types';

export interface DetailInspectActivation {
  sessionKey: string;
  conceptId: string;
  partIds: string[];
  data: ProInspectConceptData;
  studioMode: boolean;
  layers: DetailInspectLayers;
  selectedDetailId: string | null;
  detailLabels: Record<string, string>;
  theme?: StudioThemeConfig;
}

export interface DetailInspectCallbacks {
  onHoverDetail?: (detailId: string | null) => void;
  onSelectDetail?: (detailId: string | null) => void;
  onPinsProjected?: (pins: ProjectedPin[]) => void;
  onStudioBrushCommit?: (
    faceRegions: Uint16Array,
    positions: Float32Array,
    indices: Uint32Array | null,
  ) => void;
  onStudioPinPlace?: (capture: StudioPinCapture) => void;
  onHandleReady?: (handle: DetailInspectEngineHandle | null) => void;
  onHighLodLoadingChange?: (loading: boolean) => void;
}

interface SubMeshRecord {
  mesh: T.Mesh;
  material: T.MeshPhysicalMaterial;
  uniforms: InspectMaterialUniforms;
  part: Part;
  detailId: string | null;
  regionCode: number;
  hasFaceRegions: boolean;
  graph?: TriangleMeshGraph;
  faceRegions?: Uint16Array;
  basePositions?: Float32Array;
  baseIndices?: Uint32Array | null;
}

interface PinVisual {
  detail: ProInspectDetailItem;
  pos: T.Vector3;
  normal: T.Vector3;
  stem: T.Mesh;
  head: T.Mesh;
  stemMat: T.MeshBasicMaterial;
  headMat: T.MeshBasicMaterial;
}

interface CameraGlide {
  startPos: T.Vector3;
  endPos: T.Vector3;
  startTarget: T.Vector3;
  endTarget: T.Vector3;
  elapsed: number;
  duration: number;
}

function buildNonIndexedFaceGeometry(
  source: T.BufferGeometry,
  faceRegionsInput?: Uint16Array,
): {
  geometry: T.BufferGeometry;
  graph: TriangleMeshGraph;
  faceRegions: Uint16Array;
  basePositions: Float32Array;
  baseIndices: Uint32Array | null;
} {
  const posAttr = source.getAttribute('position') as T.BufferAttribute;
  const normAttr = source.getAttribute('normal') as T.BufferAttribute | undefined;
  const idxAttr = source.getIndex();

  const basePositions = new Float32Array(posAttr.array as ArrayLike<number>);
  const baseIndices = idxAttr ? new Uint32Array(idxAttr.array as ArrayLike<number>) : null;
  const graph = buildTriangleAdjacency(basePositions, baseIndices);
  const triCount = graph.triangleCount;

  const faceRegions = new Uint16Array(triCount);
  if (faceRegionsInput) {
    faceRegions.set(faceRegionsInput.subarray(0, triCount));
  }

  const outPositions = new Float32Array(triCount * 9);
  const outNormals = new Float32Array(triCount * 9);
  const outRegionIds = new Float32Array(triCount * 3);
  const outBary = new Float32Array(triCount * 9);

  for (let t = 0; t < triCount; t++) {
    const i0 = baseIndices ? baseIndices[t * 3] : t * 3;
    const i1 = baseIndices ? baseIndices[t * 3 + 1] : t * 3 + 1;
    const i2 = baseIndices ? baseIndices[t * 3 + 2] : t * 3 + 2;
    const verts = [i0, i1, i2];
    const code = faceRegions[t] ?? 0;

    for (let v = 0; v < 3; v++) {
      const vi = verts[v];
      const dst = t * 9 + v * 3;
      outPositions[dst] = posAttr.getX(vi);
      outPositions[dst + 1] = posAttr.getY(vi);
      outPositions[dst + 2] = posAttr.getZ(vi);

      if (normAttr) {
        outNormals[dst] = normAttr.getX(vi);
        outNormals[dst + 1] = normAttr.getY(vi);
        outNormals[dst + 2] = normAttr.getZ(vi);
      } else {
        outNormals[dst] = graph.normals[t * 3];
        outNormals[dst + 1] = graph.normals[t * 3 + 1];
        outNormals[dst + 2] = graph.normals[t * 3 + 2];
      }

      outRegionIds[t * 3 + v] = code;
    }

    // Barycentric coordinates per triangle vertex: (1,0,0), (0,1,0), (0,0,1)
    const bBase = t * 9;
    outBary[bBase] = 1;
    outBary[bBase + 4] = 1;
    outBary[bBase + 8] = 1;
  }

  const borderEdges = computeBorderEdgeAttributes(graph, faceRegions);

  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(outPositions, 3));
  geometry.setAttribute('normal', new T.BufferAttribute(outNormals, 3));
  geometry.setAttribute('aRegionId', new T.BufferAttribute(outRegionIds, 1));
  geometry.setAttribute('aBarycentric', new T.BufferAttribute(outBary, 3));
  geometry.setAttribute('aBorderEdges', new T.BufferAttribute(borderEdges, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return {geometry, graph, faceRegions, basePositions, baseIndices};
}

export class DetailInspectEngine implements DetailInspectEngineHandle {
  private readonly scene: T.Scene;
  private readonly camera: T.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly renderer: T.WebGLRenderer;
  private readonly atlas: Atlas;
  private readonly getPartGeometry: (partIndex: number) => T.BufferGeometry | undefined;
  private readonly onDirty: () => void;
  private callbacks: DetailInspectCallbacks;

  private readonly partIndexById = new Map<string, number>();
  private readonly partById = new Map<string, Part>();

  private root: T.Group | null = null;
  private ghostGroup: T.Group | null = null;
  private pinGroup: T.Group | null = null;
  private lightGroup: T.Group | null = null;
  private inspectKey: T.DirectionalLight | null = null;
  private inspectFill: T.DirectionalLight | null = null;
  private inspectRim: T.DirectionalLight | null = null;
  private highLodRoot: T.Object3D | null = null;
  private regionMetaTex: T.DataTexture | null = null;

  private records: SubMeshRecord[] = [];
  private pinVisuals: PinVisual[] = [];
  private disposableGeometries: T.BufferGeometry[] = [];
  private disposableMaterials: T.Material[] = [];
  private ghostDisposables: {geom: T.BufferGeometry; mat: T.MeshPhysicalMaterial; system: SystemId}[] = [];

  private currentTheme: StudioThemeConfig = getStudioTheme(DEFAULT_THEME_ID);
  private activeConfig: DetailInspectActivation | null = null;
  private layers: DetailInspectLayers = {
    showAllPins: false,
    showAttachments: false,
    showRelatedGhosts: false,
  };
  private studioTool: StudioToolConfig = {
    mode: 'orbit',
    activeRegionCode: 1,
    brushRadius: 0.018,
    angleThresholdDeg: 28,
  };

  private selectedDetailId: string | null = null;
  private hoveredDetailId: string | null = null;
  private hoveredRegionCode = 0;
  private hoveredSubMeshIdx = -1;

  private sessionCounter = 0;
  private savedBaseLights: {light: T.Light; intensity: number}[] = [];
  private savedMinDistance: number | null = null;
  private inspectRadius = 0.25;
  private inspectCenter = new T.Vector3();

  private cameraGlide: CameraGlide | null = null;
  private readonly onControlsStart = () => {
    this.cameraGlide = null;
  };

  private readonly raycaster = new T.Raycaster();
  private readonly pointerNdc = new T.Vector2();
  private isPaintingStroke = false;
  private lastStrokeSnapshot: Uint16Array | null = null;
  private undoStack: Uint16Array[] = [];
  private lastProjectedSignature = '';

  constructor(options: {
    scene: T.Scene;
    camera: T.PerspectiveCamera;
    controls: OrbitControls;
    renderer: T.WebGLRenderer;
    atlas: Atlas;
    getPartGeometry: (partIndex: number) => T.BufferGeometry | undefined;
    onDirty: () => void;
    callbacks: DetailInspectCallbacks;
  }) {
    this.scene = options.scene;
    this.camera = options.camera;
    this.controls = options.controls;
    this.renderer = options.renderer;
    this.atlas = options.atlas;
    this.getPartGeometry = options.getPartGeometry;
    this.onDirty = options.onDirty;
    this.callbacks = options.callbacks;

    this.atlas.parts.forEach((p, idx) => {
      this.partIndexById.set(p.id, idx);
      this.partById.set(p.id, p);
    });
    this.controls.addEventListener('start', this.onControlsStart);
  }

  public setCallbacks(callbacks: DetailInspectCallbacks): void {
    this.callbacks = callbacks;
  }

  public activate(activation: DetailInspectActivation): void {
    this.disposeSessionOnly();
    this.sessionCounter++;
    const sessionToken = this.sessionCounter;

    if (activation.theme) {
      this.currentTheme = activation.theme;
    }
    this.activeConfig = activation;
    this.layers = {...activation.layers};
    this.selectedDetailId = activation.selectedDetailId;
    this.hoveredDetailId = null;
    this.hoveredRegionCode = 0;
    this.hoveredSubMeshIdx = -1;
    this.undoStack = [];
    this.lastProjectedSignature = '';

    this.root = new T.Group();
    this.root.name = 'DetailInspectRoot';
    this.scene.add(this.root);

    this.regionMetaTex = createRegionMetaTexture();
    updateRegionMetaTexture(this.regionMetaTex, activation.data.details);

    const bounds = new T.Box3();
    const parts = activation.partIds
      .map(id => this.partById.get(id))
      .filter((p): p is Part => Boolean(p));

    const useFacePainting =
      Boolean(activation.data.faceRegionRle) ||
      (activation.studioMode && parts.length === 1) ||
      parts.length === 1;

    for (const part of parts) {
      const pIdx = this.partIndexById.get(part.id);
      if (pIdx === undefined) continue;
      const srcGeom = this.getPartGeometry(pIdx);
      if (!srcGeom) continue;

      const partBox = new T.Box3(
        new T.Vector3().fromArray(part.bounds[0]),
        new T.Vector3().fromArray(part.bounds[1]),
      );
      bounds.union(partBox);

      const matchingDetail =
        activation.data.details.find(d => d.partId === part.id) ?? null;

      const srcPosAttr = srcGeom.getAttribute('position') as T.BufferAttribute | undefined;
      const muscleFiber =
        usesFiberFrameForSystem(part.system) && srcPosAttr
          ? computeMuscleFiberFrame(
              srcPosAttr.array as ArrayLike<number>,
              srcPosAttr.count,
              pIdx,
            )
          : undefined;
      const tissueKind = classifyTissueKind(part.name, part.system);
      const tissueSeed = deterministicTissueSeed(pIdx);

      if (useFacePainting) {
        const triCount = srcGeom.getIndex()
          ? Math.floor(srcGeom.getIndex()!.count / 3)
          : Math.floor(srcGeom.getAttribute('position').count / 3);
        const rawRle =
          activation.data.partFaceRegionRle?.[part.id] ??
          (parts.length === 1 ? activation.data.faceRegionRle : undefined);
        const decoded = rawRle ? decodeFaceRegionsRle(rawRle, triCount) : undefined;
        const built = buildNonIndexedFaceGeometry(srcGeom, decoded);
        const mat = createDetailInspectMaterial(part.system, {
          hasFaceRegions: true,
          regionMetaTex: this.regionMetaTex,
          theme: this.currentTheme,
          muscleFiber,
          partName: part.name,
          tissueKind,
          tissueSeed,
        });
        const uniforms = mat.userData.inspectUniforms as InspectMaterialUniforms;
        uniforms.uShowStudioRegions.value = activation.studioMode ? 1 : 0;
        uniforms.uShowAttachments.value = this.layers.showAttachments ? 1 : 0;

        const mesh = new T.Mesh(built.geometry, mat);
        mesh.name = `InspectPart:${part.id}`;
        this.root.add(mesh);
        this.disposableGeometries.push(built.geometry);
        this.disposableMaterials.push(mat);

        this.records.push({
          mesh,
          material: mat,
          uniforms,
          part,
          detailId: matchingDetail?.id ?? null,
          regionCode: matchingDetail?.regionCode ?? 0,
          hasFaceRegions: true,
          graph: built.graph,
          faceRegions: built.faceRegions,
          basePositions: built.basePositions,
          baseIndices: built.baseIndices,
        });
      } else {
        const geomClone = srcGeom.clone();
        const mat = createDetailInspectMaterial(part.system, {
          hasFaceRegions: false,
          regionMetaTex: this.regionMetaTex,
          theme: this.currentTheme,
          muscleFiber,
          partName: part.name,
          tissueKind,
          tissueSeed,
        });
        const uniforms = mat.userData.inspectUniforms as InspectMaterialUniforms;
        const mesh = new T.Mesh(geomClone, mat);
        mesh.name = `InspectSubPart:${part.id}`;
        this.root.add(mesh);
        this.disposableGeometries.push(geomClone);
        this.disposableMaterials.push(mat);

        this.records.push({
          mesh,
          material: mat,
          uniforms,
          part,
          detailId: matchingDetail?.id ?? `part:${part.id}`,
          regionCode: matchingDetail?.regionCode ?? 0,
          hasFaceRegions: false,
        });
      }
    }

    if (bounds.isEmpty()) {
      bounds.set(new T.Vector3(-0.1, 0.75, -0.1), new T.Vector3(0.1, 0.95, 0.1));
    }
    bounds.getCenter(this.inspectCenter);
    const sphere = bounds.getBoundingSphere(new T.Sphere());
    this.inspectRadius = Math.max(0.004, sphere.radius);

    // Adjust zoom floor for close-up micro-landmark inspection (including inner ear ossicles & cochlea)
    if (this.savedMinDistance === null) {
      this.savedMinDistance = this.controls.minDistance;
    }
    this.controls.minDistance = Math.max(0.003, this.inspectRadius * 0.42);

    this.setupLighting(this.inspectCenter, this.inspectRadius);
    this.rebuildPins();
    this.syncUniformSelectionState();
    this.setLayers(this.layers);

    if (activation.data.highLodGlbUrl) {
      this.callbacks.onHighLodLoadingChange?.(true);
      void this.tryLoadHighLodGlb(
        activation.data.highLodGlbUrl,
        bounds.clone(),
        sessionToken,
      );
    } else {
      this.callbacks.onHighLodLoadingChange?.(false);
    }

    this.callbacks.onHandleReady?.(this);
    this.onDirty();
  }

  public updateDetailMetadata(
    data: ProInspectConceptData,
    detailLabels: Record<string, string>,
  ): void {
    if (!this.activeConfig) return;
    this.activeConfig = {
      ...this.activeConfig,
      data,
      detailLabels,
    };
    if (this.regionMetaTex) {
      updateRegionMetaTexture(this.regionMetaTex, data.details);
    }
    this.rebuildPins();
    this.syncUniformSelectionState();
    this.onDirty();
  }

  private async tryLoadHighLodGlb(
    url: string,
    targetBounds: T.Box3,
    sessionToken: number,
  ): Promise<void> {
    try {
      const {GLTFLoader} = await import('three/examples/jsm/loaders/GLTFLoader.js');
      if (sessionToken !== this.sessionCounter || !this.root) return;
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(resolveModelAssetUrl(url));
      if (sessionToken !== this.sessionCounter || !this.root) {
        this.disposeObjectTree(gltf.scene);
        return;
      }

      const glbBox = new T.Box3().setFromObject(gltf.scene);
      if (!glbBox.isEmpty() && !targetBounds.isEmpty()) {
        const glbSize = glbBox.getSize(new T.Vector3());
        const tgtSize = targetBounds.getSize(new T.Vector3());
        const maxGlb = Math.max(glbSize.x, glbSize.y, glbSize.z, 1e-5);
        const maxTgt = Math.max(tgtSize.x, tgtSize.y, tgtSize.z, 1e-5);
        const scale = maxTgt / maxGlb;
        gltf.scene.scale.multiplyScalar(scale);
        gltf.scene.updateMatrixWorld(true);
        const scaledBox = new T.Box3().setFromObject(gltf.scene);
        const shift = targetBounds
          .getCenter(new T.Vector3())
          .sub(scaledBox.getCenter(new T.Vector3()));
        gltf.scene.position.add(shift);
      }

      const system = this.activeConfig?.data.system ?? 'skeletal';
      gltf.scene.traverse(obj => {
        if (obj instanceof T.Mesh) {
          const posAttr = obj.geometry.getAttribute('position') as T.BufferAttribute | undefined;
          const muscleFiber =
            usesFiberFrameForSystem(system) && posAttr
              ? computeMuscleFiberFrame(
                  posAttr.array as ArrayLike<number>,
                  posAttr.count,
                  obj.name || obj.uuid,
                )
              : undefined;
          const mat = createDetailInspectMaterial(system, {
            hasFaceRegions: false,
            regionMetaTex: this.regionMetaTex ?? undefined,
            theme: this.currentTheme,
            muscleFiber,
            partName: obj.name || this.activeConfig?.conceptId || system,
            tissueSeed: deterministicTissueSeed(obj.name || obj.uuid),
          });
          obj.material = mat;
          this.disposableMaterials.push(mat);
          this.disposableGeometries.push(obj.geometry);
        }
      });

      // Hide fallback atlas meshes when High-LOD GLB is ready
      for (const rec of this.records) {
        rec.mesh.visible = false;
      }
      this.highLodRoot = gltf.scene;
      this.root.add(gltf.scene);
      this.onDirty();
    } catch {
      // High-LOD asset is optional; fallback to atlas.json mesh seamlessly.
    } finally {
      if (sessionToken === this.sessionCounter) {
        this.callbacks.onHighLodLoadingChange?.(false);
      }
    }
  }

  private setupLighting(center: T.Vector3, radius: number): void {
    const inspectLights = this.currentTheme.lighting.inspectLights;
    // Softly dim base directional lights so 3-point studio lighting sculpts surface relief
    this.savedBaseLights = [];
    this.scene.traverse(obj => {
      if (obj instanceof T.DirectionalLight) {
        this.savedBaseLights.push({light: obj, intensity: obj.intensity});
        obj.intensity *= inspectLights.baseLightDimFactor;
      }
    });

    this.lightGroup = new T.Group();
    this.lightGroup.name = 'DetailInspectLights';

    const d = Math.max(0.4, radius * 3.2);
    const key = new T.DirectionalLight(inspectLights.keyColor, inspectLights.keyIntensity);
    key.position.set(center.x - d * 0.9, center.y + d * 1.1, center.z + d * 1.15);
    key.target.position.copy(center);

    const fill = new T.DirectionalLight(inspectLights.fillColor, inspectLights.fillIntensity);
    fill.position.set(center.x + d * 1.1, center.y - d * 0.25, center.z + d * 0.85);
    fill.target.position.copy(center);

    const rim = new T.DirectionalLight(inspectLights.rimColor, inspectLights.rimIntensity);
    rim.position.set(center.x + d * 0.75, center.y + d * 0.65, center.z - d * 1.25);
    rim.target.position.copy(center);

    this.inspectKey = key;
    this.inspectFill = fill;
    this.inspectRim = rim;

    this.lightGroup.add(key, key.target, fill, fill.target, rim, rim.target);
    this.root?.add(this.lightGroup);
  }

  public setTheme(theme: StudioThemeConfig): void {
    this.currentTheme = theme;
    const {inspectLights, inspectVisuals} = theme.lighting;

    if (this.inspectKey) {
      this.inspectKey.color.setHex(inspectLights.keyColor);
      this.inspectKey.intensity = inspectLights.keyIntensity;
    }
    if (this.inspectFill) {
      this.inspectFill.color.setHex(inspectLights.fillColor);
      this.inspectFill.intensity = inspectLights.fillIntensity;
    }
    if (this.inspectRim) {
      this.inspectRim.color.setHex(inspectLights.rimColor);
      this.inspectRim.intensity = inspectLights.rimIntensity;
    }

    for (const pv of this.pinVisuals) {
      pv.stemMat.color.setHex(inspectVisuals.pinStemColor);
      pv.headMat.color.setHex(
        pv.detail.category === 'origin'
          ? inspectVisuals.pinHeadOrigin
          : pv.detail.category === 'insertion'
            ? inspectVisuals.pinHeadInsertion
            : inspectVisuals.pinHeadDefault,
      );
    }

    const darkFactor = muscleThemeDarkFactor(theme.polarity, theme.id);
    for (const rec of this.records) {
      rec.uniforms.uBorderStrength.value = inspectVisuals.borderStrength;
      rec.uniforms.uDimColor.value.setRGB(
        inspectVisuals.dimSiblingColor[0],
        inspectVisuals.dimSiblingColor[1],
        inspectVisuals.dimSiblingColor[2],
      );
      rec.uniforms.uMuscleThemeDark.value = darkFactor;
    }

    if (this.highLodRoot) {
      this.highLodRoot.traverse(obj => {
        if (obj instanceof T.Mesh && obj.material instanceof T.MeshPhysicalMaterial) {
          const uniforms = obj.material.userData.inspectUniforms as InspectMaterialUniforms | undefined;
          if (uniforms) {
            uniforms.uBorderStrength.value = inspectVisuals.borderStrength;
            uniforms.uDimColor.value.setRGB(
              inspectVisuals.dimSiblingColor[0],
              inspectVisuals.dimSiblingColor[1],
              inspectVisuals.dimSiblingColor[2],
            );
            uniforms.uMuscleThemeDark.value = darkFactor;
          }
        }
      });
    }

    for (const ghost of this.ghostDisposables) {
      applyGhostTheme(ghost.mat, ghost.system, theme);
    }

    this.onDirty();
  }

  private rebuildPins(): void {
    if (!this.root || !this.activeConfig) return;
    if (this.pinGroup) {
      this.disposePinVisuals();
      this.root.remove(this.pinGroup);
    }

    this.pinGroup = new T.Group();
    this.pinGroup.name = 'DetailInspectPins';
    this.root.add(this.pinGroup);
    this.pinVisuals = [];

    const stemLength = Math.max(0.008, this.inspectRadius * 0.085);
    const stemRadius = Math.max(0.0007, this.inspectRadius * 0.006);
    const headRadius = Math.max(0.0022, this.inspectRadius * 0.018);

    const visuals = this.currentTheme.lighting.inspectVisuals;
    const up = new T.Vector3(0, 1, 0);
    for (const detail of this.activeConfig.data.details) {
      if (!detail.pinLocalPos) continue;
      const pos = new T.Vector3(...detail.pinLocalPos);
      const normal = detail.pinNormal
        ? new T.Vector3(...detail.pinNormal).normalize()
        : pos.clone().sub(this.inspectCenter).normalize();
      if (normal.lengthSq() < 1e-6) normal.set(0, 0, 1);

      const stemGeom = new T.CylinderGeometry(stemRadius * 0.65, stemRadius, stemLength, 8);
      const headGeom = new T.SphereGeometry(headRadius, 12, 12);
      const stemMat = new T.MeshBasicMaterial({
        color: visuals.pinStemColor,
        transparent: true,
        opacity: 0.88,
      });
      const headMat = new T.MeshBasicMaterial({
        color:
          detail.category === 'origin'
            ? visuals.pinHeadOrigin
            : detail.category === 'insertion'
              ? visuals.pinHeadInsertion
              : visuals.pinHeadDefault,
        transparent: true,
        opacity: 0.96,
      });

      const stem = new T.Mesh(stemGeom, stemMat);
      const head = new T.Mesh(headGeom, headMat);
      const quat = new T.Quaternion().setFromUnitVectors(up, normal);

      stem.quaternion.copy(quat);
      stem.position.copy(pos).addScaledVector(normal, stemLength * 0.5);
      head.position.copy(pos).addScaledVector(normal, stemLength);

      this.pinGroup.add(stem, head);
      this.disposableGeometries.push(stemGeom, headGeom);
      this.disposableMaterials.push(stemMat, headMat);
      this.pinVisuals.push({detail, pos, normal, stem, head, stemMat, headMat});
    }
  }

  public setLayers(layers: DetailInspectLayers): void {
    this.layers = {...layers};
    for (const rec of this.records) {
      rec.uniforms.uShowAttachments.value = layers.showAttachments ? 1 : 0;
    }

    if (layers.showRelatedGhosts) {
      this.buildRelatedGhosts();
    } else {
      this.clearRelatedGhosts();
    }
    this.onDirty();
  }

  private buildRelatedGhosts(): void {
    if (!this.root || !this.activeConfig) return;
    if (this.ghostGroup) return;

    const selectedDetail = this.activeConfig.data.details.find(
      d => d.id === this.selectedDetailId,
    );
    const relatedIds = new Set<string>(selectedDetail?.relatedConceptIds ?? []);
    if (relatedIds.size === 0) {
      for (const r of this.activeConfig.data.relatedConceptIds ?? []) relatedIds.add(r);
      for (const d of this.activeConfig.data.details) {
        for (const r of d.relatedConceptIds) relatedIds.add(r);
      }
    }
    if (relatedIds.size === 0) return;

    const activePartSet = new Set(this.activeConfig.partIds);
    const conceptMap = new Map(this.atlas.concepts.map(c => [c.id, c]));
    this.ghostGroup = new T.Group();
    this.ghostGroup.name = 'RelatedGhostStructures';

    for (const cid of relatedIds) {
      const c = conceptMap.get(cid);
      if (!c) continue;
      for (const pid of c.elements) {
        if (activePartSet.has(pid)) continue;
        const pIdx = this.partIndexById.get(pid);
        const part = this.partById.get(pid);
        if (pIdx === undefined || !part) continue;
        const geom = this.getPartGeometry(pIdx);
        if (!geom) continue;
        const ghostGeom = geom.clone();
        const ghostMat = createDetailInspectMaterial(part.system, {
          hasFaceRegions: false,
          isGhost: true,
          theme: this.currentTheme,
        });
        const ghostMesh = new T.Mesh(ghostGeom, ghostMat);
        ghostMesh.renderOrder = 2;
        this.ghostGroup.add(ghostMesh);
        this.ghostDisposables.push({geom: ghostGeom, mat: ghostMat, system: part.system});
      }
    }

    this.root.add(this.ghostGroup);
  }

  private clearRelatedGhosts(): void {
    if (this.ghostGroup && this.root) {
      this.root.remove(this.ghostGroup);
    }
    this.ghostGroup = null;
    for (const {geom, mat} of this.ghostDisposables) {
      geom.dispose();
      mat.dispose();
    }
    this.ghostDisposables = [];
  }

  public setSelectedDetail(detailId: string | null, shouldFocusCamera: boolean): void {
    this.selectedDetailId = detailId;
    this.syncUniformSelectionState();
    if (this.layers.showRelatedGhosts) {
      this.clearRelatedGhosts();
      this.buildRelatedGhosts();
    }
    if (shouldFocusCamera && detailId) {
      this.focusOnDetail(detailId);
    }
    this.onDirty();
  }

  public setStudioTool(config: StudioToolConfig): void {
    this.studioTool = {...config};
    for (const rec of this.records) {
      rec.uniforms.uShowStudioRegions.value = this.activeConfig?.studioMode ? 1 : 0;
    }
    this.onDirty();
  }

  private syncUniformSelectionState(): void {
    if (!this.activeConfig) return;
    const selectedDetail = this.activeConfig.data.details.find(
      d => d.id === this.selectedDetailId,
    );
    const hoveredDetail = this.activeConfig.data.details.find(
      d => d.id === this.hoveredDetailId,
    );

    for (let i = 0; i < this.records.length; i++) {
      const rec = this.records[i];
      if (rec.hasFaceRegions) {
        rec.uniforms.uSelectedRegion.value = selectedDetail?.regionCode ?? 0;
        rec.uniforms.uHoveredRegion.value =
          this.hoveredRegionCode || hoveredDetail?.regionCode || 0;
        rec.uniforms.uSubMeshState.value = 0;
      } else {
        const isSelected = Boolean(
          this.selectedDetailId && rec.detailId === this.selectedDetailId,
        );
        const isHovered =
          i === this.hoveredSubMeshIdx ||
          Boolean(this.hoveredDetailId && rec.detailId === this.hoveredDetailId);
        if (isSelected) rec.uniforms.uSubMeshState.value = 2;
        else if (isHovered) rec.uniforms.uSubMeshState.value = 1;
        else if (this.selectedDetailId) rec.uniforms.uSubMeshState.value = 3;
        else rec.uniforms.uSubMeshState.value = 0;
      }
    }
  }

  private focusOnDetail(detailId: string): void {
    if (!this.activeConfig) return;
    const detail = this.activeConfig.data.details.find(d => d.id === detailId);
    if (!detail) return;
    if (!detail.pinLocalPos && (!detail.partId || detail.placementStatus === 'unplaced')) {
      return;
    }

    const focusPoint = new T.Vector3();
    let dir = new T.Vector3();

    if (detail.pinLocalPos) {
      focusPoint.set(...detail.pinLocalPos);
    } else if (detail.partId) {
      const p = this.partById.get(detail.partId);
      if (p) {
        focusPoint
          .fromArray(p.bounds[0])
          .add(new T.Vector3().fromArray(p.bounds[1]))
          .multiplyScalar(0.5);
      } else {
        focusPoint.copy(this.inspectCenter);
      }
    } else {
      focusPoint.copy(this.inspectCenter);
    }

    let endPos: T.Vector3;
    if (detail.idealCameraOffset) {
      endPos = focusPoint.clone().add(new T.Vector3(...detail.idealCameraOffset));
    } else {
      if (detail.pinNormal) {
        dir.set(...detail.pinNormal).normalize();
      } else {
        dir = this.camera.position.clone().sub(this.controls.target).normalize();
      }
      if (dir.lengthSq() < 1e-6) dir.set(0, 0.2, 1).normalize();
      const focusDist = Math.max(
        this.controls.minDistance * 1.45,
        Math.min(this.inspectRadius * 2.1, this.camera.position.distanceTo(this.controls.target)),
      );
      endPos = focusPoint.clone().addScaledVector(dir, focusDist);
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      this.controls.target.copy(focusPoint);
      this.camera.position.copy(endPos);
      this.controls.update();
      this.onDirty();
      return;
    }

    this.cameraGlide = {
      startPos: this.camera.position.clone(),
      endPos,
      startTarget: this.controls.target.clone(),
      endTarget: focusPoint,
      elapsed: 0,
      duration: 0.45,
    };
    this.onDirty();
  }

  public handlePointerDown(clientX: number, clientY: number, button: number): boolean {
    if (button !== 0 || !this.activeConfig) return false;
    if (!this.activeConfig.studioMode || this.studioTool.mode === 'orbit') {
      return false;
    }

    const hit = this.raycastInspectMeshes(clientX, clientY);
    if (!hit) return false;

    const {rec, intersect} = hit;
    if (
      (this.studioTool.mode === 'paint' || this.studioTool.mode === 'erase') &&
      rec.hasFaceRegions &&
      rec.faceRegions &&
      rec.graph &&
      intersect.faceIndex !== undefined
    ) {
      this.isPaintingStroke = true;
      this.lastStrokeSnapshot = new Uint16Array(rec.faceRegions);
      this.controls.enableRotate = false;
      const targetCode =
        this.studioTool.mode === 'erase' ? 0 : this.studioTool.activeRegionCode;
      const modified = paintTrianglesInRadius(
        rec.graph,
        [intersect.point.x, intersect.point.y, intersect.point.z],
        intersect.faceIndex,
        this.studioTool.brushRadius,
        this.studioTool.angleThresholdDeg,
        targetCode,
        rec.faceRegions,
      );
      if (modified > 0) this.refreshRecordGeometryBuffers(rec);
      return true;
    }

    if (
      this.studioTool.mode === 'flood' &&
      rec.hasFaceRegions &&
      rec.faceRegions &&
      rec.graph &&
      intersect.faceIndex !== undefined
    ) {
      this.undoStack.push(new Uint16Array(rec.faceRegions));
      const modified = angleAwareFloodFill(
        rec.graph,
        intersect.faceIndex,
        this.studioTool.angleThresholdDeg,
        this.studioTool.activeRegionCode,
        rec.faceRegions,
      );
      if (modified > 0) {
        this.refreshRecordGeometryBuffers(rec);
        this.callbacks.onStudioBrushCommit?.(
          new Uint16Array(rec.faceRegions),
          rec.basePositions ?? new Float32Array(0),
          rec.baseIndices ?? null,
        );
      }
      return true;
    }

    if (this.studioTool.mode === 'pin') {
      const worldNormal = intersect.face
        ? intersect.face.normal
            .clone()
            .transformDirection(rec.mesh.matrixWorld)
            .normalize()
        : new T.Vector3(0, 0, 1);
      const offset = this.camera.position.clone().sub(intersect.point);
      this.callbacks.onStudioPinPlace?.({
        pinLocalPos: [
          Number(intersect.point.x.toFixed(6)),
          Number(intersect.point.y.toFixed(6)),
          Number(intersect.point.z.toFixed(6)),
        ],
        pinNormal: [
          Number(worldNormal.x.toFixed(5)),
          Number(worldNormal.y.toFixed(5)),
          Number(worldNormal.z.toFixed(5)),
        ],
        idealCameraOffset: [
          Number(offset.x.toFixed(5)),
          Number(offset.y.toFixed(5)),
          Number(offset.z.toFixed(5)),
        ],
        partId: rec.part.id,
      });
      return true;
    }

    return false;
  }

  public handlePointerMove(clientX: number, clientY: number, buttons: number): void {
    if (!this.activeConfig) return;

    if (this.isPaintingStroke && (buttons & 1) === 1) {
      const hit = this.raycastInspectMeshes(clientX, clientY);
      if (hit && hit.rec.hasFaceRegions && hit.rec.faceRegions && hit.rec.graph && hit.intersect.faceIndex !== undefined) {
        const targetCode =
          this.studioTool.mode === 'erase' ? 0 : this.studioTool.activeRegionCode;
        const modified = paintTrianglesInRadius(
          hit.rec.graph,
          [hit.intersect.point.x, hit.intersect.point.y, hit.intersect.point.z],
          hit.intersect.faceIndex,
          this.studioTool.brushRadius,
          this.studioTool.angleThresholdDeg,
          targetCode,
          hit.rec.faceRegions,
        );
        if (modified > 0) this.refreshRecordGeometryBuffers(hit.rec);
      }
      return;
    }

    if (buttons !== 0) return;

    const hit = this.raycastInspectMeshes(clientX, clientY);
    if (!hit) {
      if (this.hoveredRegionCode !== 0 || this.hoveredSubMeshIdx !== -1 || this.hoveredDetailId !== null) {
        this.hoveredRegionCode = 0;
        this.hoveredSubMeshIdx = -1;
        this.hoveredDetailId = null;
        this.syncUniformSelectionState();
        this.callbacks.onHoverDetail?.(null);
        this.renderer.domElement.style.cursor = 'grab';
        this.onDirty();
      }
      return;
    }

    const {rec, recIdx, intersect} = hit;
    let nextRegion = 0;
    let nextDetailId: string | null = null;
    let nextSubIdx = -1;

    if (rec.hasFaceRegions && rec.faceRegions && intersect.faceIndex !== undefined) {
      nextRegion = rec.faceRegions[intersect.faceIndex] ?? 0;
      if (nextRegion > 0) {
        nextDetailId =
          this.activeConfig.data.details.find(d => d.regionCode === nextRegion)?.id ?? null;
      }
    } else {
      nextSubIdx = recIdx;
      nextDetailId = rec.detailId;
    }

    if (
      nextRegion !== this.hoveredRegionCode ||
      nextSubIdx !== this.hoveredSubMeshIdx ||
      nextDetailId !== this.hoveredDetailId
    ) {
      this.hoveredRegionCode = nextRegion;
      this.hoveredSubMeshIdx = nextSubIdx;
      this.hoveredDetailId = nextDetailId;
      this.syncUniformSelectionState();
      this.callbacks.onHoverDetail?.(nextDetailId);
      this.renderer.domElement.style.cursor = nextDetailId ? 'pointer' : 'grab';
      this.onDirty();
    }
  }

  public handlePointerUp(
    clientX: number,
    clientY: number,
    isTap: boolean,
  ): boolean {
    if (this.isPaintingStroke) {
      this.isPaintingStroke = false;
      this.controls.enableRotate = true;
      const rec = this.records.find(r => r.hasFaceRegions && r.faceRegions);
      if (rec?.faceRegions && this.lastStrokeSnapshot) {
        this.undoStack.push(this.lastStrokeSnapshot);
        this.lastStrokeSnapshot = null;
        this.callbacks.onStudioBrushCommit?.(
          new Uint16Array(rec.faceRegions),
          rec.basePositions ?? new Float32Array(0),
          rec.baseIndices ?? null,
        );
      }
      return true;
    }

    if (!isTap || !this.activeConfig) return false;
    if (this.activeConfig.studioMode && this.studioTool.mode !== 'orbit') {
      return true;
    }

    const hit = this.raycastInspectMeshes(clientX, clientY);
    if (!hit) return false;

    const {rec, intersect} = hit;
    let detailId: string | null = null;

    if (rec.hasFaceRegions && rec.faceRegions && intersect.faceIndex !== undefined) {
      const code = rec.faceRegions[intersect.faceIndex] ?? 0;
      if (code > 0) {
        detailId =
          this.activeConfig.data.details.find(d => d.regionCode === code)?.id ?? null;
      }
    } else {
      detailId = rec.detailId;
    }

    if (detailId) {
      this.setSelectedDetail(detailId, false);
      this.callbacks.onSelectDetail?.(detailId);
      return true;
    }
    return false;
  }

  private raycastInspectMeshes(
    clientX: number,
    clientY: number,
  ): {rec: SubMeshRecord; recIdx: number; intersect: T.Intersection} | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    let bestDist = Infinity;
    let best: {rec: SubMeshRecord; recIdx: number; intersect: T.Intersection} | null = null;

    for (let i = 0; i < this.records.length; i++) {
      const rec = this.records[i];
      if (!rec.mesh.visible) continue;
      const hits = this.raycaster.intersectObject(rec.mesh, false);
      if (hits[0] && hits[0].distance < bestDist) {
        bestDist = hits[0].distance;
        best = {rec, recIdx: i, intersect: hits[0]};
      }
    }
    return best;
  }

  private refreshRecordGeometryBuffers(rec: SubMeshRecord): void {
    if (!rec.graph || !rec.faceRegions) return;
    const regionAttr = rec.mesh.geometry.getAttribute('aRegionId') as T.BufferAttribute;
    const borderAttr = rec.mesh.geometry.getAttribute('aBorderEdges') as T.BufferAttribute;
    const triCount = rec.graph.triangleCount;

    const rArr = regionAttr.array as Float32Array;
    for (let t = 0; t < triCount; t++) {
      const code = rec.faceRegions[t] ?? 0;
      rArr[t * 3] = code;
      rArr[t * 3 + 1] = code;
      rArr[t * 3 + 2] = code;
    }
    regionAttr.needsUpdate = true;

    const nextBorders = computeBorderEdgeAttributes(rec.graph, rec.faceRegions);
    (borderAttr.array as Float32Array).set(nextBorders);
    borderAttr.needsUpdate = true;
    this.onDirty();
  }

  public getExportSnapshot(): DetailInspectSnapshot | null {
    const rec = this.records.find(r => r.hasFaceRegions && r.faceRegions && r.basePositions);
    if (!rec || !rec.faceRegions || !rec.basePositions || !rec.graph) return null;
    return {
      partId: rec.part.id,
      triangleCount: rec.graph.triangleCount,
      faceRegions: new Uint16Array(rec.faceRegions),
      positions: rec.basePositions,
      indices: rec.baseIndices ?? null,
    };
  }

  public applyFaceRegions(regions: Uint16Array): void {
    const rec = this.records.find(r => r.hasFaceRegions && r.faceRegions);
    if (!rec || !rec.faceRegions) return;
    rec.faceRegions.set(regions.subarray(0, rec.faceRegions.length));
    this.refreshRecordGeometryBuffers(rec);
  }

  public undoStudioPaint(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.applyFaceRegions(prev);
    const rec = this.records.find(r => r.hasFaceRegions && r.faceRegions);
    if (rec?.faceRegions) {
      this.callbacks.onStudioBrushCommit?.(
        new Uint16Array(rec.faceRegions),
        rec.basePositions ?? new Float32Array(0),
        rec.baseIndices ?? null,
      );
    }
    return true;
  }

  public canUndoStudioPaint(): boolean {
    return this.undoStack.length > 0;
  }

  public getCurrentCameraOffsetForPoint(
    point: [number, number, number],
  ): [number, number, number] | null {
    const offset = this.camera.position
      .clone()
      .sub(new T.Vector3(point[0], point[1], point[2]));
    return [
      Number(offset.x.toFixed(5)),
      Number(offset.y.toFixed(5)),
      Number(offset.z.toFixed(5)),
    ];
  }

  public tick(dt: number): void {
    if (!this.activeConfig) return;

    if (this.cameraGlide) {
      this.cameraGlide.elapsed += Math.min(dt, 0.05);
      const rawT = Math.min(1, this.cameraGlide.elapsed / this.cameraGlide.duration);
      // Cubic ease-in-out
      const ease =
        rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

      this.controls.target.lerpVectors(
        this.cameraGlide.startTarget,
        this.cameraGlide.endTarget,
        ease,
      );
      this.camera.position.lerpVectors(
        this.cameraGlide.startPos,
        this.cameraGlide.endPos,
        ease,
      );
      this.controls.update();
      this.onDirty();

      if (rawT >= 1) {
        this.cameraGlide = null;
      }
    }

    this.projectPins();
  }

  private projectPins(): void {
    if (!this.activeConfig || !this.callbacks.onPinsProjected) return;
    const width = this.renderer.domElement.clientWidth;
    const height = this.renderer.domElement.clientHeight;
    if (width <= 0 || height <= 0) return;

    const camPos: [number, number, number] = [
      this.camera.position.x,
      this.camera.position.y,
      this.camera.position.z,
    ];
    const projectedVec = new T.Vector3();
    const out: ProjectedPin[] = [];

    for (const pv of this.pinVisuals) {
      const isSelected = pv.detail.id === this.selectedDetailId;
      const isHovered = pv.detail.id === this.hoveredDetailId;
      const shouldShowPin =
        this.activeConfig.studioMode ||
        this.layers.showAllPins ||
        isSelected;

      const occ = evaluatePinOcclusion(
        [pv.pos.x, pv.pos.y, pv.pos.z],
        [pv.normal.x, pv.normal.y, pv.normal.z],
        camPos,
      );

      const finalOpacity = shouldShowPin
        ? isSelected
          ? Math.max(0.45, occ.opacity)
          : occ.opacity
        : 0;
      const visible = shouldShowPin && (occ.visible || isSelected);

      pv.stem.visible = visible;
      pv.head.visible = visible;
      pv.stemMat.opacity = finalOpacity * 0.85;
      pv.headMat.opacity = finalOpacity;
      pv.head.scale.setScalar(isSelected ? 1.35 : isHovered ? 1.2 : 1.0);

      if (!visible) continue;

      projectedVec.copy(pv.head.position).project(this.camera);
      if (projectedVec.z < -1 || projectedVec.z > 1) continue;

      const x = Math.round(((projectedVec.x + 1) * width) / 2);
      const y = Math.round(((1 - projectedVec.y) * height) / 2);
      projectedVec.copy(pv.pos).project(this.camera);
      const anchorX = Math.round(((projectedVec.x + 1) * width) / 2);
      const anchorY = Math.round(((1 - projectedVec.y) * height) / 2);
      out.push({
        detailId: pv.detail.id,
        x,
        y,
        anchorX,
        anchorY,
        opacity: Number(finalOpacity.toFixed(2)),
        visible: true,
        selected: isSelected,
        hovered: isHovered,
        label: this.activeConfig.detailLabels[pv.detail.id] ?? pv.detail.nameEn,
        category: pv.detail.category,
      });
    }

    const sig = out
      .map(p => `${p.detailId}:${p.x},${p.y},${p.anchorX ?? 0},${p.anchorY ?? 0},${p.opacity},${p.selected ? 1 : 0},${p.hovered ? 1 : 0}`)
      .join('|');
    if (sig !== this.lastProjectedSignature) {
      this.lastProjectedSignature = sig;
      this.callbacks.onPinsProjected(out);
    }
  }

  private disposePinVisuals(): void {
    this.pinVisuals = [];
  }

  private disposeObjectTree(obj: T.Object3D): void {
    obj.traverse(child => {
      if (child instanceof T.Mesh) {
        child.geometry.dispose();
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach(m => m.dispose());
      }
    });
  }

  private disposeSessionOnly(): void {
    this.cameraGlide = null;
    this.isPaintingStroke = false;
    this.lastStrokeSnapshot = null;
    this.undoStack = [];
    this.controls.enableRotate = true;

    this.clearRelatedGhosts();
    this.disposePinVisuals();

    if (this.highLodRoot) {
      this.disposeObjectTree(this.highLodRoot);
      this.highLodRoot = null;
    }

    if (this.root) {
      this.scene.remove(this.root);
      this.root = null;
    }
    this.ghostGroup = null;
    this.pinGroup = null;
    this.lightGroup = null;
    this.inspectKey = null;
    this.inspectFill = null;
    this.inspectRim = null;

    for (const g of this.disposableGeometries) g.dispose();
    for (const m of this.disposableMaterials) m.dispose();
    this.disposableGeometries = [];
    this.disposableMaterials = [];
    this.records = [];

    if (this.regionMetaTex) {
      this.regionMetaTex.dispose();
      this.regionMetaTex = null;
    }

    for (const {light, intensity} of this.savedBaseLights) {
      light.intensity = intensity;
    }
    this.savedBaseLights = [];

    if (this.savedMinDistance !== null) {
      this.controls.minDistance = this.savedMinDistance;
      this.savedMinDistance = null;
    }

    this.activeConfig = null;
    if (this.lastProjectedSignature !== '') {
      this.lastProjectedSignature = '';
      this.callbacks.onPinsProjected?.([]);
    }
    this.callbacks.onHandleReady?.(null);
    this.callbacks.onHighLodLoadingChange?.(false);
    this.onDirty();
  }

  public dispose(): void {
    this.sessionCounter++;
    this.disposeSessionOnly();
    this.controls.removeEventListener('start', this.onControlsStart);
  }
}
