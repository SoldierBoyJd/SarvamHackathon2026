import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import * as THREE from 'three';
import { DESTINATIONS } from '../sceneConfig';
import { TIER_SETTINGS } from '../deviceTier';
import { useWorldStore } from '../worldStore';

export const CameraRig: React.FC = () => {
  const { camera, size } = useThree();
  const activeDestination = useWorldStore((s) => s.activeDestination);
  const reducedMotion = useWorldStore((s) => s.reducedMotion);
  const deviceTier = useWorldStore((s) => s.deviceTier);
  const exploreWorldMode = useWorldStore((s) => s.exploreWorldMode);
  const setIsTransitioning = useWorldStore((s) => s.setIsTransitioning);

  const lookAtTarget = useRef(new THREE.Vector3(0, 1.35, 0));
  const basePosition = useRef(new THREE.Vector3(0, 3.1, 9.4));
  const pointerOffset = useRef({ x: 0, y: 0 });
  const tweenRef = useRef<gsap.core.Timeline | null>(null);

  // Track pointer for subtle desktop parallax
  useEffect(() => {
    const quality = TIER_SETTINGS[deviceTier];
    if (!quality.enableParallax || reducedMotion) {
      pointerOffset.current = { x: 0, y: 0 };
      return;
    }

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      pointerOffset.current.x = nx * 0.28;
      pointerOffset.current.y = -ny * 0.16;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', handlePointerMove);
  }, [deviceTier, reducedMotion]);

  // Smoothly transition camera on destination or viewport change
  useEffect(() => {
    const config = DESTINATIONS[activeDestination];
    const isMobile = size.width < 768;
    const isTablet = size.width >= 768 && size.width < 1024;

    // Pull camera slightly further back on narrow viewports so the 3D scene frames cleanly
    const distanceScale = isMobile ? 1.24 : isTablet ? 1.1 : 1.0;
    const targetPos = new THREE.Vector3(
      config.cameraPosition[0] * distanceScale,
      config.cameraPosition[1] + (isMobile ? 0.45 : 0),
      config.cameraPosition[2] * distanceScale,
    );

    // When in exploreWorldMode, frame slightly closer to the center
    if (exploreWorldMode && activeDestination === 'home') {
      // Fit the left and right nodes on tall phones, including the label margins.
      const aspect = size.width / Math.max(size.height, 1);
      targetPos.set(0, 2.55, Math.max(7.4, (isMobile ? 5 : 7) / aspect));
    }

    const targetLook = new THREE.Vector3(...config.cameraTarget);
    const duration = reducedMotion ? 0.05 : config.transitionDuration;

    if (tweenRef.current) {
      tweenRef.current.kill();
    }

    setIsTransitioning(true);

    const tl = gsap.timeline({
      onComplete: () => {
        setIsTransitioning(false);
      },
    });

    tl.to(
      basePosition.current,
      {
        x: targetPos.x,
        y: targetPos.y,
        z: targetPos.z,
        duration,
        ease: 'power3.inOut',
      },
      0,
    ).to(
      lookAtTarget.current,
      {
        x: targetLook.x,
        y: targetLook.y,
        z: targetLook.z,
        duration,
        ease: 'power3.inOut',
      },
      0,
    );

    if (camera instanceof THREE.PerspectiveCamera) {
      tl.to(
        camera,
        {
          fov: config.fov,
          duration,
          ease: 'power2.inOut',
          onUpdate: () => camera.updateProjectionMatrix(),
        },
        0,
      );
    }

    tweenRef.current = tl;

    return () => {
      tl.kill();
    };
  }, [activeDestination, exploreWorldMode, reducedMotion, size.width, size.height, camera, setIsTransitioning]);

  useFrame((_, delta) => {
    const quality = TIER_SETTINGS[deviceTier];
    const parallaxFactor = quality.enableParallax && !reducedMotion ? 1 : 0;

    const desiredX = basePosition.current.x + pointerOffset.current.x * parallaxFactor;
    const desiredY = basePosition.current.y + pointerOffset.current.y * parallaxFactor;
    const desiredZ = basePosition.current.z;

    const lerpAlpha = 1 - Math.exp(-8 * delta);
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, desiredX, lerpAlpha);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, desiredY, lerpAlpha);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, desiredZ, lerpAlpha);
    camera.lookAt(lookAtTarget.current);
  });

  return null;
};
