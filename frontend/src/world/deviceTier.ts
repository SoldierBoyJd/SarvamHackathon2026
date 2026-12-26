import type { DeviceTier, TierQualitySettings } from './types';

export function detectWebGLSupport(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    // Three.js requires WebGL 2. Keep the probe independent of the live canvas.
    const gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false });
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export function detectDeviceTier(webglSupported: boolean): DeviceTier {
  if (!webglSupported || typeof window === 'undefined') {
    return 'fallback';
  }

  const width = window.innerWidth;
  const cores = navigator.hardwareConcurrency ?? 4;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  const isMobileViewport = width < 768;

  if (isMobileViewport && (cores <= 4 || memory <= 4)) {
    return 'low';
  }
  if (isMobileViewport || cores <= 4 || memory <= 4) {
    return 'mid';
  }
  return 'high';
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const TIER_SETTINGS: Record<DeviceTier, TierQualitySettings> = {
  high: {
    dpr: [1, 2],
    shadows: true,
    particleCount: 56,
    enableReflector: true,
    foliageSegments: 10,
    enableParallax: true,
  },
  mid: {
    dpr: [1, 1.5],
    shadows: false,
    particleCount: 24,
    enableReflector: false,
    foliageSegments: 7,
    enableParallax: true,
  },
  low: {
    dpr: [1, 1],
    shadows: false,
    particleCount: 10,
    enableReflector: false,
    foliageSegments: 5,
    enableParallax: false,
  },
  fallback: {
    dpr: [1, 1],
    shadows: false,
    particleCount: 0,
    enableReflector: false,
    foliageSegments: 4,
    enableParallax: false,
  },
};
