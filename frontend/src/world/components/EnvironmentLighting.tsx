import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { DESTINATIONS } from '../sceneConfig';
import { TIER_SETTINGS } from '../deviceTier';
import { useWorldStore } from '../worldStore';

export const EnvironmentLighting: React.FC = () => {
  const activeDestination = useWorldStore((s) => s.activeDestination);
  const deviceTier = useWorldStore((s) => s.deviceTier);
  const quality = TIER_SETTINGS[deviceTier];

  const ambientRef = useRef<THREE.AmbientLight>(null);
  const keyRef = useRef<THREE.DirectionalLight>(null);
  const fillRef = useRef<THREE.HemisphereLight>(null);
  const fogRef = useRef<THREE.Fog>(null);

  const targetPreset = DESTINATIONS[activeDestination].lighting;

  const targetColors = useMemo(
    () => ({
      ambient: new THREE.Color(targetPreset.ambientColor),
      key: new THREE.Color(targetPreset.keyColor),
      fill: new THREE.Color(targetPreset.fillColor),
      fog: new THREE.Color(targetPreset.fogColor),
    }),
    [targetPreset],
  );

  // Subtle sky dome shader material
  const skyMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(targetPreset.skyTop) },
        uBottomColor: { value: new THREE.Color(targetPreset.skyBottom) },
      },
      vertexShader: `
        varying vec3 vWorldPosition;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uBottomColor;
        varying vec3 vWorldPosition;
        void main() {
          float h = normalize(vWorldPosition).y;
          float t = smoothstep(-0.12, 0.45, h);
          gl_FragColor = vec4(mix(uBottomColor, uTopColor, t), 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
  }, []);

  useEffect(() => {
    return () => {
      skyMaterial.dispose();
    };
  }, [skyMaterial]);

  useFrame((_, delta) => {
    const alpha = 1 - Math.exp(-3.2 * delta);

    if (ambientRef.current) {
      ambientRef.current.color.lerp(targetColors.ambient, alpha);
      ambientRef.current.intensity = THREE.MathUtils.lerp(
        ambientRef.current.intensity,
        targetPreset.ambientIntensity,
        alpha,
      );
    }

    if (keyRef.current) {
      keyRef.current.color.lerp(targetColors.key, alpha);
      keyRef.current.intensity = THREE.MathUtils.lerp(
        keyRef.current.intensity,
        targetPreset.keyIntensity,
        alpha,
      );
      keyRef.current.position.lerp(
        new THREE.Vector3(...targetPreset.keyPosition),
        alpha * 0.6,
      );
    }

    if (fillRef.current) {
      fillRef.current.color.lerp(targetColors.fill, alpha);
      fillRef.current.intensity = THREE.MathUtils.lerp(
        fillRef.current.intensity,
        targetPreset.fillIntensity,
        alpha,
      );
    }

    if (fogRef.current) {
      fogRef.current.color.lerp(targetColors.fog, alpha);
      fogRef.current.near = THREE.MathUtils.lerp(fogRef.current.near, targetPreset.fogNear, alpha);
      fogRef.current.far = THREE.MathUtils.lerp(fogRef.current.far, targetPreset.fogFar, alpha);
    }

    skyMaterial.uniforms.uTopColor.value.lerp(new THREE.Color(targetPreset.skyTop), alpha);
    skyMaterial.uniforms.uBottomColor.value.lerp(new THREE.Color(targetPreset.skyBottom), alpha);
  });

  return (
    <>
      <fog
        ref={fogRef}
        attach="fog"
        args={[targetPreset.fogColor, targetPreset.fogNear, targetPreset.fogFar]}
      />

      <mesh material={skyMaterial} scale={[42, 42, 42]}>
        <sphereGeometry args={[1, 24, 16]} />
      </mesh>

      <ambientLight
        ref={ambientRef}
        color={targetPreset.ambientColor}
        intensity={targetPreset.ambientIntensity}
      />

      <hemisphereLight
        ref={fillRef}
        color={targetPreset.fillColor}
        groundColor="#634586"
        intensity={targetPreset.fillIntensity}
      />

      <directionalLight
        ref={keyRef}
        color={targetPreset.keyColor}
        intensity={targetPreset.keyIntensity}
        position={targetPreset.keyPosition}
        castShadow={quality.shadows}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={1}
        shadow-camera-far={30}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
        shadow-bias={-0.0005}
      />
    </>
  );
};
