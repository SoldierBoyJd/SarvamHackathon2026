import * as THREE from 'three';

/**
 * Generates a soft radial glow texture for fireflies/bokeh motes
 * so PointsMaterial renders soft circular lights instead of square pixels.
 */
export function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const center = size / 2;
  const grad = ctx.createRadialGradient(center, center, 0, center, center, center);
  grad.addColorStop(0, 'rgba(255, 245, 224, 1)');
  grad.addColorStop(0.25, 'rgba(255, 210, 145, 0.85)');
  grad.addColorStop(0.6, 'rgba(235, 155, 78, 0.25)');
  grad.addColorStop(1, 'rgba(235, 155, 78, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a subtle warm travertine / sandstone tile texture for courtyard floors & walls.
 */
export function createStoneTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Base warm stone tone
  ctx.fillStyle = '#3a2c23';
  ctx.fillRect(0, 0, size, size);

  // Subtle organic mineral grain
  for (let i = 0; i < 1800; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 1 + Math.random() * 2.5;
    const alpha = 0.03 + Math.random() * 0.05;
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,235,210,${alpha})` : `rgba(18,12,8,${alpha})`;
    ctx.fillRect(x, y, r, r);
  }

  // Subtle stone tile seams
  ctx.strokeStyle = 'rgba(20, 14, 10, 0.32)';
  ctx.lineWidth = 2;
  const step = 64;
  for (let pos = 0; pos <= size; pos += step) {
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(size, pos);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a warm teak/walnut wood grain texture for pergola beams & veranda decks.
 */
export function createWoodTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#4c3527';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 3) {
    const alpha = 0.04 + Math.random() * 0.08;
    ctx.fillStyle = Math.random() > 0.45 ? `rgba(24,14,8,${alpha})` : `rgba(190,140,95,${alpha * 0.6})`;
    ctx.fillRect(0, y, size, 1 + Math.random() * 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  return tex;
}
