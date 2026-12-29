import { useEffect, useRef, useState } from 'react';
import type { DestinationId } from '@/world/types';
import { RoomObjects } from './RoomInteractions';
import { useHouse } from './houseContext';
import { roomImage as source } from './walkThrough';
import { roomMotion } from './roomMotion';
import { lightCourtyard } from './courtyard';
import { ambientClock, fitPainting } from './renderBudget';

type MotionProps = { reduced: boolean; paused: boolean };
type Scene = { id: DestinationId; key: number; enter: boolean };

// Decode before committing a new layer. Keep the outgoing scene running
// underneath until the incoming one is opaque, even on rapid navigation.
export function RoomBackdrop({ destination, ...motion }: MotionProps & { destination: DestinationId }) {
  const [layers, setLayers] = useState<Scene[]>([{ id: destination, key: 0, enter: false }]);
  const active = layers[layers.length - 1];
  useEffect(() => {
    if (active.id === destination) return;
    let cancelled = false;
    const image = new Image();
    image.src = source(destination);
    const reveal = () => {
      if (cancelled) return;
      const next = { id: destination, key: active.key + 1, enter: !motion.reduced && !motion.paused };
      setLayers(previous => next.enter ? [...previous.slice(-3), next] : [next]);
    };
    image.decode().then(reveal, () => {
      if (image.naturalWidth) reveal();
    });
    return () => { cancelled = true; };
  }, [destination, active, motion.reduced, motion.paused]);

  useEffect(() => {
    if ((motion.paused || motion.reduced) && layers.length > 1) setLayers([active]);
  }, [motion.paused, motion.reduced, layers.length, active]);

  function settle(key: number) {
    // Only discard paintings behind a layer that has finished fading in.
    setLayers(previous => previous.filter(scene => scene.key >= key));
  }

  return layers.map(({ id, key, enter }) => (
    <Painting key={key} room={id} enter={enter} current={key === active.key} onReady={() => settle(key)} {...motion} />
  ));
}

function Painting({ room, enter, reduced, paused, current, onReady }: MotionProps & {
  room: DestinationId; enter: boolean; current: boolean; onReady: () => void;
}) {
  const { impulse } = useHouse();
  const camera = useRef<HTMLDivElement>(null);
  const artwork = useRef<HTMLImageElement>(null);
  const dimmer = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLCanvasElement>(null);
  const retiring = useRef(false);
  useEffect(() => { retiring.current = !current; }, [current]);

  // On wide screens the painting can be taller than the viewport. Scroll the
  // entire artwork (including hit targets) until its lower edge comes into view.
  useEffect(() => {
    if (paused) return;
    const art = artwork.current!.parentElement!;
    const viewport = camera.current!;
    let travel = 0, offset = -1;
    function pan() {
      const next = travel ? Math.min(travel, Math.max(0, window.scrollY)) : 0;
      if (offset === next) return;
      offset = next;
      art.style.translate = '-50% ' + (-offset) + 'px';
    }
    const observer = new ResizeObserver(() => {
      travel = Math.max(0, art.offsetTop + art.offsetHeight - viewport.clientHeight);
      if (travel) window.addEventListener('scroll', pan, { passive: true });
      else window.removeEventListener('scroll', pan);
      pan();
    });
    observer.observe(art);
    observer.observe(viewport);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', pan);
    };
  }, [paused]);

  useEffect(() => {
    if (reduced || paused) return;
    const layer = camera.current!;
    const image = artwork.current!;
    const canvas = surface.current!;
    const shouldPaint = ambientClock();
    const touch = matchMedia('(pointer: coarse)').matches;
    let covered = false;
    const story = room === 'home' ? document.querySelector('.lake-story') : null;
    const visibility = story && new IntersectionObserver(([entry]) => {
      covered = !entry.isIntersecting && entry.boundingClientRect.bottom <= 0;
      sync();
    });
    if (story) visibility?.observe(story);
    let resume = 0;
    const welcome = document.querySelector<HTMLDialogElement>('#welcome[open]');
    let renderer: ReturnType<typeof lightCourtyard> | ReturnType<typeof roomMotion>;
    let pointerX = 0, pointerY = 0, x = 0, y = 0, scroll = 0, progress = 0;
    let frame = 0, last = 0, elapsed = 0, painted = -1;
    const motion = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      pointerX = 2 * event.clientX / innerWidth - 1;
      pointerY = 2 * event.clientY / innerHeight - 1;
    };
    const center = () => { pointerX = pointerY = 0; };
    let cameraInitialized = false, lastShade = 0;
    function approach(value: number, goal: number, decay: number) {
      return Math.abs(goal - value) < .0001 ? goal : goal + (value - goal) * decay;
    }
    function tick(now: number) {
      if (retiring.current) return;
      const dt = Math.min(.05, (now - last) / 1000);
      last = now;
      // Hold the entire background during a swipe on touch screens. Only
      // the small particle layer needs to animate. Ease to the final zoom
      // when the gesture settles, with no jump in the lighting clock.
      elapsed += dt;
      if (!cameraInitialized || x !== pointerX || y !== pointerY || progress !== scroll) {
        const decay = Math.exp(-dt * 6);
        x = approach(x, pointerX, decay);
        y = approach(y, pointerY, decay);
        progress = approach(progress, scroll, decay);
        const zoom = 1.05 + (room === 'home' ? .16 : .085) * progress;
        const shade = Math.min(.54, progress * 1.1);
        if (room !== 'home' && shade !== lastShade) {
          dimmer.current!.style.opacity = String(shade);
          lastShade = shade;
        }
        layer.style.transform = 'translate3d(' + (-1.4*x - 2*progress) + '%,'
          + (-1.25*y - 3*progress) + '%,0) scale(' + zoom + ')';
        cameraInitialized = true;
      }
      // Keep camera easing at display speed, cap the ambient effect at 30 fps.
      if (renderer && shouldPaint(now)) {
        renderer.draw(elapsed, 6*x, 4*y + 5*progress);
        if (painted < 0) canvas.style.opacity = '1';
        painted = elapsed;
      }
      frame = requestAnimationFrame(tick);
    }
    function sync(event?: Event) {
      window.clearTimeout(resume);
      if (touch && event?.type === 'scroll' && cameraInitialized) {
        cancelAnimationFrame(frame);
        frame = 0;
        resume = window.setTimeout(sync, 160);
        return;
      }
      scroll = Math.min(1, Math.max(0, window.scrollY / innerHeight));
      if (document.hidden || covered || welcome?.open) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    }
    function load() {
      if (!image.naturalWidth) return;
      fitPainting(canvas);
      renderer = room === 'home' ? lightCourtyard(canvas, image) : roomMotion(canvas, room, image, impulse);
    }
    const sizing = new ResizeObserver(() => {
      if (!renderer || !fitPainting(canvas)) return;
      if (room === 'home') {
        canvas.getContext('webgl2')?.viewport(0, 0, canvas.width, canvas.height);
      } else {
        canvas.getContext('2d')?.setTransform(canvas.width / 376, 0, 0, canvas.height / 212, 0, 0);
      }
    });
    sizing.observe(canvas.parentElement!);
    function lost(e: Event) {
      e.preventDefault();
      painted = -1;
      renderer = undefined;
      canvas.style.opacity = '0';
    }
    // Defer setup until the next frame so discarded mounts never compile
    // a courtyard shader or upload the painting twice.
    const init = requestAnimationFrame(() => {
      if (image.complete) load();
      else image.addEventListener('load', load);
    });
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', load);
    window.addEventListener('pointermove', motion, { passive: true });
    document.documentElement.addEventListener('pointerleave', center);
    window.addEventListener('blur', center);
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    document.addEventListener('visibilitychange', sync);
    welcome?.addEventListener('close', sync, { once: true });
    sync();
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(init);
      window.clearTimeout(resume);
      sizing.disconnect();
      visibility?.disconnect();
      welcome?.removeEventListener('close', sync);
      renderer?.dispose();
      canvas.style.opacity = '0';
      layer.style.removeProperty('transform');
      dimmer.current?.style.removeProperty('opacity');
      image.removeEventListener('load', load);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', load);
      window.removeEventListener('pointermove', motion);
      document.documentElement.removeEventListener('pointerleave', center);
      window.removeEventListener('blur', center);
      window.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [paused, reduced, room, impulse]);

  return <div className="lake-landscape" data-room={room} data-enter={enter} onAnimationEnd={e => { if (e.target === e.currentTarget) onReady(); }} ref={camera}>
    <div className="room-haze" style={{backgroundImage: "url(" + source(room) + ")"}} />
    <div className="room-art">
    <img ref={artwork} src={source(room)} fetchPriority="high" alt="" />
    <canvas ref={surface} width={1344} height={756} />
    <RoomObjects room={room} />
    </div>
    <div className="room-shade" ref={dimmer} />
  </div>;
}
