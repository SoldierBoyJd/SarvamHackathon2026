export type DestinationId =
  | 'home'
  | 'conversations'
  | 'calls'
  | 'memories'
  | 'activities'
  | 'together'
  | 'family'
  | 'ai-companion'
  | 'settings';

export type DeviceTier = 'high' | 'mid' | 'low' | 'fallback';

export interface SceneLightingPreset {
  skyTop: string;
  skyBottom: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  ambientColor: string;
  ambientIntensity: number;
  keyColor: string;
  keyIntensity: number;
  keyPosition: [number, number, number];
  fillColor: string;
  fillIntensity: number;
}

export interface DestinationConfig {
  id: DestinationId;
  label: string;
  subtitle: string;
  route: string;
  cameraPosition: [number, number, number];
  cameraTarget: [number, number, number];
  fov: number;
  transitionDuration: number;
  lighting: SceneLightingPreset;
}

export interface TierQualitySettings {
  dpr: [number, number];
  shadows: boolean;
  particleCount: number;
  enableReflector: boolean;
  foliageSegments: number;
  enableParallax: boolean;
}
