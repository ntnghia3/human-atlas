import * as T from 'three';
import type {SystemId} from '../anatomy';
import type {StudioThemeConfig} from '../theme';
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
    color: '#a34d46',
    roughness: 0.36,
    metalness: 0.03,
    clearcoat: 0.35,
    clearcoatRoughness: 0.34,
    sheen: 0.42,
    sheenRoughness: 0.48,
    sheenColor: '#db897e',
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

  const material = new T.MeshPhysicalMaterial({
    color: preset.color,
    roughness: preset.roughness,
    metalness: preset.metalness,
    clearcoat: preset.clearcoat,
    clearcoatRoughness: preset.clearcoatRoughness,
    sheen: preset.sheen,
    sheenRoughness: preset.sheenRoughness,
    sheenColor: new T.Color(preset.sheenColor),
    side: T.DoubleSide,
  });

  const sharedTex = options.regionMetaTex ?? createRegionMetaTexture();
  const visuals = options.theme?.lighting.inspectVisuals;
  const dimRgb = visuals?.dimSiblingColor ?? [0.68, 0.71, 0.74];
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
  };
  material.userData.inspectUniforms = uniforms;
  material.customProgramCacheKey = () =>
    options.hasFaceRegions ? 'detail-inspect-face-v2' : 'detail-inspect-submesh-v2';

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

    if (options.hasFaceRegions) {
      shader.vertexShader =
        `attribute float aRegionId;\nattribute vec3 aBarycentric;\nattribute vec3 aBorderEdges;\nvarying float vRegionId;\nvarying vec3 vBarycentric;\nvarying vec3 vBorderEdges;\n` +
        shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvRegionId = aRegionId;\nvBarycentric = aBarycentric;\nvBorderEdges = aBorderEdges;`,
      );

      shader.fragmentShader =
        `uniform float uHoveredRegion;\nuniform float uSelectedRegion;\nuniform float uShowAttachments;\nuniform float uShowStudioRegions;\nuniform float uSubMeshState;\nuniform vec3 uHighlightTint;\nuniform vec3 uBorderColor;\nuniform float uBorderStrength;\nuniform vec3 uDimColor;\nuniform sampler2D uRegionMetaTex;\nvarying float vRegionId;\nvarying vec3 vBarycentric;\nvarying vec3 vBorderEdges;\n` +
        shader.fragmentShader;

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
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
          diffuseColor.rgb = mix(diffuseColor.rgb, uHighlightTint, 0.28);
        }
        if (isSelected > 0.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb, uHighlightTint, 0.38);
        }
        if (uSubMeshState > 2.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb, uDimColor, 0.42);
        }`,
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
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
      shader.fragmentShader =
        `uniform float uSubMeshState;\nuniform vec3 uHighlightTint;\nuniform vec3 uBorderColor;\nuniform vec3 uDimColor;\n` +
        shader.fragmentShader;

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (uSubMeshState > 0.5 && uSubMeshState < 1.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb, uHighlightTint, 0.30);
        } else if (uSubMeshState > 1.5 && uSubMeshState < 2.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb, uHighlightTint, 0.42);
        } else if (uSubMeshState > 2.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb, uDimColor, 0.48);
        }`,
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (uSubMeshState > 0.5 && uSubMeshState < 2.5) {
          float fresnelSub = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.3);
          float strength = uSubMeshState > 1.5 ? 0.32 : 0.20;
          totalEmissiveRadiance += mix(uHighlightTint, uBorderColor, 0.5) * fresnelSub * strength;
        }`,
      );
    }
  };

  return material;
}
