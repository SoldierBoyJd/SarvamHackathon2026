import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { MeshReflectorMaterial } from '@react-three/drei';
import * as THREE from 'three';
import { TIER_SETTINGS } from '../deviceTier';
import { useWorldStore } from '../worldStore';
import {
  createGlowSpriteTexture,
  createStoneTexture,
  createWoodTexture,
} from '../proceduralTextures';

const HangingLantern: React.FC<{
  position: [number, number, number];
  phase?: number;
  withLight?: boolean;
  glowTex: THREE.CanvasTexture;
}> = ({ position, phase = 0, withLight = false, glowTex }) => {
  const ref = useRef<THREE.Group>(null);
  const reducedMotion = useWorldStore((s) => s.reducedMotion);

  useFrame((state) => {
    if (!ref.current || reducedMotion) return;
    const t = state.clock.elapsedTime + phase;
    ref.current.rotation.z = Math.sin(t * 0.8) * 0.028;
  });

  return (
    <group ref={ref} position={position}>
      {/* Delicate brass chain */}
      <mesh position={[0, 0.38, 0]}>
        <cylinderGeometry args={[0.006, 0.006, 0.72, 6]} />
        <meshStandardMaterial color="#8c6742" metalness={0.8} roughness={0.3} />
      </mesh>
      {/* Brass finial & cap */}
      <mesh position={[0, 0.1, 0]}>
        <coneGeometry args={[0.095, 0.075, 12]} />
        <meshStandardMaterial color="#b3824d" metalness={0.82} roughness={0.25} />
      </mesh>
      {/* Frosted warm glass core */}
      <mesh>
        <cylinderGeometry args={[0.068, 0.056, 0.16, 14]} />
        <meshStandardMaterial
          color="#fff0d4"
          emissive="#ffae52"
          emissiveIntensity={1.5}
          roughness={0.18}
        />
      </mesh>
      {/* Brass base */}
      <mesh position={[0, -0.09, 0]}>
        <cylinderGeometry args={[0.062, 0.04, 0.03, 12]} />
        <meshStandardMaterial color="#b3824d" metalness={0.82} roughness={0.25} />
      </mesh>
      {/* Soft warm halo sprite */}
      <sprite scale={[0.75, 0.75, 1]}>
        <spriteMaterial
          map={glowTex}
          color="#ffb868"
          transparent
          opacity={0.42}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>
      {withLight && <pointLight color="#ffb463" intensity={1.5} distance={8} decay={2} />}
    </group>
  );
};

const CourtyardArch: React.FC<{
  position: [number, number, number];
  stoneTex: THREE.CanvasTexture;
}> = ({ position, stoneTex }) => {
  const archGeometry = useMemo(() => {
    const shape = new THREE.Shape();
    // Outer rectangle: width 2.6, height 4.1
    shape.moveTo(-1.3, 0);
    shape.lineTo(-1.3, 4.1);
    shape.lineTo(1.3, 4.1);
    shape.lineTo(1.3, 0);
    shape.lineTo(0.92, 0);
    // Inner arch opening
    shape.lineTo(0.92, 2.35);
    shape.absarc(0, 2.35, 0.92, 0, Math.PI, false);
    shape.lineTo(-0.92, 0);
    shape.closePath();

    const extrudeSettings: THREE.ExtrudeGeometryOptions = {
      depth: 0.36,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2,
      curveSegments: 20,
    };
    const geo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
    geo.translate(0, 0, -0.18);
    return geo;
  }, []);

  useEffect(() => {
    return () => {
      archGeometry.dispose();
    };
  }, [archGeometry]);

  return (
    <mesh position={position} geometry={archGeometry} castShadow receiveShadow>
      <meshStandardMaterial
        map={stoneTex}
        color="#8d7aac"
        roughness={0.82}
        metalness={0.05}
      />
    </mesh>
  );
};

const CourtyardTree: React.FC<{
  position: [number, number, number];
  scale?: number;
  segments: number;
  phase?: number;
}> = ({ position, scale = 1, segments, phase = 0 }) => {
  const canopyRef = useRef<THREE.Group>(null);
  const reducedMotion = useWorldStore((s) => s.reducedMotion);
  const sphereSeg = Math.max(10, segments + 6);

  useFrame((state) => {
    if (!canopyRef.current || reducedMotion) return;
    const t = state.clock.elapsedTime + phase;
    canopyRef.current.rotation.z = Math.sin(t * 0.55) * 0.02;
    canopyRef.current.rotation.x = Math.cos(t * 0.4) * 0.015;
  });

  return (
    <group position={position} scale={scale}>
      {/* Carved stone planter */}
      <mesh position={[0, 0.16, 0]} receiveShadow>
        <cylinderGeometry args={[0.72, 0.8, 0.32, 20]} />
        <meshStandardMaterial color="#5b4639" roughness={0.82} />
      </mesh>
      {/* Main trunk */}
      <mesh position={[0, 1.25, 0]} rotation={[0.04, 0, 0.03]} castShadow>
        <cylinderGeometry args={[0.09, 0.18, 2.1, 10]} />
        <meshStandardMaterial color="#4a3326" roughness={0.9} />
      </mesh>
      {/* Secondary branch */}
      <mesh position={[0.25, 1.85, 0.1]} rotation={[0.15, 0, -0.45]} castShadow>
        <cylinderGeometry args={[0.045, 0.08, 1.0, 8]} />
        <meshStandardMaterial color="#4a3326" roughness={0.9} />
      </mesh>

      {/* Organic smooth foliage clusters */}
      <group ref={canopyRef} position={[0, 2.45, 0]}>
        <mesh position={[0, 0.15, 0]} scale={[1.15, 0.82, 1.05]} castShadow>
          <sphereGeometry args={[0.85, sphereSeg, sphereSeg]} />
          <meshStandardMaterial color="#2a4737" roughness={0.88} />
        </mesh>
        <mesh position={[0.62, -0.1, 0.28]} scale={[1.1, 0.78, 1.0]} castShadow>
          <sphereGeometry args={[0.62, sphereSeg, sphereSeg]} />
          <meshStandardMaterial color="#345642" roughness={0.86} />
        </mesh>
        <mesh position={[-0.58, 0.05, -0.24]} scale={[1.05, 0.8, 1.05]} castShadow>
          <sphereGeometry args={[0.68, sphereSeg, sphereSeg]} />
          <meshStandardMaterial color="#253f30" roughness={0.88} />
        </mesh>
        <mesh position={[0.1, 0.55, -0.1]} scale={[1.0, 0.76, 1.0]} castShadow>
          <sphereGeometry args={[0.56, sphereSeg, sphereSeg]} />
          <meshStandardMaterial color="#3a6049" roughness={0.85} />
        </mesh>
      </group>

      {/* Subtle warm botanical uplight */}
      <pointLight position={[0.2, 0.6, 0.4]} color="#ffb972" intensity={0.7} distance={4} decay={2} />
    </group>
  );
};

const AmbientFireflies: React.FC<{ count: number; glowTex: THREE.CanvasTexture }> = ({
  count,
  glowTex,
}) => {
  const pointsRef = useRef<THREE.Points>(null);
  const reducedMotion = useWorldStore((s) => s.reducedMotion);

  const { geometry, material } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 18;
      positions[i * 3 + 1] = 0.5 + Math.random() * 4.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 15;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      map: glowTex,
      color: '#f5c5ff',
      size: 0.22,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geometry: geo, material: mat };
  }, [count, glowTex]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((state, delta) => {
    if (!pointsRef.current || reducedMotion || count === 0) return;
    pointsRef.current.rotation.y += delta * 0.02;
    pointsRef.current.position.y = Math.sin(state.clock.elapsedTime * 0.35) * 0.07;
  });

  if (count === 0) return null;

  return <points ref={pointsRef} geometry={geometry} material={material} />;
};

const EveningStars: React.FC<{ glowTex: THREE.CanvasTexture }> = ({ glowTex }) => {
  const { geometry, material } = useMemo(() => {
    const count = 90;
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.36; // Upper sky hemisphere
      const r = 34;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi) + 2;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      map: glowTex,
      color: '#ffe6ff',
      size: 0.28,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geometry: geo, material: mat };
  }, [glowTex]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  return <points geometry={geometry} material={material} />;
};

export const CourtyardArchitecture: React.FC = () => {
  const deviceTier = useWorldStore((s) => s.deviceTier);
  const quality = TIER_SETTINGS[deviceTier];

  const { glowTex, stoneTex, woodTex } = useMemo(
    () => ({
      glowTex: createGlowSpriteTexture(),
      stoneTex: createStoneTexture(),
      woodTex: createWoodTexture(),
    }),
    [],
  );

  useEffect(() => {
    return () => {
      glowTex.dispose();
      stoneTex.dispose();
      woodTex.dispose();
    };
  }, [glowTex, stoneTex, woodTex]);

  return (
    <group>
      <EveningStars glowTex={glowTex} />

      {/* Main Courtyard Sandstone Ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <circleGeometry args={[24, 64]} />
        <meshStandardMaterial
          map={stoneTex}
          color="#74658f"
          roughness={0.86}
          metalness={0.05}
        />
      </mesh>

      {/* Central Courtyard Reflective Water Basin */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} receiveShadow>
        <circleGeometry args={[3.4, 64]} />
        {quality.enableReflector ? (
          <MeshReflectorMaterial
            blur={[300, 90]}
            resolution={512}
            mixBlur={0.85}
            mixStrength={22}
            roughness={0.3}
            depthScale={0.45}
            color="#2d1b51"
            metalness={0.55}
            mirror={0.52}
          />
        ) : (
          <meshStandardMaterial color="#382370" roughness={0.22} metalness={0.42} />
        )}
      </mesh>

      {/* Carved Travertine Basin Rim */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.035, 0]}>
        <ringGeometry args={[3.35, 3.66, 64]} />
        <meshStandardMaterial map={stoneTex} color="#a286b4" roughness={0.72} />
      </mesh>

      {/* Architectural Colonnade of Sculpted Arches */}
      <group position={[0, 0, -7.2]}>
        <CourtyardArch position={[-5.2, 0, 0]} stoneTex={stoneTex} />
        <CourtyardArch position={[-2.6, 0, 0]} stoneTex={stoneTex} />
        <CourtyardArch position={[0, 0, 0]} stoneTex={stoneTex} />
        <CourtyardArch position={[2.6, 0, 0]} stoneTex={stoneTex} />
        <CourtyardArch position={[5.2, 0, 0]} stoneTex={stoneTex} />

        {/* Back Courtyard Backdrop Wall behind the Arches */}
        <mesh position={[0, 2.1, -1.6]} receiveShadow>
          <boxGeometry args={[18, 4.4, 0.4]} />
          <meshStandardMaterial map={stoneTex} color="#4b356a" roughness={0.9} />
        </mesh>

        {/* Warm Timber Pergola Cornice */}
        <mesh position={[0, 4.22, 0.1]} castShadow>
          <boxGeometry args={[13.6, 0.24, 0.56]} />
          <meshStandardMaterial map={woodTex} color="#6b4b38" roughness={0.78} />
        </mesh>

        {/* Subtle warm cove light washing the colonnade */}
        <pointLight position={[0, 2.4, -0.7]} color="#ffaf62" intensity={1.8} distance={10} decay={2} />
      </group>

      {/* Delicate Hanging Lanterns positioned under outer archways (clear of top UI pills) */}
      <HangingLantern position={[-5.2, 2.65, -7.1]} phase={0.2} withLight glowTex={glowTex} />
      <HangingLantern position={[5.2, 2.65, -7.1]} phase={1.5} withLight glowTex={glowTex} />
      <HangingLantern position={[-7.2, 2.85, 1.2]} phase={2.4} glowTex={glowTex} />
      <HangingLantern position={[7.2, 2.85, 1.2]} phase={0.9} glowTex={glowTex} />

      {/* Botanical Courtyard Trees */}
      <CourtyardTree
        position={[-7.6, 0, -3.4]}
        scale={1.08}
        segments={quality.foliageSegments}
        phase={0.5}
      />
      <CourtyardTree
        position={[7.8, 0, -3.0]}
        scale={1.12}
        segments={quality.foliageSegments}
        phase={1.8}
      />

      {/* Soft Glowing Fireflies */}
      <AmbientFireflies count={quality.particleCount} glowTex={glowTex} />
    </group>
  );
};
