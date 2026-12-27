import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { TIER_SETTINGS } from './deviceTier';
import { useWorldStore } from './worldStore';
import { CameraRig } from './components/CameraRig';
import { EnvironmentLighting } from './components/EnvironmentLighting';
import { CourtyardArchitecture } from './components/CourtyardArchitecture';
import { OrbitSystem3D } from './components/OrbitSystem3D';
import type { DestinationId } from './types';

const MemoriesZone = lazy(() => import('./zones/MemoriesZone'));
const ConversationsZone = lazy(() => import('./zones/ConversationsZone'));
const ActivitiesZone = lazy(() => import('./zones/ActivitiesZone'));
const TogetherZone = lazy(() => import('./zones/TogetherZone'));

function ContextLossListener() {
  const gl = useThree((state) => state.gl);
  const markWebGLLost = useWorldStore((state) => state.markWebGLLost);
  useEffect(() => {
    const canvas = gl.domElement;
    const onLost = (event: Event) => {
      event.preventDefault();
      // Canvas disposal during a deliberate switch to 2D can also lose its context.
      if (canvas.isConnected && useWorldStore.getState().exploreWorldMode) markWebGLLost();
    };
    canvas.addEventListener('webglcontextlost', onLost);
    return () => canvas.removeEventListener('webglcontextlost', onLost);
  }, [gl, markWebGLLost]);
  return null;
}

interface WorldCanvasProps {
  onSelectDestination: (id: DestinationId) => void;
}

class WebGLErrorBoundary extends React.Component<
  { children: React.ReactNode; onError: () => void },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; onError: () => void }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

export const WorldCanvas: React.FC<WorldCanvasProps> = ({ onSelectDestination }) => {
  const webglSupported = useWorldStore((s) => s.webglSupported);
  const prefer2DFallback = useWorldStore((s) => s.prefer2DFallback);
  const deviceTier = useWorldStore((s) => s.deviceTier);
  const activeDestination = useWorldStore((s) => s.activeDestination);
  const markWebGLLost = useWorldStore((s) => s.markWebGLLost);
  const refreshDeviceTier = useWorldStore((s) => s.refreshDeviceTier);

  const [isDocumentHidden, setIsDocumentHidden] = useState(
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [isMobile, setIsMobile] = useState(
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );
  const [mountedZones, setMountedZones] = useState<Set<DestinationId>>(new Set(['home']));

  // Track active destination to lazy-mount its 3D zone on demand
  useEffect(() => {
    setMountedZones((prev) => {
      if (prev.has(activeDestination)) return prev;
      const next = new Set(prev);
      next.add(activeDestination);
      return next;
    });
  }, [activeDestination]);

  useEffect(() => () => {
    document.body.style.cursor = '';
    useWorldStore.getState().setHoveredNode(null);
  }, []);

  // Pause rendering when tab is hidden
  useEffect(() => {
    const onVisChange = () => setIsDocumentHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, []);

  // Re-evaluate device tier & mobile breakpoint on resize
  useEffect(() => {
    const onResize = () => {
      setIsMobile(window.innerWidth < 768);
      refreshDeviceTier();
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, [refreshDeviceTier]);

  if (!webglSupported || prefer2DFallback || deviceTier === 'fallback') {
    return null;
  }

  const quality = TIER_SETTINGS[deviceTier];

  return (
    <WebGLErrorBoundary onError={markWebGLLost}>
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 h-dvh w-full touch-none overflow-hidden"
      >
        <Canvas
          shadows={quality.shadows ? 'percentage' : false}
          dpr={quality.dpr}
          frameloop={isDocumentHidden ? 'never' : 'always'}
          camera={{ position: [0, 3.1, 9.4], fov: 45, near: 0.1, far: 80 }}
          gl={{
            antialias: deviceTier !== 'low',
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.08,
          }}

        >
          <ContextLossListener />
          <EnvironmentLighting />
          <CameraRig />
          <CourtyardArchitecture />

          <OrbitSystem3D
            onSelectDestination={onSelectDestination}
            position={isMobile ? [0, 1.85, 0] : [0, 1.48, 0]}
            scale={isMobile ? 0.72 : 1}
          />

          <Suspense fallback={null}>
            {(mountedZones.has('memories') || activeDestination === 'memories') && (
              <MemoriesZone />
            )}
            {(mountedZones.has('conversations') || activeDestination === 'conversations') && (
              <ConversationsZone />
            )}
            {(mountedZones.has('activities') || activeDestination === 'activities') && (
              <ActivitiesZone />
            )}
            {(mountedZones.has('together') || activeDestination === 'together') && (
              <TogetherZone />
            )}
          </Suspense>
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
};
