import { create } from 'zustand';
import { detectDeviceTier, detectWebGLSupport, prefersReducedMotion } from './deviceTier';
import type { DestinationId, DeviceTier } from './types';

interface WorldState {
  activeDestination: DestinationId;
  hoveredNode: DestinationId | null;
  focusedNode: DestinationId | null;
  webglSupported: boolean;
  deviceTier: DeviceTier;
  prefer2DFallback: boolean;
  reducedMotion: boolean;
  exploreWorldMode: boolean;
  isTransitioning: boolean;
  setActiveDestination: (id: DestinationId) => void;
  setHoveredNode: (id: DestinationId | null) => void;
  setFocusedNode: (id: DestinationId | null) => void;
  setPrefer2DFallback: (prefer2D: boolean) => void;
  setReducedMotion: (reduced: boolean) => void;
  setExploreWorldMode: (explore: boolean) => void;
  setIsTransitioning: (transitioning: boolean) => void;
  markWebGLLost: () => void;
  enable3D: () => boolean;
  refreshDeviceTier: () => void;
}

// Creating and losing a throwaway context on the login path stalls some
// mobile GPUs. enable3D performs the real context check on demand.
const initialWebGL = typeof WebGL2RenderingContext !== 'undefined';
const initialTier = detectDeviceTier(initialWebGL);
const initialPrefer2D =
  typeof window !== 'undefined' && window.localStorage.getItem('fs_prefer_2d') !== 'false';

export const useWorldStore = create<WorldState>((set, get) => ({
  activeDestination: 'home',
  hoveredNode: null,
  focusedNode: null,
  webglSupported: initialWebGL,
  deviceTier: initialTier,
  prefer2DFallback: initialPrefer2D,
  reducedMotion: typeof window !== 'undefined' && window.localStorage.getItem('fs_reduced_motion') !== null
    ? window.localStorage.getItem('fs_reduced_motion') === 'true'
    : prefersReducedMotion(),
  exploreWorldMode: false,
  isTransitioning: false,
  setActiveDestination: (activeDestination) => set({ activeDestination }),
  setHoveredNode: (hoveredNode) => set({ hoveredNode }),
  setFocusedNode: (focusedNode) => set({ focusedNode }),
  setPrefer2DFallback: (prefer2DFallback) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('fs_prefer_2d', String(prefer2DFallback));
    }
    set({ prefer2DFallback });
  },
  setReducedMotion: (reducedMotion) => {
    if (typeof window !== 'undefined') window.localStorage.setItem('fs_reduced_motion', String(reducedMotion));
    set({ reducedMotion });
  },
  setExploreWorldMode: (exploreWorldMode) => set(exploreWorldMode
    ? { exploreWorldMode, activeDestination: 'home', hoveredNode: null, focusedNode: null }
    : { exploreWorldMode }),
  setIsTransitioning: (isTransitioning) => set({ isTransitioning }),
  markWebGLLost: () => set({ webglSupported: false, deviceTier: 'fallback', prefer2DFallback: true, exploreWorldMode: false }),
  enable3D: () => {
    const supported = detectWebGLSupport();
    if (!supported) {
      set({ webglSupported: false, deviceTier: 'fallback', prefer2DFallback: true, exploreWorldMode: false });
      return false;
    }
    window.localStorage.setItem('fs_prefer_2d', 'false');
    set({ webglSupported: true, deviceTier: detectDeviceTier(true), prefer2DFallback: false });
    return true;
  },
  refreshDeviceTier: () => {
    const { webglSupported } = get();
    set({
      deviceTier: detectDeviceTier(webglSupported),
      reducedMotion: typeof window !== 'undefined' && window.localStorage.getItem('fs_reduced_motion') !== null
    ? window.localStorage.getItem('fs_reduced_motion') === 'true'
    : prefersReducedMotion(),
    });
  },
}));


