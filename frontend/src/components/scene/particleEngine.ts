import type { DestinationId } from '@/world/types';
import { clamp, constellation, makeShapes, sculptures, smooth, TAU } from './sculptures';

// Pre-render specular highlights into a tiny atlas instead of making gradients per frame.
function beadAtlas() {
  const tones = ['#4110ae', '#6214db', '#8c24f4', '#ad42ff', '#cc64ff', '#ea87ff', '#ffadfc', '#ffd6ff', '#fffaff'];
  const atlas = document.createElement('canvas');
  atlas.width = 32 * tones.length;
  atlas.height = 32;
  const c = atlas.getContext('2d')!;
  tones.forEach((tone, i) => {
    const x = i * 32 + 16;
    const light = c.createRadialGradient(x - 5, 10, 0, x, 16, 16);
    light.addColorStop(0, '#ffffff');
    light.addColorStop(0.3, tones[Math.min(i + 1, 8)]);
    light.addColorStop(0.72, tone);
    light.addColorStop(1, tones[Math.max(i - 1, 0)]);
    c.fillStyle = light;
    c.beginPath();
    c.arc(x, 16, 15, 0, TAU);
    c.fill();
  });
  return atlas;
}


const mix = (a: number, b: number, t: number) => a + (b - a) * t;
type Pose = { x: number; y: number; size: number };

export function createScene(canvas: HTMLCanvasElement, shell: HTMLElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const particles = constellation(window.innerWidth < 720 ? 3200 : 5200);
  const shape = makeShapes(particles);
  const atlas = beadAtlas();
  // Cache the actual in-flight position, including any interrupted morph.
  const current = new Float32Array(particles.length * 3);
  const from = current.slice();
  let to = current;
  let destination: DestinationId | undefined;
  let button: HTMLButtonElement | null = null;
  let origin: Pose | null = null, pose: Pose | null = null, target: Pose | null = null;
  let morphStart = 0, flightStart = 0, arrivalStart = 0;
  let frame = 0, last = 0, time = 0, journey = 0, pulse = 0;
  let reduced = false, paused = false, visible = false;
  let targetX = 0, targetY = 0, tiltX = 0, tiltY = 0;
  let spin = 0, velocity = 0, start = 0, previous = 0;
  let dragging = false, moved = false;
  let scrollTilt = 0, hover = 0, over = false;

  function request() {
    if (!frame && visible && !paused && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function measure() {
    if (!button || paused || !destination) return;
    const home = destination === 'home';
    const height = shell.clientHeight;
    const nextJourney = home ? smooth(window.scrollY / Math.max(1, height)) : 0;
    journey = reduced ? Number(nextJourney >= .5) : nextJourney;
    shell.parentElement!.style.setProperty('--journey', String(journey));
    const rect = button.getBoundingClientRect();
    const size = Math.min(rect.width, rect.height);
    target = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, size };
    visible = size > 0 && rect.bottom + size * .25 > 0 && rect.top - size * .25 < height;
    canvas.hidden = !visible;
    scrollTilt = home ? 0 : clamp(window.scrollY / Math.max(size * 1.5, 1));
    if (!visible) pose = origin = null;
    request();
  }

  function resize() {
    // Canvas resolution is stable during navigation. Only its transform changes.
    const size = Math.round(Math.min(1440, Math.max(480, Math.min(innerWidth * 1.35, innerHeight * .95)) * Math.min(devicePixelRatio, 2)));
    if (canvas.width !== size) canvas.width = canvas.height = size;
    measure();
  }

  function draw(now: number) {
    frame = 0;
    if (!ctx || !visible || paused || !target) return;
    const step = reduced ? 0 : Math.min(.05, (now - last) / 1000);
    last = now;
    time += step;
    const progress = reduced ? 1 : clamp((now - morphStart) / 990);
    const flight = reduced || !origin ? 1 : smooth((now - flightStart) / 760);
    const arc = Math.sin(Math.PI * flight);
    const lift = origin ? Math.min(56, Math.abs(origin.x - target.x) * .14) : 0;
    pose = origin && flight < 1 ? {
      x: mix(origin.x, target.x, flight),
      y: mix(origin.y, target.y, flight) - lift * arc,
      size: mix(origin.size, target.size, flight) * (1 + .22 * arc),
    } : target;
    const size = pose.size * (1 - scrollTilt * .18);
    canvas.style.transform = 'translate3d(' + (pose.x - size) + 'px,' + (pose.y - size) + 'px,0) scale(' + (size / 256) + ')';
    if (!dragging) {
      spin += velocity * step;
      velocity *= Math.exp(-step * 3.5);
      if (Math.abs(velocity) < .35) spin -= Math.sin(spin) * (1 - Math.exp(-step * 2.6));
    }
    const easing = 1 - Math.exp(-step * 5);
    tiltX += (targetX - tiltX) * easing;
    tiltY += (targetY - tiltY) * easing;
    hover += (Number(over) - hover) * easing;
    const sweep = Math.sin(Math.PI * progress);
    const turn = reduced ? 0 : spin + Math.sin(time * .72) * .2 + tiltX * .32 + journey * TAU + sweep * .86;
    const ct = Math.cos(turn), st = Math.sin(turn);
    const pitch = reduced ? 0 : tiltY * .19 + Math.sin(time * .75) * .08 + scrollTilt * .52;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const center = canvas.width / 2;
    const unit = center * (.52 + Math.sin(time * 2.2) * .009 + hover * .035);
    const cy = center + Math.sin(time * 1.2) * unit * .042;
    const burst = Math.sin(Math.PI * pulse);
    pulse = Math.max(0, pulse - step * .85);
    const arrival = reduced ? 0 : Math.max(0, 1 - (now - arrivalStart) / 1300) ** 3;
    const scatter = arrival * .95 + burst * .75 + Math.sin(Math.PI * journey) * .43 + sweep * .62;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const k = 3 * i;
      const blend = progress === 1 ? 1 : smooth((progress - .23 * p.tint) / .77);
      const wave = Math.sin(time * 1.35 + p.phase);
      const jitter = (p.stray ? .12 : .014) + scatter * p.tint;
      const x = (current[k] = mix(from[k], mix(to[k], p.loopX, journey), blend)) + jitter * wave;
      const y = (current[k+1] = mix(from[k+1], mix(to[k+1], p.loopY, journey), blend)) + jitter * Math.cos(p.phase + time);
      const z = (current[k+2] = mix(from[k+2], mix(to[k+2], p.loopZ, journey), blend)) + sweep * .45 * wave;
      const depth = z * ct - x * st;
      const px = center + unit * (x * ct + z * st);
      const py = cy - unit * (y * cp - depth * sp);
      const twinkle = Math.max(0, Math.cos(p.phase * 3 + time * 2.5)) ** 12;
      const d = Math.max(1.2, unit * p.size * (1 + depth * 0.25 + wave * 0.13));
      const light = p.tint * 4.1 + depth * 2 + 1.1 + y + x * -0.85 + twinkle * 2;
      const col = Math.max(0, Math.min(8, Math.floor(light + (p.stray ? 2.6 : 0))));
      ctx.globalAlpha = p.stray ? 0.58 + 0.4 * wave : 0.94;
      ctx.drawImage(atlas, col * 32, 0, 32, 32, px - d / 2, py - d / 2, d, d);
      if (p.sparkle && twinkle > 0.08) {
        const length = unit * 0.075 * twinkle;
        ctx.globalAlpha = twinkle;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(px, py - length * 1.5);
        for (let i = 1; i < 8; i++) {
          const r = i % 2 ? length * 0.13 : length;
          ctx.lineTo(px + Math.sin(i * Math.PI / 4) * r, py - Math.cos(i * Math.PI / 4) * r * 1.5);
        }
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    if (!reduced) request();
  }

  function move(e: PointerEvent) {
    if (paused || reduced || !visible) return;
    targetX = e.clientX / innerWidth * 2 - 1;
    targetY = e.clientY / innerHeight * 2 - 1;
    if (!dragging) return;
    const dx = e.clientX - previous;
    moved ||= Math.abs(e.clientX - start) > 5;
    spin += dx * 0.012;
    velocity = Math.max(-6, Math.min(6, dx * 0.45));
    previous = e.clientX;
  }
  function down(e: PointerEvent) {
    if (!button || reduced || !e.isPrimary || e.button !== 0) return;
    button.setPointerCapture(e.pointerId);
    start = previous = e.clientX;
    moved = false;
    dragging = true;
  }
  function release() { dragging = false; }
  function activate(e: MouseEvent) {
    if (reduced || (e.detail && moved)) return;
    pulse = 1;
    velocity = 4;
  }

  const enter = () => { over = true; };
  const leave = () => { over = false; };
  const observer = new ResizeObserver(resize);
  observer.observe(shell);
  function attach(next: HTMLButtonElement | null) {
    if (button) {
      observer.unobserve(button);
      button.removeEventListener('pointerdown', down);
      button.removeEventListener('lostpointercapture', release);
      button.removeEventListener('pointerenter', enter);
      button.removeEventListener('pointerleave', leave);
      button.removeEventListener('click', activate);
    }
    dragging = over = moved = false;
    button = next;
    if (button) {
      observer.observe(button);
      button.addEventListener('pointerdown', down);
      button.addEventListener('lostpointercapture', release);
      button.addEventListener('pointerenter', enter);
      button.addEventListener('pointerleave', leave);
      button.addEventListener('click', activate);
    }
  }
  resize();
  window.addEventListener('scroll', measure, { passive: true });
  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', move);
  document.addEventListener('visibilitychange', request);

  return {
    update(id: DestinationId, slot: HTMLButtonElement | null, disableMotion: boolean, inactive: boolean) {
      reduced = disableMotion;
      paused = inactive;
      const now = performance.now();
      if (id !== destination) {
        from.set(current);
        to = shape(id);
        morphStart = destination && pose ? now : now - 1000;
        destination = id;
        canvas.style.filter = 'hue-rotate(' + sculptures[id].hue + 'deg)';
        velocity = spin = pulse = 0;
      }
      if (button !== slot) {
        attach(slot);
        if (slot) {
          origin = pose;
          flightStart = now;
          if (!pose) arrivalStart = now;
        }
      }
      if (reduced) {
        spin = velocity = time = hover = pulse = 0;
        morphStart = flightStart = now - 1200;
      }
      if (paused) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else measure();
    },
    destroy() {
      cancelAnimationFrame(frame);
      attach(null);
      observer.disconnect();
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', move);
      document.removeEventListener('visibilitychange', request);
    },
  };
}
