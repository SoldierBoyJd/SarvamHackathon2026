import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useWorldStore } from '../worldStore';

export const ConversationsZone: React.FC = () => {
  const orbRef = useRef<THREE.Mesh>(null);
  const reducedMotion = useWorldStore((s) => s.reducedMotion);

  useFrame((state) => {
    if (!orbRef.current || reducedMotion) return;
    orbRef.current.position.y = 1.12 + Math.sin(state.clock.elapsedTime * 1.1) * 0.04;
  });

  return (
    <group position={[-4.2, 0, -1.6]}>
      {/* Raised Timber Veranda Platform */}
      <mesh position={[0, 0.08, 0]} receiveShadow>
        <cylinderGeometry args={[1.8, 1.9, 0.16, 24]} />
        <meshStandardMaterial color="#352720" roughness={0.85} />
      </mesh>

      {/* Low Tea Table */}
      <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.72, 0.68, 0.08, 20]} />
        <meshStandardMaterial color="#594030" roughness={0.75} />
      </mesh>
      <mesh position={[0, 0.25, 0]}>
        <cylinderGeometry args={[0.18, 0.24, 0.36, 12]} />
        <meshStandardMaterial color="#422e22" roughness={0.82} />
      </mesh>

      {/* Warm Acoustic Tea-Lamp */}
      <mesh ref={orbRef} position={[0, 1.12, 0]}>
        <sphereGeometry args={[0.18, 20, 20]} />
        <meshStandardMaterial
          color="#ffe6c4"
          emissive="#f0a85a"
          emissiveIntensity={1.1}
          roughness={0.25}
        />
      </mesh>

      {/* Subtle Privacy Screen Slats */}
      {[-0.9, -0.45, 0, 0.45, 0.9].map((x) => (
        <mesh key={x} position={[x, 1.35, -1.25]} castShadow>
          <boxGeometry args={[0.08, 2.4, 0.08]} />
          <meshStandardMaterial color="#4a3629" roughness={0.84} />
        </mesh>
      ))}

      <pointLight position={[0, 1.6, 0]} color="#ffc27d" intensity={1.6} distance={6.5} decay={2} />
    </group>
  );
};

export default ConversationsZone;
