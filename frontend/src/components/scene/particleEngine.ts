import { beadBatch } from './beadBatch';
import { detectDeviceTier } from '@/world/deviceTier';
import type { DestinationId } from '@/world/types';
import { clamp, constellation, makeShapes, sculptures, smooth, TAU } from './sculptures';

// Pre-render specular highlights into a tiny atlas instead of making gradients per frame.
function beadAtlas() {
  const tones = ['#491D0B', '#7A3F23', '#AB5328', '#D47735', '#F9994C', '#FFBA6B', '#FFD394', '#FFE9C4', '#FFFCF2'];
  const atlas = document.createElement('canvas');
  atlas.width = 32 * (tones.length + 1);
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
  c.fillStyle = '#fff';
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? 2.08 : 16;
    c.lineTo(304 + r * Math.sin(i * Math.PI / 4), 16 - r * Math.cos(i * Math.PI / 4));
  }
  c.fill();
  return atlas;
}


const mix = (a: number, b: number, t: number) => a + (b - a) * t;
type Pose = { x: number; y: number; size: number };

export function createScene(canvas: HTMLCanvasElement, shell: HTMLElement) {

  const tier = detectDeviceTier(true);
  const mobile = matchMedia('(pointer: coarse), (max-width: 760px)');
  let onPhone = mobile.matches;
  const particles = constellation(window.innerWidth < 720 ? 3200 : 5200);
  const shape = makeShapes(particles);
  const portrait = shape('family');
  const atlas = beadAtlas();
  // Angle addition keeps the per-frame trigonometry independent of bead count.
  const phases = new Float32Array(particles.length * 4);
  particles.forEach(({ phase }, i) => {
    phases.set([Math.sin(phase), Math.cos(phase), Math.sin(3 * phase), Math.cos(3 * phase)], i * 4);
  });
  const batch = beadBatch(canvas, atlas, particles, phases, portrait, request);
  const ctx = batch ? null : canvas.getContext('2d');
  if (!batch && !ctx) return;
  const mist = shell.querySelector<HTMLElement>('.lake-mist');
  let appliedJourney = -1, previousJourney = -1, previousProgress = -1, previousSize = 0;
  let story: HTMLElement | null = null;
  let opening: HTMLElement | null = null;
  let pin: {x:number; y:number; dx:number; dy:number; size:number; height:number; start:number; end:number} | null = null;
  let scrolled = false, scrollingUntil = 0, height = 0, surfaceRadius = 256;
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
  const welcome = document.querySelector<HTMLDialogElement>('#welcome[open]');

  function request() {
    if (!frame && (visible || scrolled) && !paused && !document.hidden && !welcome?.open) frame = requestAnimationFrame(draw);
  }
  welcome?.addEventListener('close', request, { once: true });

  function scroll() {
    scrolled = true;
    request();
  }

  // Read the sticky bounds on layout changes only. Both the hit target and
  // the canvas use the same offset, including when the pin leaves the screen.
  function measure() {
    if (!button || paused || !destination) return;
    height = shell.clientHeight;
    pin = null;
    if (story && button.parentElement && destination === 'home') {
      const parent = button.parentElement;
      const bounds = story.getBoundingClientRect();
      const style = getComputedStyle(button);
      pin = {
        x: parent.getBoundingClientRect().left + button.offsetLeft,
        height: parent.clientHeight,
        y: button.offsetTop, size: button.getBoundingClientRect().width,
        dx: Number(style.getPropertyValue('--travel-x')) * parent.clientWidth,
        dy: Number(style.getPropertyValue('--travel-y')) * parent.clientHeight,
        start: bounds.top + scrollY, end: bounds.bottom + scrollY - parent.clientHeight,
      };
      appliedJourney = -1;
    }
    position();
    request();
  }

  function position() {
    scrolled = false;
    if (!button) return;
    const home = destination === 'home';
    const y = window.scrollY;
    const nextJourney = home ? smooth(y / Math.max(1, pin?.height ?? height)) : 0;
    journey = reduced ? Number(nextJourney >= .5) : nextJourney;
    if (pin) {
      const dx = pin.dx * journey, dy = pin.dy * journey;
      const top = Math.max(pin.start - y, Math.min(0, pin.end - y));
      target = { x: pin.x + dx, y: top + pin.y + dy, size: pin.size };
      if (journey !== appliedJourney) button.style.transform = `translate3d(${dx}px,${dy}px,0)`;
    } else {
      const rect = button.getBoundingClientRect();
      target = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, size: Math.min(rect.width, rect.height) };
    }
    if (journey !== appliedJourney) {
      const value = String(journey);
      if (journey <= .28 || appliedJourney <= .28) opening?.style.setProperty('--journey', value);
      if (!onPhone) mist?.style.setProperty('--journey', value);
      appliedJourney = journey;
    }
    const size = target.size;
    visible = size > 0 && target.y + size * .75 > 0 && target.y - size * .75 < height;
    if (canvas.hidden === visible) canvas.hidden = !visible;
    scrollTilt = home ? 0 : clamp(y / Math.max(size * 1.5, 1));
    if (!visible) pose = origin = null;
  }

  function resize() {
    measure();
    if (!target || !target.size) return;
    // The canvas spans twice the slot width. Keep all beads and enough
    // pixels for the full spread, even on high-density screens.
    // The transparent margins also cost a full framebuffer clear and blend.
    // Bound both the backing store and the composited layer on dense phones.
    onPhone = mobile.matches;
    const radius = onPhone ? Math.ceil(target.size) : 256;
    if (radius !== surfaceRadius) {
      surfaceRadius = radius;
      canvas.style.width = canvas.style.height = 2 * radius + 'px';
      previousSize = 0;
    }
    const density = onPhone ? 1.5 : Math.max(1.5, devicePixelRatio);
    const physical = target.size * 2 * density;
    const size = Math.min(1440, Math.max(192, Math.ceil(physical / 64) * 64));
    if (canvas.width !== size) canvas.width = canvas.height = size;
  }

  function draw(now: number) {
    frame = 0;
    if (scrolled) {
      scrollingUntil = now + 120;
      position();
    }
    if (!visible || paused || !target) return;
    const interactive = dragging || pulse > 0 || Math.abs(velocity) > .35 ||
      now - morphStart < 1000 || now - flightStart < 760 || now - arrivalStart < 1300 ||
      journey !== previousJourney || pose?.x !== target.x || pose?.y !== target.y;
    const idleRate = tier === 'low' || !batch ? 30 : 60;
    if (!reduced && !interactive && now - last < 1000 / idleRate - 1) {
      request();
      return;
    }
    const progress = reduced ? 1 : clamp((now - morphStart) / 990);
    const flight = reduced || !origin ? 1 : smooth((now - flightStart) / 760);
    const arc = Math.sin(Math.PI * flight);
    const lift = origin ? Math.min(56, Math.abs(origin.x - target.x) * .14) : 0;
    const previousPose = pose;
    pose = origin && flight < 1 ? {
      x: mix(origin.x, target.x, flight),
      y: mix(origin.y, target.y, flight) - lift * arc,
      size: mix(origin.size, target.size, flight) * (1 + .22 * arc),
    } : target;
    const size = pose.size * (1 - scrollTilt * .18);
    if (previousPose?.x !== pose.x || previousPose.y !== pose.y || previousSize !== size) {
      canvas.style.transform = 'translate3d(' + (pose.x - size) + 'px,' + (pose.y - size) + 'px,0) scale(' + (size / surfaceRadius) + ')';
      previousSize = size;
    }
    // Compositor movement follows every frame. Don't run the full shader
    // at 120 Hz on phones or redraw a finished pose just to move it.
    const scrolling = now < scrollingUntil;
    const rate = !batch ? 30 : onPhone ? 60 : Infinity;
    if (!reduced && !dragging && (now - last < 1000 / rate - 1 ||
        (onPhone && scrolling && journey === previousJourney && (pin || scrollTilt === 1) &&
          progress === 1 && !pulse && flight === 1 && now - arrivalStart > 1300 && Math.abs(velocity) < .35))) {
      request();
      return;
    }
    const step = reduced ? 0 : Math.min(.05, (now - last) / 1000);
    last = now;
    time += step;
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
    if (batch) {
      batch.draw(progress, journey, sweep, scatter, ct, st, cp, sp, cy, unit, time);
    } else if (ctx) {
      if (progress !== previousProgress || journey !== previousJourney) interpolate(progress, journey);
      paint2d(ctx, center, cy, unit, sweep, scatter, ct, st, cp, sp,
        !reduced && scrolling && !dragging);
    }
    previousProgress = progress;
    previousJourney = journey;
    if (!reduced) request();
  }

  // WebGL only needs a CPU snapshot when navigation interrupts the animation.
  function interpolate(progress: number, fraction: number) {
    for (let i = 0; i < particles.length; i++) {
      const blend = progress === 1 ? 1 : smooth((progress - .23 * particles[i].tint) / .77);
      for (let k = i * 3; k < i * 3 + 3; k++) {
        current[k] = mix(from[k], mix(to[k], portrait[k], fraction), blend);
      }
    }
  }

  function paint2d(ctx: CanvasRenderingContext2D, center:number, cy:number, unit:number,
    sweep:number, scatter:number, ct:number, st:number, cp:number, sp:number, scrolling:boolean) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const sw = Math.sin(time * 1.35), cw = Math.cos(time * 1.35);
    const sy = Math.sin(time), cyPhase = Math.cos(time);
    const sl = Math.sin(time * 2.5), cl = Math.cos(time * 2.5);
    let alpha = 1;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      // Canvas 2D issues a separate draw call per bead. While swiping,
      // keep the brightest glints and the large beads that define the shape.
      if (scrolling && !p.sparkle && p.size < .039) continue;
      const k = 3 * i;
      const j = i * 4;
      const wave = cw * phases[j] + sw * phases[j+1];
      const jitter = (p.stray ? .12 : .014) + scatter * p.tint;
      const x = current[k] + jitter * wave;
      const y = current[k+1] + jitter * (cyPhase * phases[j+1] - sy * phases[j]);
      const z = current[k+2] + sweep * .45 * wave;
      const depth = z * ct - x * st;
      const px = center + unit * (x * ct + z * st);
      const py = cy - unit * (y * cp - depth * sp);
      const shine = Math.max(0, cl * phases[j+3] - sl * phases[j+2]);
      const cube = shine * shine * shine;
      const twinkle = cube * cube * cube * cube;
      const d = Math.max(1.2, unit * p.size * (scrolling ? 1.22 : 1) * (1 + depth * 0.25 + wave * 0.13));
      const light = p.tint * 4.1 + depth * 2 + 1.1 + y + x * -0.85 + twinkle * 2;
      const col = Math.max(0, Math.min(8, Math.floor(light + (p.stray ? 2.6 : 0))));
      const opacity = p.stray ? 0.58 + 0.4 * wave : 0.94;
      if (opacity !== alpha) ctx.globalAlpha = alpha = opacity;
      ctx.drawImage(atlas, col * 32, 0, 32, 32, px - d / 2, py - d / 2, d, d);
      if (p.sparkle && twinkle > 0.08) {
        const length = unit * 0.075 * twinkle;
        ctx.globalAlpha = alpha = twinkle;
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
  // The slot and story track sizing and rotation. Ignore height-only changes
  // to the fixed viewport while Safari's address bar slides in or out.
  let viewportWidth = 0;
  const viewport = new ResizeObserver(([entry]) => {
    const { width, height: nextHeight } = entry.contentRect;
    height = nextHeight;
    if (!onPhone || !pin || width !== viewportWidth) resize();
    viewportWidth = width;
  });
  viewport.observe(shell);
  const layout = new ResizeObserver(measure);
  function attach(next: HTMLButtonElement | null) {
    if (button) {
      observer.unobserve(button);
      layout.disconnect();
      button.removeEventListener('pointerdown', down);
      button.removeEventListener('lostpointercapture', release);
      button.removeEventListener('pointerenter', enter);
      button.removeEventListener('pointerleave', leave);
      button.removeEventListener('click', activate);
    }
    dragging = over = moved = false;
    button = next;
    story = next?.closest<HTMLElement>('.lake-story') ?? null;
    opening = story?.querySelector<HTMLElement>('.opening-copy') ?? null;
    if (story) layout.observe(story);
    pin = null;
    appliedJourney = -1;
    if (button) {
      observer.observe(button);
      // Search and filter controls can move the slot without resizing it.
      for (const sibling of Array.from(button.parentElement?.children ?? [])) {
        if (sibling !== button) layout.observe(sibling);
      }
      button.addEventListener('pointerdown', down);
      button.addEventListener('lostpointercapture', release);
      button.addEventListener('pointerenter', enter);
      button.addEventListener('pointerleave', leave);
      button.addEventListener('click', activate);
    }
  }
  resize();
  window.addEventListener('scroll', scroll, { passive: true });
  window.addEventListener('pointermove', move);
  document.addEventListener('visibilitychange', request);

  return {
    update(id: DestinationId, slot: HTMLButtonElement | null, disableMotion: boolean, inactive: boolean) {
      reduced = disableMotion;
      paused = inactive;
      const now = performance.now();
      if (id !== destination) {
        if (batch && previousProgress >= 0) interpolate(previousProgress, previousJourney);
        previousProgress = previousJourney = -1;
        from.set(current);
        to = shape(id);
        batch?.setShapes(from, to);
        morphStart = destination && pose ? now : now - 1000;
        destination = id;
        canvas.style.filter = sculptures[id].hue ? 'hue-rotate(' + sculptures[id].hue + 'deg)' : 'none';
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
      welcome?.removeEventListener('close', request);
      cancelAnimationFrame(frame);
      attach(null);
      batch?.dispose();
      observer.disconnect();
      viewport.disconnect();
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('pointermove', move);
      document.removeEventListener('visibilitychange', request);
    },
  };
}
