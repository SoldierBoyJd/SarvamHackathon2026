import { useEffect, useRef } from 'react';
import { lightCourtyard } from '@/components/scene/courtyard';
import { roomMotion } from '@/components/scene/roomMotion';
import { roomImage } from '@/components/scene/walkThrough';
import { useWorldStore } from '@/world/worldStore';
import { BRAND } from '@/config/brand';

const paintings = {
  home: ['Every family', 'has a story.'],
  together: ['Gather the people', 'you love.'],
  memories: ['Some things', 'stay with us.'],
};

type Scene = keyof typeof paintings;

function Painting({ room }: { room: Scene }) {
  const image = useRef<HTMLImageElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const reduced = useWorldStore(state => state.reducedMotion);

  useEffect(() => {
    if (reduced) return;
    const art = image.current!;
    const surface = canvas.current!;
    let frame = 0, last = -100, stopped = false;
    let renderer: ReturnType<typeof lightCourtyard> | ReturnType<typeof roomMotion>;
    function tick(now: number) {
      if (now - last >= 32) {
        renderer?.draw(now / 1000, 0, 0);
        last = now;
      }
      frame = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(frame);
      if (!document.hidden && renderer) frame = requestAnimationFrame(tick);
    }
    art.decode().then(() => {
      if (stopped) return;
      renderer = room === 'home' ? lightCourtyard(surface, art)
        : roomMotion(surface, room, art, { current: -10000 });
      if (renderer) {
        renderer.draw(0, 0, 0);
        surface.hidden = false;
        sync();
      }
    }).catch(() => { /* The original illustration remains visible. */ });
    document.addEventListener('visibilitychange', sync);
    return () => {
      stopped = true;
      surface.hidden = true;
      cancelAnimationFrame(frame);
      renderer?.dispose();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [room, reduced]);

  return <div className="auth-painting" aria-hidden="true">
    <img ref={image} src={roomImage(room)} alt="" fetchPriority="high" />
    <canvas hidden ref={canvas} width={1344} height={756} />
  </div>;
}

export function AuthScene({ room }: { room: Scene }) {
  const [first, second] = paintings[room];
  return <aside className="auth-scene">
    <Painting key={room} room={room} />
    <div className="auth-brand">
      <svg viewBox="0 0 42 44" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 19 21 4l18 15M7 16v18q0 5 5 5h18q5 0 5-5V16" />
        <path d="M21 39v-9c0-6 3-10 10-11 0 6-3 10-10 10m0 5c0-6-4-9-10-10 0 6 4 9 10 9" />
      </svg>
      {BRAND.name}
    </div>
    <p key={second} className="auth-quote">{first}<br/><em>{second}</em></p>
  </aside>;
}

