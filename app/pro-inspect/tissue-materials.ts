import * as T from 'three';
import type {SystemId} from '../anatomy';
import type {StudioThemeConfig} from '../theme';
import {
  muscleThemeDarkFactor,
  type MuscleFiberFrame,
} from '../muscle-fiber';
import {
  classifyTissueKind,
  deterministicTissueSeed,
  getInspectTissueOverrides,
  getTissueShaderSnippets,
  type TissueKindCode,
} from '../tissue-shading';
import type {DetailCategory} from './types';

export interface TissueMaterialPreset {
  color: string;
  roughness: number;
  metalness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  sheen: number;
  sheenRoughness: number;
  sheenColor: string;
  highlightTint: string;
  borderColor: string;
}

export const TISSUE_MATERIAL_PRESETS: Record<SystemId, TissueMaterialPreset> = {
  skeletal: {
    color: '#e5dcc2',
    roughness: 0.44,
    metalness: 0.04,
    clearcoat: 0.14,
    clearcoatRoughness: 0.55,
    sheen: 0.12,
    sheenRoughness: 0.6,
    sheenColor: '#f6f0de',
    highlightTint: '#36979e',
    borderColor: '#1e6e78',
  },
  muscular: {
    color: '#9b443d',
    roughness: 0.46,
    metalness: 0.03,
    clearcoat: 0.20,
    clearcoatRoughness: 0.44,
    sheen: 0.22,
    sheenRoughness: 0.56,
    sheenColor: '#cf7d72',
    highlightTint: '#ebb54b',
    borderColor: '#ffd478',
  },
  cardiac: {
    color: '#b05651',
    roughness: 0.31,
    metalness: 0.04,
    clearcoat: 0.46,
    clearcoatRoughness: 0.24,
    sheen: 0.35,
    sheenRoughness: 0.4,
    sheenColor: '#e28f88',
    highlightTint: '#4cc4b5',
    borderColor: '#86f2e2',
  },
  digestive: {
    color: '#bc8867',
    roughness: 0.34,
    metalness: 0.02,
    clearcoat: 0.42,
    clearcoatRoughness: 0.28,
    sheen: 0.25,
    sheenRoughness: 0.52,
    sheenColor: '#e0b79b',
    highlightTint: '#38a39f',
    borderColor: '#7be0dc',
  },
  respiratory: {
    color: '#bc848e',
    roughness: 0.42,
    metalness: 0.02,
    clearcoat: 0.28,
    clearcoatRoughness: 0.38,
    sheen: 0.3,
    sheenRoughness: 0.5,
    sheenColor: '#e4b7bf',
    highlightTint: '#3aa39a',
    borderColor: '#8ae8df',
  },
  nervous: {
    color: '#dcb968',
    roughness: 0.37,
    metalness: 0.04,
    clearcoat: 0.32,
    clearcoatRoughness: 0.32,
    sheen: 0.28,
    sheenRoughness: 0.45,
    sheenColor: '#f5df9c',
    highlightTint: '#48a4c7',
    borderColor: '#8be0ff',
  },
  arterial: {
    color: '#c2463d',
    roughness: 0.29,
    metalness: 0.05,
    clearcoat: 0.5,
    clearcoatRoughness: 0.22,
    sheen: 0.32,
    sheenRoughness: 0.38,
    sheenColor: '#ee8980',
    highlightTint: '#f2c864',
    borderColor: '#ffe18c',
  },
  venous: {
    color: '#4c79a0',
    roughness: 0.32,
    metalness: 0.05,
    clearcoat: 0.44,
    clearcoatRoughness: 0.26,
    sheen: 0.28,
    sheenRoughness: 0.42,
    sheenColor: '#8eb6d8',
    highlightTint: '#6bd1c8',
    borderColor: '#a6f4ec',
  },
  connective: {
    color: '#b4c9c0',
    roughness: 0.38,
    metalness: 0.03,
    clearcoat: 0.24,
    clearcoatRoughness: 0.42,
    sheen: 0.46,
    sheenRoughness: 0.36,
    sheenColor: '#e4f0eb',
    highlightTint: '#2f8a96',
    borderColor: '#5ec9d6',
  },
  sensory: {
    color: '#a9c4cc',
    roughness: 0.26,
    metalness: 0.05,
    clearcoat: 0.58,
    clearcoatRoughness: 0.18,
    sheen: 0.25,
    sheenRoughness: 0.35,
    sheenColor: '#dcf0f6',
    highlightTint: '#3694a8',
    borderColor: '#7be0f5',
  },
  urinary: {
    color: '#b5725b',
    roughness: 0.33,
    metalness: 0.03,
    clearcoat: 0.4,
    clearcoatRoughness: 0.28,
    sheen: 0.26,
    sheenRoughness: 0.45,
    sheenColor: '#d99f8c',
    highlightTint: '#3da89c',
    borderColor: '#83ede1',
  },
  reproductive: {
    color: '#be9a91',
    roughness: 0.37,
    metalness: 0.03,
    clearcoat: 0.3,
    clearcoatRoughness: 0.36,
    sheen: 0.28,
    sheenRoughness: 0.48,
    sheenColor: '#dfc2bb',
    highlightTint: '#3a9d98',
    borderColor: '#7ce5df',
  },
  endocrine: {
    color: '#c69a94',
    roughness: 0.35,
    metalness: 0.03,
    clearcoat: 0.36,
    clearcoatRoughness: 0.3,
    sheen: 0.3,
    sheenRoughness: 0.44,
    sheenColor: '#e5c2bd',
    highlightTint: '#369aa6',
    borderColor: '#7ce1ed',
  },
  lymphatic: {
    color: '#829f78',
    roughness: 0.4,
    metalness: 0.03,
    clearcoat: 0.28,
    clearcoatRoughness: 0.36,
    sheen: 0.25,
    sheenRoughness: 0.46,
    sheenColor: '#b7cfaf',
    highlightTint: '#48b39c',
    borderColor: '#91f0dc',
  },
  integumentary: {
    color: '#c29f82',
    roughness: 0.54,
    metalness: 0.01,
    clearcoat: 0.08,
    clearcoatRoughness: 0.65,
    sheen: 0.18,
    sheenRoughness: 0.72,
    sheenColor: '#e4c7af',
    highlightTint: '#3b8f9c',
    borderColor: '#78d3e0',
  },
};

export const REGION_PALETTE = [
  '#3897a1',
  '#cf6a4c',
  '#4f86c6',
  '#9c68b8',
  '#4fa36b',
  '#c9963b',
  '#c8587e',
  '#5d7b8c',
  '#7ba842',
  '#b66452',
];

export interface InspectMaterialUniforms {
  uHoveredRegion: {value: number};
  uSelectedRegion: {value: number};
  uShowAttachments: {value: number};
  uShowStudioRegions: {value: number};
  uSubMeshState: {value: number}; // 0 = normal, 1 = hovered, 2 = selected, 3 = dimmed sibling
  uHighlightTint: {value: T.Color};
  uBorderColor: {value: T.Color};
  uBorderStrength: {value: number};
  uDimColor: {value: T.Color};
  uRegionMetaTex: {value: T.DataTexture};
  uMuscleThemeDark: {value: number};
  uTissueThemeDark: {value: number};
  uTissueKind: {value: number};
  uTissueSeed: {value: number};
  uFiberAxis?: {value: T.Vector4};
  uFiberOrigin?: {value: T.Vector4};
  uFiberWide?: {value: T.Vector4};
}

export function createRegionMetaTexture(): T.DataTexture {
  const data = new Uint8Array(256 * 4);
  const tex = new T.DataTexture(data, 256, 1, T.RGBAFormat);
  tex.minFilter = T.NearestFilter;
  tex.magFilter = T.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

export function updateRegionMetaTexture(
  tex: T.DataTexture,
  details: readonly {regionCode: number; category: DetailCategory}[],
): void {
  const data = tex.image.data as unknown as Uint8Array;
  data.fill(0);
  const c = new T.Color();

  for (const item of details) {
    const code = Math.max(0, Math.min(255, item.regionCode | 0));
    if (code === 0) continue;
    const hex = REGION_PALETTE[(code - 1) % REGION_PALETTE.length];
    c.set(hex);
    const offset = code * 4;
    data[offset] = Math.round(c.r * 255);
    data[offset + 1] = Math.round(c.g * 255);
    data[offset + 2] = Math.round(c.b * 255);
    // Alpha channel encodes attachment role:
    // 100 = origin (red), 200 = insertion (teal-blue), 255 = standard region
    data[offset + 3] =
      item.category === 'origin' ? 100 : item.category === 'insertion' ? 200 : 255;
  }

  tex.needsUpdate = true;
}

export function applyGhostTheme(
  material: T.MeshPhysicalMaterial,
  system: SystemId,
  theme?: StudioThemeConfig,
): void {
  const preset = TISSUE_MATERIAL_PRESETS[system] ?? TISSUE_MATERIAL_PRESETS.skeletal;
  const visuals = theme?.lighting.inspectVisuals;
  const tint = visuals?.ghostTint ?? '#dce3e8';
  const lerpAmount = visuals?.ghostLerp ?? 0.25;
  material.color.set(preset.color).lerp(new T.Color(tint), lerpAmount);
  material.opacity = visuals?.ghostOpacity ?? 0.24;
  material.emissive.setHex(visuals?.ghostEmissive ?? 0x000000);
  material.emissiveIntensity = visuals?.ghostEmissiveIntensity ?? 0;
  material.needsUpdate = true;
}

export function createDetailInspectMaterial(
  system: SystemId,
  options: {
    hasFaceRegions: boolean;
    isGhost?: boolean;
    regionMetaTex?: T.DataTexture;
    theme?: StudioThemeConfig;
    muscleFiber?: MuscleFiberFrame;
    partName?: string;
    tissueKind?: TissueKindCode;
    tissueSeed?: number;
  },
): T.MeshPhysicalMaterial {
  const preset = TISSUE_MATERIAL_PRESETS[system] ?? TISSUE_MATERIAL_PRESETS.skeletal;

  if (options.isGhost) {
    const ghostMaterial = new T.MeshPhysicalMaterial({
      color: preset.color,
      roughness: Math.min(0.85, preset.roughness + 0.15),
      metalness: 0.02,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: T.DoubleSide,
    });
    applyGhostTheme(ghostMaterial, system, options.theme);
    return ghostMaterial;
  }

  const tissueKind = options.tissueKind ?? classifyTissueKind(options.partName ?? '', system);
  const tissueSeed = options.tissueSeed ?? deterministicTissueSeed(options.partName ?? system);
  const overrides = getInspectTissueOverrides(tissueKind);

  const material = new T.MeshPhysicalMaterial({
    color: overrides.color ?? preset.color,
    roughness: overrides.roughness ?? preset.roughness,
    metalness: preset.metalness,
    clearcoat: overrides.clearcoat ?? preset.clearcoat,
    clearcoatRoughness: overrides.clearcoatRoughness ?? preset.clearcoatRoughness,
    sheen: overrides.sheen ?? preset.sheen,
    sheenRoughness: preset.sheenRoughness,
    sheenColor: new T.Color(overrides.sheenColor ?? preset.sheenColor),
    side: T.DoubleSide,
  });

  const sharedTex = options.regionMetaTex ?? createRegionMetaTexture();
  const visuals = options.theme?.lighting.inspectVisuals;
  const dimRgb = visuals?.dimSiblingColor ?? [0.68, 0.71, 0.74];
  const snippets = getTissueShaderSnippets(system);
  const isMuscle = system === 'muscular';
  const hasTissueShader = system !== 'integumentary';
  const hasFiberFrame = snippets.needsFiberFrame && Boolean(options.muscleFiber);
  const darkFactor = options.theme
    ? muscleThemeDarkFactor(options.theme.polarity, options.theme.id)
    : 0;
  const darkUniform = {value: darkFactor};
  const uniforms: InspectMaterialUniforms = {
    uHoveredRegion: {value: 0},
    uSelectedRegion: {value: 0},
    uShowAttachments: {value: 0},
    uShowStudioRegions: {value: 0},
    uSubMeshState: {value: 0},
    uHighlightTint: {value: new T.Color(preset.highlightTint)},
    uBorderColor: {value: new T.Color(preset.borderColor)},
    uBorderStrength: {value: visuals?.borderStrength ?? 0.45},
    uDimColor: {value: new T.Color(dimRgb[0], dimRgb[1], dimRgb[2])},
    uRegionMetaTex: {value: sharedTex},
    uMuscleThemeDark: darkUniform,
    uTissueThemeDark: darkUniform,
    uTissueKind: {value: tissueKind},
    uTissueSeed: {value: tissueSeed},
    ...(hasFiberFrame && options.muscleFiber
      ? {
          uFiberAxis: {
            value: new T.Vector4(
              options.muscleFiber.axis[0],
              options.muscleFiber.axis[1],
              options.muscleFiber.axis[2],
              options.muscleFiber.tendonStrength,
            ),
          },
          uFiberOrigin: {
            value: new T.Vector4(
              options.muscleFiber.origin[0],
              options.muscleFiber.origin[1],
              options.muscleFiber.origin[2],
              options.muscleFiber.invLength,
            ),
          },
          uFiberWide: {
            value: new T.Vector4(
              options.muscleFiber.wide[0],
              options.muscleFiber.wide[1],
              options.muscleFiber.wide[2],
              options.muscleFiber.seed,
            ),
          },
        }
      : {}),
  };
  material.userData.inspectUniforms = uniforms;
  material.customProgramCacheKey = () =>
    `${options.hasFaceRegions ? 'detail-inspect-face-v4' : 'detail-inspect-submesh-v4'}-${system}${hasFiberFrame ? '-fiber' : ''}`;

  const useTissueVert = hasTissueShader && !isMuscle;
  const fiberVertPars = hasFiberFrame
    ? `uniform vec4 uFiberAxis;\nuniform vec4 uFiberOrigin;\nuniform vec4 uFiberWide;\nvarying vec3 vFiberCoord;\nvarying vec3 vFiberMeta;\nvarying vec3 vFiberAcrossView;\n`
    : '';
  const tissueVertPars = useTissueVert
    ? `uniform float uTissueKind;\nuniform float uTissueSeed;\nvarying float vTissueKind;\nvarying float vTissueSeed;\nvarying vec3 vTissueObjPos;\n`
    : '';
  const fiberVertBody = hasFiberFrame
    ? `
    vec3 mfAxis = normalize(uFiberAxis.xyz);
    vec3 mfWide = normalize(uFiberWide.xyz);
    vec3 mfThin = normalize(cross(mfAxis, mfWide));
    vec3 mfRel = position - uFiberOrigin.xyz;
    float mfAxialV = clamp(dot(mfRel, mfAxis) * uFiberOrigin.w, 0.0, 1.0);
    vFiberCoord = vec3(dot(mfRel, mfWide), dot(mfRel, mfThin), mfAxialV);
    float mfNw = abs(dot(objectNormal, mfWide));
    float mfNt = abs(dot(objectNormal, mfThin));
    float mfBlendWV = smoothstep(0.18, 0.82, mfNt / max(mfNw + mfNt, 1e-4));
    vFiberMeta = vec3(mfBlendWV, uFiberAxis.w, uFiberWide.w);
    vec3 mfAcrossObj = normalize(mix(mfThin, mfWide, mfBlendWV));
    vFiberAcrossView = normalMatrix * mfAcrossObj;`
    : '';
  const tissueVertBody = useTissueVert
    ? `\nvTissueKind = uTissueKind;\nvTissueSeed = uTissueSeed;\nvTissueObjPos = position;`
    : '';
  const extraVertPars = `${fiberVertPars}${tissueVertPars}`;
  const extraVertBody = `${fiberVertBody}${tissueVertBody}`;
  const activeFragPars = (hasTissueShader && (!snippets.needsFiberFrame || hasFiberFrame))
    ? snippets.fragPars
    : '';
  const activeColor = activeFragPars ? snippets.colorSnippet : '';
  const activeRoughness = activeFragPars ? snippets.roughnessSnippet : '';
  const activeNormal = activeFragPars ? snippets.normalSnippet : '';
  const activeEmissive = activeFragPars
    ? isMuscle
      ? `${snippets.emissiveSnippet}\ntotalEmissiveRadiance += mfRimCol * mfRim * mfRimScale;`
      : `float tsPartSelectedMask = 0.0;\n${snippets.emissiveSnippet}`
    : '';

  material.onBeforeCompile = shader => {
    shader.uniforms.uHoveredRegion = uniforms.uHoveredRegion;
    shader.uniforms.uSelectedRegion = uniforms.uSelectedRegion;
    shader.uniforms.uShowAttachments = uniforms.uShowAttachments;
    shader.uniforms.uShowStudioRegions = uniforms.uShowStudioRegions;
    shader.uniforms.uSubMeshState = uniforms.uSubMeshState;
    shader.uniforms.uHighlightTint = uniforms.uHighlightTint;
    shader.uniforms.uBorderColor = uniforms.uBorderColor;
    shader.uniforms.uBorderStrength = uniforms.uBorderStrength;
    shader.uniforms.uDimColor = uniforms.uDimColor;
    shader.uniforms.uRegionMetaTex = uniforms.uRegionMetaTex;
    shader.uniforms.uMuscleThemeDark = uniforms.uMuscleThemeDark;
    shader.uniforms.uTissueThemeDark = uniforms.uTissueThemeDark;
    shader.uniforms.uTissueKind = uniforms.uTissueKind;
    shader.uniforms.uTissueSeed = uniforms.uTissueSeed;
    if (hasFiberFrame && uniforms.uFiberAxis && uniforms.uFiberOrigin && uniforms.uFiberWide) {
      shader.uniforms.uFiberAxis = uniforms.uFiberAxis;
      shader.uniforms.uFiberOrigin = uniforms.uFiberOrigin;
      shader.uniforms.uFiberWide = uniforms.uFiberWide;
    }

    if (options.hasFaceRegions) {
      shader.vertexShader =
        `attribute float aRegionId;\nattribute vec3 aBarycentric;\nattribute vec3 aBorderEdges;\nvarying float vRegionId;\nvarying vec3 vBarycentric;\nvarying vec3 vBorderEdges;\n${extraVertPars}` +
        shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvRegionId = aRegionId;\nvBarycentric = aBarycentric;\nvBorderEdges = aBorderEdges;${extraVertBody}`,
      );

      shader.fragmentShader =
        `uniform float uHoveredRegion;\nuniform float uSelectedRegion;\nuniform float uShowAttachments;\nuniform float uShowStudioRegions;\nuniform float uSubMeshState;\nuniform vec3 uHighlightTint;\nuniform vec3 uBorderColor;\nuniform float uBorderStrength;\nuniform vec3 uDimColor;\nuniform sampler2D uRegionMetaTex;\nvarying float vRegionId;\nvarying vec3 vBarycentric;\nvarying vec3 vBorderEdges;\n${activeFragPars}` +
        shader.fragmentShader;

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        ${activeColor}
        float rCode = floor(vRegionId + 0.5);
        vec4 rMeta = texture2D(uRegionMetaTex, vec2((rCode + 0.5) / 256.0, 0.5));
        float isHovered = (uHoveredRegion > 0.5 && abs(rCode - uHoveredRegion) < 0.25) ? 1.0 : 0.0;
        float isSelected = (uSelectedRegion > 0.5 && abs(rCode - uSelectedRegion) < 0.25) ? 1.0 : 0.0;
        if (uShowStudioRegions > 0.5 && rCode > 0.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb, rMeta.rgb, 0.34);
        }
        if (uShowAttachments > 0.5 && rCode > 0.5) {
          if (rMeta.a > 0.30 && rMeta.a < 0.50) {
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.28, 0.27), 0.36);
          } else if (rMeta.a > 0.68 && rMeta.a < 0.88) {
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.18, 0.52, 0.67), 0.36);
          }
        }
        if (isHovered > 0.5 && isSelected < 0.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb, uHighlightTint, 0.22);
        }
        if (isSelected > 0.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb, uHighlightTint, 0.30);
        }
        if (uSubMeshState > 2.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb * 0.78, uDimColor, 0.12);
        }`,
      );

      if (activeRoughness) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>\n${activeRoughness}`,
        );
      }
      if (activeNormal) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>\n${activeNormal}`,
        );
      }

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        ${activeEmissive}
        float rCodeE = floor(vRegionId + 0.5);
        float isHoveredE = (uHoveredRegion > 0.5 && abs(rCodeE - uHoveredRegion) < 0.25) ? 1.0 : 0.0;
        float isSelectedE = (uSelectedRegion > 0.5 && abs(rCodeE - uSelectedRegion) < 0.25) ? 1.0 : 0.0;
        float showContour = max(max(isHoveredE, isSelectedE), (uShowStudioRegions > 0.5 && rCodeE > 0.5) ? 0.55 : 0.0);
        if (showContour > 0.01) {
          vec3 edgeD = vec3(
            vBorderEdges.x > 0.5 ? vBarycentric.x : 1.0,
            vBorderEdges.y > 0.5 ? vBarycentric.y : 1.0,
            vBorderEdges.z > 0.5 ? vBarycentric.z : 1.0
          );
          float minEdge = min(edgeD.x, min(edgeD.y, edgeD.z));
          #if __VERSION__ >= 300 || defined(GL_OES_standard_derivatives)
          vec3 fw = max(fwidth(vBarycentric), vec3(0.001));
          float minFw = min(fw.x, min(fw.y, fw.z));
          float lineFactor = 1.0 - smoothstep(0.0, minFw * 2.2, minEdge);
          #else
          float lineFactor = 1.0 - smoothstep(0.0, 0.06, minEdge);
          #endif
          totalEmissiveRadiance += uBorderColor * lineFactor * (uBorderStrength * showContour);
        }
        float fresnelFace = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.6);
        if (isSelectedE > 0.5 || isHoveredE > 0.5) {
          totalEmissiveRadiance += uHighlightTint * fresnelFace * (isSelectedE > 0.5 ? 0.22 : 0.14);
        }`,
      );
    } else {
      if (extraVertPars) {
        shader.vertexShader = extraVertPars + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>${extraVertBody}`,
        );
      }

      shader.fragmentShader =
        `uniform float uSubMeshState;\nuniform vec3 uHighlightTint;\nuniform vec3 uBorderColor;\nuniform vec3 uDimColor;\n${activeFragPars}` +
        shader.fragmentShader;

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        ${activeColor}
        if (uSubMeshState > 0.5 && uSubMeshState < 1.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb, uHighlightTint, 0.03);
        } else if (uSubMeshState > 1.5 && uSubMeshState < 2.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb, uHighlightTint, 0.04);
        } else if (uSubMeshState > 2.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb * 0.78, uDimColor, 0.12);
        }`,
      );

      if (activeRoughness) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>\n${activeRoughness}`,
        );
      }
      if (activeNormal) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>\n${activeNormal}`,
        );
      }

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        ${activeEmissive}
        if (uSubMeshState > 0.5 && uSubMeshState < 2.5) {
          float fresnelSub = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.3);
          float rimStrength = uSubMeshState > 1.5 ? 0.36 : 0.22;
          float liftStrength = uSubMeshState > 1.5 ? 0.14 : 0.08;
          totalEmissiveRadiance += diffuseColor.rgb * liftStrength + mix(uHighlightTint, uBorderColor, 0.5) * fresnelSub * rimStrength;
        }`,
      );
    }
  };

  return material;
}
