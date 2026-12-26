import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useWorldStore } from '../worldStore';

export const ActivitiesZone: React.FC = () => {
  const token1Ref = useRef<THREE.Mesh>(null);
  const token2Ref = useRef<THREE.Mesh>(null);
  const token3Ref = useRef<THREE.Mesh>(null);
  const reducedMotion = useWorldStore((s) => s.reducedMotion);

  useFrame((state, delta) => {
    if (reducedMotion) return;
    const t = state.clock.elapsedTime;
    if (token1Ref.current) {
      token1Ref.current.rotation.y += delta * 0.6;
      token1Ref.current.position.y = 1.05 + Math.sin(t * 1.3) * 0.06;
    }
    if (token2Ref.current) {
      token2Ref.current.rotation.x += delta * 0.5;
      token2Ref.current.position.y = 1.15 + Math.sin(t * 1.1 + 1.5) * 0.07;
    }
    if (token3Ref.current) {
      token3Ref.current.rotation.z += delta * 0.55;
      token3Ref.current.position.y = 1.0 + Math.sin(t * 1.4 + 3.0) * 0.05;
    }
  });

  return (
    <group position={[3.6, 0, -5.6]}>
      {/* Garden Stone Table */}
      <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.15, 0.95, 0.7, 16]} />
        <meshStandardMaterial color="#4a3e35" roughness={0.82} />
      </mesh>

      {/* Playful Floating Polyhedral Tokens */}
      <mesh ref={token1Ref} position={[-0.45, 1.05, 0.25]}>
        <icosahedronGeometry args={[0.18, 0]} />
        <meshStandardMaterial color="#96c4a0" emissive="#4e8a61" emissiveIntensity={0.6} roughness={0.35} />
      </mesh>
      <mesh ref={token2Ref} position={[0.15, 1.15, -0.25]}>
        <dodecahedronGeometry args={[0.2, 0]} />
        <meshStandardMaterial color="#f2be76" emissive="#d98d3c" emissiveIntensity={0.65} roughness={0.3} />
      </mesh>
      <mesh ref={token3Ref} position={[0.5, 1.0, 0.3]}>
        <octahedronGeometry args={[0.16, 0]} />
        <meshStandardMaterial color="#e09279" emissive="#bf5e42" emissiveIntensity={0.6} roughness={0.35} />
      </mesh>

      <pointLight position={[0, 2.1, 0]} color="#ffe0ad" intensity={1.7} distance={6.5} decay={2} />
    </group>
  );
};

export default ActivitiesZone;
