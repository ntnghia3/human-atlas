import type {MessageKey} from './localization';

export const THEME_STORAGE_KEY = 'human-atlas.theme';

export const STUDIO_THEME_IDS = [
  'studio-light',
  'cinematic-dark',
  'neutral-gray',
  'clinical-slate',
  'warm-parchment',
] as const;

export type StudioThemeId = (typeof STUDIO_THEME_IDS)[number];
export type ThemePolarity = 'light' | 'dark';

export const DEFAULT_THEME_ID: StudioThemeId = 'studio-light';

export interface StudioLightingConfig {
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  ambientColor: number;
  ambientIntensity: number;
  keyColor: number;
  keyIntensity: number;
  rimColor: number;
  rimIntensity: number;
  exposure: number;
  groundColor: number;
  groundOpacity: number;
  platformColor: number;
  platformMetalness: number;
  platformRoughness: number;
  ringColor: number;
  ringOpacity: number;
  innerRingColor: number;
  innerRingOpacity: number;
  markerColor: number;
  markerOpacity: number;
  inspectLights: {
    keyColor: number;
    keyIntensity: number;
    fillColor: number;
    fillIntensity: number;
    rimColor: number;
    rimIntensity: number;
    baseLightDimFactor: number;
  };
  inspectVisuals: {
    pinStemColor: number;
    pinHeadDefault: number;
    pinHeadOrigin: number;
    pinHeadInsertion: number;
    ghostTint: string;
    ghostLerp: number;
    ghostOpacity: number;
    ghostEmissive: number;
    ghostEmissiveIntensity: number;
    borderStrength: number;
    dimSiblingColor: readonly [number, number, number];
  };
}

export interface StudioThemeConfig {
  id: StudioThemeId;
  polarity: ThemePolarity;
  labelKey: MessageKey;
  descriptionKey: MessageKey;
  radialStops: readonly [string, string];
  canvasFallback: string;
  swatch: readonly [string, string];
  lighting: StudioLightingConfig;
}

export const STUDIO_THEMES: readonly StudioThemeConfig[] = [
  {
    id: 'studio-light',
    polarity: 'light',
    labelKey: 'theme.studioLight.name',
    descriptionKey: 'theme.studioLight.description',
    radialStops: ['#F5F5F7', '#E6EAF0'],
    canvasFallback: '#ECEFF4',
    swatch: ['#F5F5F7', '#DCE2EC'],
    lighting: {
      hemiSky: 0xffffff,
      hemiGround: 0xa6aeb8,
      hemiIntensity: 1.02,
      ambientColor: 0xffffff,
      ambientIntensity: 0.08,
      keyColor: 0xfffaf4,
      keyIntensity: 2.25,
      rimColor: 0xe6effd,
      rimIntensity: 1.75,
      exposure: 1.08,
      groundColor: 0x8e99a6,
      groundOpacity: 0.22,
      platformColor: 0xedeff2,
      platformMetalness: 0.1,
      platformRoughness: 0.68,
      ringColor: 0x6f7c88,
      ringOpacity: 0.36,
      innerRingColor: 0x8a97a3,
      innerRingOpacity: 0.18,
      markerColor: 0x526373,
      markerOpacity: 0.78,
      inspectLights: {
        keyColor: 0xfffaf2,
        keyIntensity: 2.25,
        fillColor: 0xeef5ff,
        fillIntensity: 0.92,
        rimColor: 0xdbeaff,
        rimIntensity: 1.85,
        baseLightDimFactor: 0.28,
      },
      inspectVisuals: {
        pinStemColor: 0x263b48,
        pinHeadDefault: 0x2b7e8a,
        pinHeadOrigin: 0xc24343,
        pinHeadInsertion: 0x247194,
        ghostTint: '#8e9fae',
        ghostLerp: 0.4,
        ghostOpacity: 0.3,
        ghostEmissive: 0x000000,
        ghostEmissiveIntensity: 0,
        borderStrength: 0.48,
        dimSiblingColor: [0.68, 0.71, 0.74],
      },
    },
  },
  {
    id: 'cinematic-dark',
    polarity: 'dark',
    labelKey: 'theme.cinematicDark.name',
    descriptionKey: 'theme.cinematicDark.description',
    radialStops: ['#181A20', '#0D0D0E'],
    canvasFallback: '#0D0D0E',
    swatch: ['#1D2028', '#0D0D0E'],
    lighting: {
      hemiSky: 0xdbe6f6,
      hemiGround: 0x3b4250,
      hemiIntensity: 0.92,
      ambientColor: 0xdbe6f6,
      ambientIntensity: 0.24,
      keyColor: 0xfff8ee,
      keyIntensity: 2.18,
      rimColor: 0xc4e0ff,
      rimIntensity: 2.65,
      exposure: 1.12,
      groundColor: 0x030406,
      groundOpacity: 0.52,
      platformColor: 0x1e222b,
      platformMetalness: 0.22,
      platformRoughness: 0.56,
      ringColor: 0x7b93ad,
      ringOpacity: 0.44,
      innerRingColor: 0x586b80,
      innerRingOpacity: 0.24,
      markerColor: 0xaec6df,
      markerOpacity: 0.84,
      inspectLights: {
        keyColor: 0xfff7ec,
        keyIntensity: 2.2,
        fillColor: 0xd9e8ff,
        fillIntensity: 1.05,
        rimColor: 0xc2e2ff,
        rimIntensity: 2.75,
        baseLightDimFactor: 0.25,
      },
      inspectVisuals: {
        pinStemColor: 0xd8e4f0,
        pinHeadDefault: 0x5bd0dc,
        pinHeadOrigin: 0xf06e6e,
        pinHeadInsertion: 0x56b6e6,
        ghostTint: '#b4cde2',
        ghostLerp: 0.32,
        ghostOpacity: 0.22,
        ghostEmissive: 0x1b2b3a,
        ghostEmissiveIntensity: 0.35,
        borderStrength: 0.38,
        dimSiblingColor: [0.26, 0.3, 0.36],
      },
    },
  },
  {
    id: 'neutral-gray',
    polarity: 'dark',
    labelKey: 'theme.neutralGray.name',
    descriptionKey: 'theme.neutralGray.description',
    radialStops: ['#494F59', '#2B2F37'],
    canvasFallback: '#343942',
    swatch: ['#525965', '#2B2F37'],
    lighting: {
      hemiSky: 0xf4f6f9,
      hemiGround: 0x555c68,
      hemiIntensity: 1.0,
      ambientColor: 0xf1f4f8,
      ambientIntensity: 0.18,
      keyColor: 0xfffaf3,
      keyIntensity: 2.22,
      rimColor: 0xd9e8ff,
      rimIntensity: 2.25,
      exposure: 1.1,
      groundColor: 0x16191f,
      groundOpacity: 0.4,
      platformColor: 0x3b404a,
      platformMetalness: 0.16,
      platformRoughness: 0.6,
      ringColor: 0x9aa4b2,
      ringOpacity: 0.42,
      innerRingColor: 0x7c8694,
      innerRingOpacity: 0.22,
      markerColor: 0xd5dde8,
      markerOpacity: 0.82,
      inspectLights: {
        keyColor: 0xfffaf2,
        keyIntensity: 2.24,
        fillColor: 0xe6effa,
        fillIntensity: 1.02,
        rimColor: 0xd2e6ff,
        rimIntensity: 2.28,
        baseLightDimFactor: 0.27,
      },
      inspectVisuals: {
        pinStemColor: 0xe2e8f0,
        pinHeadDefault: 0x4fc7d4,
        pinHeadOrigin: 0xeb6a66,
        pinHeadInsertion: 0x4cb0de,
        ghostTint: '#bfd0de',
        ghostLerp: 0.3,
        ghostOpacity: 0.24,
        ghostEmissive: 0x26313d,
        ghostEmissiveIntensity: 0.25,
        borderStrength: 0.42,
        dimSiblingColor: [0.34, 0.38, 0.44],
      },
    },
  },
  {
    id: 'clinical-slate',
    polarity: 'dark',
    labelKey: 'theme.clinicalSlate.name',
    descriptionKey: 'theme.clinicalSlate.description',
    radialStops: ['#192838', '#0B131C'],
    canvasFallback: '#0F1924',
    swatch: ['#1E3145', '#0B131C'],
    lighting: {
      hemiSky: 0xdbf0ff,
      hemiGround: 0x2b4158,
      hemiIntensity: 0.95,
      ambientColor: 0xcde4fa,
      ambientIntensity: 0.24,
      keyColor: 0xfff9f0,
      keyIntensity: 2.2,
      rimColor: 0xb3e2ff,
      rimIntensity: 2.75,
      exposure: 1.13,
      groundColor: 0x040910,
      groundOpacity: 0.54,
      platformColor: 0x172536,
      platformMetalness: 0.22,
      platformRoughness: 0.54,
      ringColor: 0x6ba7cf,
      ringOpacity: 0.46,
      innerRingColor: 0x4e7c9c,
      innerRingOpacity: 0.24,
      markerColor: 0x9bd0f2,
      markerOpacity: 0.85,
      inspectLights: {
        keyColor: 0xfff8ef,
        keyIntensity: 2.22,
        fillColor: 0xd4ecff,
        fillIntensity: 1.06,
        rimColor: 0xaddfff,
        rimIntensity: 2.8,
        baseLightDimFactor: 0.25,
      },
      inspectVisuals: {
        pinStemColor: 0xd6eaf8,
        pinHeadDefault: 0x52d4dc,
        pinHeadOrigin: 0xf2706d,
        pinHeadInsertion: 0x5bbff0,
        ghostTint: '#a9d2e8',
        ghostLerp: 0.34,
        ghostOpacity: 0.22,
        ghostEmissive: 0x163144,
        ghostEmissiveIntensity: 0.38,
        borderStrength: 0.38,
        dimSiblingColor: [0.24, 0.32, 0.4],
      },
    },
  },
  {
    id: 'warm-parchment',
    polarity: 'light',
    labelKey: 'theme.warmParchment.name',
    descriptionKey: 'theme.warmParchment.description',
    radialStops: ['#F4EFE6', '#E4DCCD'],
    canvasFallback: '#ECE5D8',
    swatch: ['#F4EFE6', '#DDD3C0'],
    lighting: {
      hemiSky: 0xfffdf8,
      hemiGround: 0xb0a594,
      hemiIntensity: 0.98,
      ambientColor: 0xfff8ee,
      ambientIntensity: 0.08,
      keyColor: 0xfff6ea,
      keyIntensity: 2.2,
      rimColor: 0xe6eff8,
      rimIntensity: 1.85,
      exposure: 1.05,
      groundColor: 0x91836f,
      groundOpacity: 0.22,
      platformColor: 0xebe4d6,
      platformMetalness: 0.08,
      platformRoughness: 0.72,
      ringColor: 0x7d7262,
      ringOpacity: 0.38,
      innerRingColor: 0x968978,
      innerRingOpacity: 0.2,
      markerColor: 0x574d41,
      markerOpacity: 0.78,
      inspectLights: {
        keyColor: 0xfff5e8,
        keyIntensity: 2.18,
        fillColor: 0xf0f4f8,
        fillIntensity: 0.9,
        rimColor: 0xdfebf7,
        rimIntensity: 1.88,
        baseLightDimFactor: 0.28,
      },
      inspectVisuals: {
        pinStemColor: 0x2d2822,
        pinHeadDefault: 0x277782,
        pinHeadOrigin: 0xb83c3c,
        pinHeadInsertion: 0x216b8c,
        ghostTint: '#8f8578',
        ghostLerp: 0.42,
        ghostOpacity: 0.3,
        ghostEmissive: 0x000000,
        ghostEmissiveIntensity: 0,
        borderStrength: 0.48,
        dimSiblingColor: [0.69, 0.66, 0.61],
      },
    },
  },
];

const THEME_BY_ID: Readonly<Record<StudioThemeId, StudioThemeConfig>> = Object.fromEntries(
  STUDIO_THEMES.map(theme => [theme.id, theme]),
) as Record<StudioThemeId, StudioThemeConfig>;

export function isStudioThemeId(value: unknown): value is StudioThemeId {
  return typeof value === 'string' && STUDIO_THEME_IDS.includes(value as StudioThemeId);
}

export function getStudioTheme(themeId: StudioThemeId): StudioThemeConfig {
  return THEME_BY_ID[themeId] ?? THEME_BY_ID[DEFAULT_THEME_ID];
}

type StorageReader = Pick<Storage, 'getItem'>;
type StorageWriter = Pick<Storage, 'setItem'>;

function browserStorage(): (StorageReader & StorageWriter) | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export function readThemeFromSearch(
  search: string | undefined = typeof window !== 'undefined' ? window.location.search : undefined,
): StudioThemeId | null {
  if (!search) return null;
  try {
    const raw = new URLSearchParams(search).get('theme');
    return isStudioThemeId(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function readStoredTheme(storage: StorageReader | undefined = browserStorage()): StudioThemeId {
  try {
    const value = storage?.getItem(THEME_STORAGE_KEY);
    return isStudioThemeId(value) ? value : DEFAULT_THEME_ID;
  } catch {
    return DEFAULT_THEME_ID;
  }
}

export function persistTheme(
  themeId: StudioThemeId,
  storage: StorageWriter | undefined = browserStorage(),
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(THEME_STORAGE_KEY, themeId);
    return true;
  } catch {
    return false;
  }
}

export function resolveInitialTheme(options?: {
  search?: string;
  storage?: StorageReader;
}): StudioThemeId {
  const fromUrl = readThemeFromSearch(options?.search);
  if (fromUrl) return fromUrl;
  return readStoredTheme(options?.storage);
}

export function applyThemeToDocument(
  themeId: StudioThemeId,
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined,
): void {
  if (!doc) return;
  const theme = getStudioTheme(themeId);
  const root = doc.documentElement;
  root.setAttribute('data-theme', theme.id);
  root.setAttribute('data-theme-polarity', theme.polarity);
  root.style.colorScheme = theme.polarity;
  const meta = doc.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme.canvasFallback);
  }
}
