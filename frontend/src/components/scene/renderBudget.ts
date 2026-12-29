import { detectDeviceTier } from '@/world/deviceTier';

// Measure the physical size of the visible artwork. Auth paintings use cover,
// so portrait screens need the full width of the cropped landscape.
export function fitPainting(canvas: HTMLCanvasElement, cover = false) {
  const bounds = canvas.parentElement!.getBoundingClientRect();
  const visible = Math.max(bounds.width, cover ? bounds.height * 16 / 9 : 0);
  // Only the animated lighting uses this surface. The original painting
  // remains a full-resolution image underneath it.
  const density = matchMedia('(pointer: coarse)').matches ? 1.5 : Math.max(1.5, devicePixelRatio);
  const pixels = visible * density;
  const width = Math.min(1344, Math.max(640, Math.ceil(pixels / 64) * 64));
  if (canvas.width === width) return false;
  canvas.width = width;
  canvas.height = width * 9 / 16;
  return true;
}

// Leave input and camera easing on the display clock. If the browser misses
// frames, spend less time on ambient lighting until it recovers.
export function ambientClock() {
  const low = detectDeviceTier(true) === 'low';
  let pressure = 0, last = 0, next = 0;
  return (now: number) => {
    const dt = now - last;
    last = now;
    if (dt < 120) pressure = Math.max(0, Math.min(35, pressure + (dt > 26 ? 3 : -1)));
    if (now + 1 < next) return false;
    const interval = 1000 / (pressure > 18 ? 18 : low ? 24 : 30);
    next = now - next > interval ? now + interval : next + interval;
    return true;
  };
}
