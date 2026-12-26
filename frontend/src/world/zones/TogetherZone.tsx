import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useWorldStore } from '../worldStore';

export const TogetherZone: React.FC = () => {
  const ringRef = useRef<THREE.Mesh>(null);
  const reducedMotion = useWorldStore((s) => s.reducedMotion);

  useFrame((_, delta) => {
    if (!ringRef.current || reducedMotion) return;
    ringRef.current.rotation.z += delta * 0.22;
  });

  return (
    <group position={[-3.3, 0, -5.8]}>
      {/* Milestone Terrace Step */}
      <mesh position={[0, 0.1, 0]} receiveShadow>
        <cylinderGeometry args={[1.6, 1.75, 0.2, 24]} />
        <meshStandardMaterial color="#4b3830" roughness={0.82} />
      </mesh>

      {/* Sculpted Milestone Sundial Arch */}
      <mesh ref={ringRef} position={[0, 1.45, 0]}>
        <torusGeometry args={[0.92, 0.05, 14, 48]} />
        <meshStandardMaterial
          color="#eab98a"
          emissive="#cf834c"
          emissiveIntensity={0.45}
          metalness={0.65}
          roughness={0.28}
        />
      </mesh>

      {/* Celebration Center Star/Orb */}
      <mesh position={[0, 1.45, 0]}>
        <octahedronGeometry args={[0.22, 0]} />
        <meshStandardMaterial
          color="#fff0d8"
          emissive="#ffb870"
          emissiveIntensity={1.0}
          roughness={0.2}
        />
      </mesh>

      <pointLight position={[0, 2.2, 0.4]} color="#ffc184" intensity={1.8} distance={7} decay={2} />
    </group>
  );
};

export default TogetherZone;
