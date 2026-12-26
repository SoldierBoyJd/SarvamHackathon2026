import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useWorldStore } from '../worldStore';

function createMemoryArtTexture(top: string, bottom: string, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 160);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 160);

  // Soft warm sun/hearth glow
  const sun = ctx.createRadialGradient(64, 58, 4, 64, 58, 44);
  sun.addColorStop(0, accent);
  sun.addColorStop(1, 'rgba(255, 220, 175, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, 128, 160);

  // Subtle horizon silhouette
  ctx.fillStyle = 'rgba(34, 22, 16, 0.42)';
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.quadraticCurveTo(38, 108, 74, 122);
  ctx.quadraticCurveTo(104, 132, 128, 116);
  ctx.lineTo(128, 160);
  ctx.lineTo(0, 160);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

const FloatingFrame: React.FC<{
  position: [number, number, number];
  rotationY: number;
  phase: number;
  palette: [string, string, string];
}> = ({ position, rotationY, phase, palette }) => {
  const ref = useRef<THREE.Group>(null);
  const reducedMotion = useWorldStore((s) => s.reducedMotion);

  const artTex = useMemo(
    () => createMemoryArtTexture(palette[0], palette[1], palette[2]),
    [palette],
  );

  useEffect(() => {
    return () => {
      artTex.dispose();
    };
  }, [artTex]);

  useFrame((state) => {
    if (!ref.current || reducedMotion) return;
    const t = state.clock.elapsedTime + phase;
    ref.current.position.y = position[1] + Math.sin(t * 0.85) * 0.06;
  });

  return (
    <group ref={ref} position={position} rotation={[0, rotationY, 0]}>
      {/* Brass Gallery Frame */}
      <mesh castShadow>
        <boxGeometry args={[1.0, 1.24, 0.06]} />
        <meshStandardMaterial color="#b88852" metalness={0.72} roughness={0.26} />
      </mesh>
      {/* Cream Archival Matboard */}
      <mesh position={[0, 0, 0.032]}>
        <planeGeometry args={[0.88, 1.1]} />
        <meshStandardMaterial color="#f6ecd9" roughness={0.85} />
      </mesh>
      {/* Illuminated Memory Artwork */}
      <mesh position={[0, 0.03, 0.036]}>
        <planeGeometry args={[0.7, 0.84]} />
        <meshStandardMaterial
          map={artTex}
          emissive="#ffcf8c"
          emissiveIntensity={0.18}
          roughness={0.45}
        />
      </mesh>
    </group>
  );
};

export const MemoriesZone: React.FC = () => {
  return (
    <group position={[4.6, 0, -2.8]}>
      {/* Museum Plinth */}
      <mesh position={[0, 0.06, 0]} receiveShadow>
        <cylinderGeometry args={[2.9, 3.05, 0.12, 36]} />
        <meshStandardMaterial color="#3c2d23" roughness={0.78} />
      </mesh>

      {/* Wide Curved Gallery Arc framing the left & right flanks */}
      <FloatingFrame
        position={[-2.55, 1.65, 0.9]}
        rotationY={0.55}
        phase={0.1}
        palette={['#3a282c', '#8a5244', 'rgba(255, 210, 145, 0.75)']}
      />
      <FloatingFrame
        position={[-1.45, 1.88, -0.3]}
        rotationY={0.26}
        phase={1.2}
        palette={['#2d3544', '#7a5a4e', 'rgba(255, 224, 175, 0.7)']}
      />
      <FloatingFrame
        position={[0.05, 2.05, -0.95]}
        rotationY={0}
        phase={2.1}
        palette={['#402c22', '#a86e46', 'rgba(255, 218, 155, 0.8)']}
      />
      <FloatingFrame
        position={[1.55, 1.86, -0.3]}
        rotationY={-0.28}
        phase={3.0}
        palette={['#293833', '#7d5f47', 'rgba(255, 226, 170, 0.72)']}
      />
      <FloatingFrame
        position={[2.55, 1.62, 0.9]}
        rotationY={-0.55}
        phase={0.7}
        palette={['#3e2b27', '#945a48', 'rgba(255, 205, 140, 0.75)']}
      />

      {/* Warm Gallery Uplight */}
      <pointLight position={[0, 3.1, 0.8]} color="#ffd096" intensity={2.1} distance={9} decay={2} />
    </group>
  );
};

export default MemoriesZone;
