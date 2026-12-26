import React, { useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { DESTINATIONS, ORBIT_NODE_ORDER } from '../sceneConfig';
import { useWorldStore } from '../worldStore';
import type { DestinationId } from '../types';

interface OrbitSystem3DProps {
  onSelectDestination: (id: DestinationId) => void;
  position?: [number, number, number];
  scale?: number;
}

const NODE_COLORS: Record<DestinationId, { base: string; emissive: string }> = {
  home: { base: '#f3be78', emissive: '#e69d52' },
  conversations: { base: '#e5b887', emissive: '#d68f49' },
  calls: { base: '#f0a66e', emissive: '#df7b42' },
  memories: { base: '#f7cf92', emissive: '#eab05c' },
  activities: { base: '#9ec5a8', emissive: '#58946f' },
  together: { base: '#eab3a2', emissive: '#cf745c' },
  family: { base: '#e9c79b', emissive: '#d89b52' },
  'ai-companion': { base: '#b5c3e0', emissive: '#6e88bd' },
  settings: { base: '#cbbba8', emissive: '#9c866f' },
};

/** A rotating glass globe inside independently moving gimbals. */
function HearthSphere({ reducedMotion, onSelect }: { reducedMotion: boolean; onSelect: () => void }) {
  const globe = useRef<THREE.Group>(null);
  const gimbal = useRef<THREE.Group>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const manual = useRef({ x: 0, y: 0 });

  useFrame((state, delta) => {
    if (globe.current) {
      if (!reducedMotion) globe.current.rotation.y += Math.min(delta, 0.05) * 0.48;
      globe.current.rotation.x = THREE.MathUtils.damp(globe.current.rotation.x, manual.current.x + 0.12, 5, delta);
      globe.current.rotation.z = THREE.MathUtils.damp(globe.current.rotation.z, reducedMotion ? 0 : state.pointer.x * 0.12, 5, delta);
    }
    if (gimbal.current && !reducedMotion) {
      gimbal.current.rotation.y += Math.min(delta, 0.05) * 0.25;
      gimbal.current.rotation.z = Math.sin(state.clock.elapsedTime * 0.55) * 0.16;
    }
  });

  const startDrag = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
    (e.target as Element).setPointerCapture(e.pointerId);
  };
  const moveDrag = (e: ThreeEvent<PointerEvent>) => {
    if (!drag.current) return;
    e.stopPropagation();
    const dx = e.clientX - drag.current.x;
    const dy = e.clientY - drag.current.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) drag.current.moved = true;
    if (globe.current) globe.current.rotation.y += dx * 0.012;
    manual.current.x += dy * 0.012;
    drag.current.x = e.clientX;
    drag.current.y = e.clientY;
  };
  const endDrag = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    (e.target as Element).releasePointerCapture(e.pointerId);
  };

  return (
    <group onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag}
      onPointerCancel={() => { drag.current = null; }}
      onClick={(e) => {
        e.stopPropagation();
        if (!drag.current?.moved) onSelect();
        drag.current = null;
      }}>
      <group ref={globe} rotation={[0.12, 0, 0]}>
        <mesh>
          <sphereGeometry args={[0.34, 48, 32]} />
          <meshStandardMaterial color="#ad80ff" emissive="#762fd9" emissiveIntensity={0.48}
            roughness={0.25} metalness={0.55} />
        </mesh>
        {[-0.72, -0.36, 0, 0.36, 0.72].map(lat => (
          <mesh key={lat} position={[0, lat * 0.344, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.344 * Math.sqrt(1 - lat * lat), 0.005, 6, 64]} />
            <meshStandardMaterial color="#fee2ff" emissive="#9c62ef" emissiveIntensity={0.4} metalness={0.7} />
          </mesh>
        ))}
        {Array.from({ length: 6 }, (_, i) => (
          <mesh key={i} rotation={[0, i * Math.PI / 6, 0]}>
            <torusGeometry args={[0.344, 0.004, 6, 64]} />
            <meshStandardMaterial color="#f7cfff" emissive="#9c62ef" emissiveIntensity={0.3} metalness={0.7} />
          </mesh>
        ))}
      </group>
      <group ref={gimbal}>
        <mesh rotation={[0.45, 0.2, 0]}>
          <torusGeometry args={[0.48, 0.018, 12, 64]} />
          <meshStandardMaterial color="#f8cbff" metalness={0.82} roughness={0.24} />
        </mesh>
        <mesh rotation={[-0.5, 0.6, 0.3]}>
          <torusGeometry args={[0.58, 0.014, 12, 64]} />
          <meshStandardMaterial color="#c8a3ff" metalness={0.78} roughness={0.3} />
        </mesh>
      </group>
    </group>
  );
}

const NodeSculpture: React.FC<{ id: DestinationId; isHighlighted: boolean }> = ({
  id,
  isHighlighted,
}) => {
  const colors = NODE_COLORS[id];
  const emissiveIntensity = isHighlighted ? 0.95 : 0.35;

  switch (id) {
    case 'home':
      return (
        <group>
          <mesh>
            <octahedronGeometry args={[0.17, 0]} />
            <meshStandardMaterial
              color={colors.base}
              emissive={colors.emissive}
              emissiveIntensity={emissiveIntensity}
              roughness={0.25}
              metalness={0.45}
            />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.24, 0.018, 10, 28]} />
            <meshStandardMaterial color="#f8dca8" metalness={0.75} roughness={0.25} />
          </mesh>
        </group>
      );
    case 'conversations':
      return (
        <group>
          <mesh position={[-0.08, 0.03, 0]}>
            <sphereGeometry args={[0.12, 18, 18]} />
            <meshStandardMaterial
              color={colors.base}
              emissive={colors.emissive}
              emissiveIntensity={emissiveIntensity}
              roughness={0.3}
              metalness={0.35}
            />
          </mesh>
          <mesh position={[0.09, -0.04, 0.05]}>
            <sphereGeometry args={[0.09, 16, 16]} />
            <meshStandardMaterial
              color="#fff0d8"
              emissive={colors.emissive}
              emissiveIntensity={emissiveIntensity * 0.8}
              roughness={0.35}
              metalness={0.2}
            />
          </mesh>
        </group>
      );
    case 'calls':
      return (
        <group>
          <mesh rotation={[0.2, 0, 0]}>
            <cylinderGeometry args={[0.06, 0.15, 0.24, 18]} />
            <meshStandardMaterial
              color={colors.base}
              emissive={colors.emissive}
              emissiveIntensity={emissiveIntensity}
              roughness={0.25}
              metalness={0.65}
            />
          </mesh>
          <mesh position={[0, -0.13, 0]}>
            <sphereGeometry args={[0.05, 12, 12]} />
            <meshStandardMaterial color="#fff3dc" emissive="#f3b670" emissiveIntensity={0.8} />
          </mesh>
        </group>
      );
    case 'memories':
      return (
        <group rotation={[0.2, 0.4, 0.1]}>
          <mesh>
            <boxGeometry args={[0.22, 0.26, 0.045]} />
            <meshStandardMaterial
              color="#f3d6aa"
              emissive={colors.emissive}
              emissiveIntensity={emissiveIntensity * 0.6}
              roughness={0.25}
              metalness={0.6}
            />
          </mesh>
          <mesh position={[0, 0, 0.028]}>
            <planeGeometry args={[0.15, 0.18]} />
            <meshStandardMaterial
              color="#fff6e6"
              emissive="#ffcf87"
              emissiveIntensity={isHighlighted ? 1.0 : 0.45}
            />
          </mesh>
        </group>
      );
    case 'activities':
      return (
        <mesh>
          <icosahedronGeometry args={[0.17, 0]} />
          <meshStandardMaterial
            color={colors.base}
            emissive={colors.emissive}
            emissiveIntensity={emissiveIntensity}
            roughness={0.35}
            metalness={0.3}
          />
        </mesh>
      );
    case 'together':
      return (
        <group>
          <mesh rotation={[0.45, 0.2, 0]}>
            <torusGeometry args={[0.15, 0.036, 12, 28]} />
            <meshStandardMaterial
              color={colors.base}
              emissive={colors.emissive}
              emissiveIntensity={emissiveIntensity}
              roughness={0.28}
              metalness={0.55}
            />
          </mesh>
          <mesh>
            <sphereGeometry args={[0.065, 14, 14]} />
            <meshStandardMaterial color="#fff3e0" emissive="#ffb878" emissiveIntensity={0.9} />
          </mesh>
        </group>
      );
    case 'family':
    default:
      return (
        <group>
          <mesh position={[0, 0.08, 0]}>
            <sphereGeometry args={[0.085, 16, 16]} />
            <meshStandardMaterial
              color={colors.base}
              emissive={colors.emissive}
              emissiveIntensity={emissiveIntensity}
              roughness={0.3}
              metalness={0.45}
            />
          </mesh>
          <mesh position={[-0.1, -0.07, 0.04]}>
            <sphereGeometry args={[0.068, 14, 14]} />
            <meshStandardMaterial
              color="#ffe9c9"
              emissive={colors.emissive}
              emissiveIntensity={emissiveIntensity * 0.85}
              roughness={0.3}
            />
          </mesh>
          <mesh position={[0.1, -0.07, -0.04]}>
            <sphereGeometry args={[0.068, 14, 14]} />
            <meshStandardMaterial
              color="#ffe9c9"
              emissive={colors.emissive}
              emissiveIntensity={emissiveIntensity * 0.85}
              roughness={0.3}
            />
          </mesh>
        </group>
      );
  }
};

// Use the WebGL scene's own sprites for labels so the entire scene has one lifecycle.
function OrbitLabel({ label, detail }: { label: string; detail: string }) {
  const { texture, aspect } = useMemo(() => {
    const image = document.createElement('canvas');
    const context = image.getContext('2d')!;
    const titleFont = '600 37px Arial, sans-serif';
    const subtitleFont = '28px Arial, sans-serif';
    context.font = titleFont;
    const w = context.measureText(label).width;
    context.font = subtitleFont;
    image.width = Math.ceil(Math.max(w, context.measureText(detail).width)) + 68;
    image.height = detail ? 114 : 78;
    context.beginPath();
    context.roundRect(2, 2, image.width - 4, image.height - 4, 38);
    context.fillStyle = 'rgba(30, 12, 64, .82)';
    context.fill();
    context.strokeStyle = 'rgba(232, 195, 255, .6)';
    context.lineWidth = 2;
    context.stroke();
    context.font = titleFont;
    context.fillStyle = '#fffaff';
    context.textAlign = 'center';
    context.fillText(label, image.width / 2, 51);
    if (detail) {
      context.fillStyle = '#e3caff';
      context.font = subtitleFont;
      context.fillText(detail, image.width / 2, 90);
    }
    const texture = new THREE.CanvasTexture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    return { texture, aspect: image.width / image.height };
  }, [label, detail]);

  React.useEffect(() => () => texture.dispose(), [texture]);
  const compact = useThree(state => state.size.width < 768);
  const height = (detail ? .33 : .22) * (compact ? 1.5 : 1);
  return <sprite position={[0, .41, 0]} scale={[aspect * height, height, 1]} renderOrder={5}>
    <spriteMaterial map={texture} transparent toneMapped={false} depthWrite={false} depthTest={false} />
  </sprite>;
}

const OrbitNode: React.FC<{
  id: DestinationId;
  basePosition: [number, number, number];
  index: number;
  onSelect: (id: DestinationId) => void;
}> = ({ id, basePosition, index, onSelect }) => {
  const groupRef = useRef<THREE.Group>(null);
  const activeDestination = useWorldStore((s) => s.activeDestination);
  const hoveredNode = useWorldStore((s) => s.hoveredNode);
  const focusedNode = useWorldStore((s) => s.focusedNode);
  const reducedMotion = useWorldStore((s) => s.reducedMotion);
  const setHoveredNode = useWorldStore((s) => s.setHoveredNode);

  const isSelected = activeDestination === id;
  const isHovered = hoveredNode === id || focusedNode === id;
  const hasOtherSelected = activeDestination !== 'home' && !isSelected;

  const config = DESTINATIONS[id];

  useFrame((state, delta) => {
    if (!groupRef.current) return;
    const t = state.clock.elapsedTime;
    const bob = reducedMotion ? 0 : Math.sin(t * 1.15 + index * 0.9) * 0.06;

    // Move slightly toward camera on hover/selection, gently recede if another destination is active
    const targetZOffset = isHovered ? 0.42 : isSelected ? 0.28 : hasOtherSelected ? -0.25 : 0;
    const targetScale = isHovered ? 1.24 : isSelected ? 1.18 : hasOtherSelected ? 0.84 : 1.0;

    const alpha = 1 - Math.exp(-9 * delta);
    groupRef.current.position.x = THREE.MathUtils.lerp(
      groupRef.current.position.x,
      basePosition[0],
      alpha,
    );
    groupRef.current.position.y = THREE.MathUtils.lerp(
      groupRef.current.position.y,
      basePosition[1] + bob,
      alpha,
    );
    groupRef.current.position.z = THREE.MathUtils.lerp(
      groupRef.current.position.z,
      basePosition[2] + targetZOffset,
      alpha,
    );

    const nextScale = THREE.MathUtils.lerp(groupRef.current.scale.x, targetScale, alpha);
    groupRef.current.scale.setScalar(nextScale);

    if (!reducedMotion) {
      groupRef.current.rotation.y += delta * (isHovered ? 0.9 : 0.3);
    }
  });

  return (
    <group
      ref={groupRef}
      position={basePosition}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
        setHoveredNode(id);
      }}
      onPointerOut={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'auto';
        if (hoveredNode === id) setHoveredNode(null);
      }}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(id);
      }}
    >
      {/* Subtle translucent halo container */}
      <mesh>
        <sphereGeometry args={[0.32, 20, 20]} />
        <meshStandardMaterial
          color={isSelected || isHovered ? '#f4d5ff' : '#5b358e'}
          transparent
          opacity={isSelected ? 0.28 : isHovered ? 0.22 : 0.1}
          roughness={0.2}
          metalness={0.1}
          depthWrite={false}
        />
      </mesh>

      <NodeSculpture id={id} isHighlighted={isSelected || isHovered} />

      <OrbitLabel label={config.label} detail={isHovered ? config.subtitle : ''} />
    </group>
  );
};

export const OrbitSystem3D: React.FC<OrbitSystem3DProps> = ({
  onSelectDestination,
  position = [0, 1.48, 0],
  scale = 1,
}) => {
  const emblemRef = useRef<THREE.Group>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const orbitMarkers = useRef<THREE.Group>(null);

  const hoveredNode = useWorldStore((s) => s.hoveredNode);
  const reducedMotion = useWorldStore((s) => s.reducedMotion);

  const nodePositions = useMemo(() => {
    const radius = 2.25;
    return ORBIT_NODE_ORDER.map((id, idx) => {
      // Arrange in a balanced gentle arc/ring facing the courtyard camera
      const angle = (idx / ORBIT_NODE_ORDER.length) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius * 0.56;
      const z = Math.sin(angle) * 0.48;
      return { id, pos: [x, y, z] as [number, number, number] };
    });
  }, []);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    if (emblemRef.current && !reducedMotion) {
      emblemRef.current.rotation.y = Math.sin(t * 0.35) * 0.25;
      const breathe = 1 + Math.sin(t * 1.4) * 0.03;
      emblemRef.current.scale.setScalar(breathe);
    }

    const ringSpeed = hoveredNode ? 0.22 : 0.08;
    if (ring1Ref.current && !reducedMotion) {
      ring1Ref.current.rotation.z += delta * ringSpeed;
    }
    if (ring2Ref.current && !reducedMotion) {
      ring2Ref.current.rotation.z -= delta * ringSpeed * 0.7;
    }
    if (orbitMarkers.current && !reducedMotion) {
      orbitMarkers.current.rotation.z += Math.min(delta, 0.05) * 0.16;
    }
  });

  return (
    <group position={position} scale={scale}>
      {/* Central Family Hearth Emblem */}
      <group
        ref={emblemRef}
        onClick={(e) => {
          e.stopPropagation();
          onSelectDestination('home');
        }}
        onPointerOver={() => {
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      >
        <HearthSphere reducedMotion={reducedMotion} onSelect={() => onSelectDestination('home')} />

        <pointLight color="#df99ff" intensity={2.6} distance={8} decay={2} />
      </group>

      {/* Concentric Orbit Rings */}
      <group rotation={[-0.22, 0, 0]}>
        <group ref={orbitMarkers}>
          {[0, 2.1, 4.2].map((angle, i) => (
            <mesh key={angle} position={[2.25 * Math.cos(angle), 2.25 * Math.sin(angle), 0]}>
              <sphereGeometry args={[i === 0 ? 0.045 : 0.03, 12, 12]} />
              <meshStandardMaterial color="#f0dafe" emissive="#bd6eff" emissiveIntensity={1.2} />
            </mesh>
          ))}
        </group>
        <mesh ref={ring1Ref}>
          <torusGeometry args={[1.45, 0.009, 10, 80]} />
          <meshStandardMaterial
            color="#ded7ff"
            emissive="#bba6ff"
            emissiveIntensity={0.35}
            transparent
            opacity={0.55}
            metalness={0.7}
            roughness={0.3}
          />
        </mesh>
        <mesh ref={ring2Ref}>
          <torusGeometry args={[2.25, 0.012, 12, 96]} />
          <meshStandardMaterial
            color="#ffddff"
            emissive="#eca4ff"
            emissiveIntensity={hoveredNode ? 0.6 : 0.32}
            transparent
            opacity={0.62}
            metalness={0.75}
            roughness={0.25}
          />
        </mesh>
        <mesh>
          <torusGeometry args={[2.85, 0.007, 8, 96]} />
          <meshStandardMaterial
            color="#c7aeff"
            transparent
            opacity={0.28}
            metalness={0.6}
            roughness={0.4}
          />
        </mesh>
      </group>

      {/* Floating 3D Navigation Nodes */}
      {nodePositions.map((item, index) => (
        <OrbitNode
          key={item.id}
          id={item.id}
          basePosition={item.pos}
          index={index}
          onSelect={onSelectDestination}
        />
      ))}
    </group>
  );
};
