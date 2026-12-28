import { useEffect, useRef, useState } from 'react';
import { BookHeart, CalendarHeart, ChevronLeft, ChevronRight, MessageCircleHeart, Video } from 'lucide-react';
import { lightCourtyard } from '@/components/scene/courtyard';
import { roomMotion } from '@/components/scene/roomMotion';
import { roomImage } from '@/components/scene/walkThrough';
import { useWorldStore } from '@/world/worldStore';
import { BRAND } from '@/config/brand';
import { ambientClock, fitPainting } from '@/components/scene/renderBudget';

const paintings = {
  home: ['Every family', 'has a story.'],
  together: ['Gather the people', 'you love.'],
  memories: ['Some things', 'stay with us.'],
  calls: ['One rooftop,', 'miles apart.'],
};

type Scene = keyof typeof paintings;

const tour = [
  { room: 'home', icon: MessageCircleHeart, label: 'Daily question', example: 'Which dish takes you back to childhood?' },
  { room: 'memories', icon: BookHeart, label: 'Family album', example: 'Diwali on the terrace · 6 photos and a voice story' },
  { room: 'calls', icon: Video, label: 'Video calls', example: 'Sunday chai with Aaji, Ma and Papa' },
  { room: 'together', icon: CalendarHeart, label: 'Family calendar', example: 'Dada’s birthday lunch · Sunday at 1 PM' },
] as const;

function Painting({ room }: { room: Scene }) {
  const image = useRef<HTMLImageElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const reduced = useWorldStore(state => state.reducedMotion);

  useEffect(() => {
    if (reduced) return;
    const art = image.current!;
    const surface = canvas.current!;
    let frame = 0, stopped = false;
    const shouldPaint = ambientClock();
    const welcome = document.querySelector<HTMLDialogElement>('#welcome[open]');
    let renderer: ReturnType<typeof lightCourtyard> | ReturnType<typeof roomMotion>;
    function tick(now: number) {
      if (shouldPaint(now)) {
        renderer?.draw(now / 1000, 0, 0);
      }
      frame = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(frame);
      if (!document.hidden && !welcome?.open && renderer) frame = requestAnimationFrame(tick);
    }
    art.decode().then(() => {
      if (stopped) return;
      fitPainting(surface, true);
      renderer = room === 'home' ? lightCourtyard(surface, art)
        : roomMotion(surface, room, art, { current: -10000 });
      if (renderer) {
        renderer.draw(0, 0, 0);
        surface.hidden = false;
        sync();
      }
    }).catch(() => { /* The original illustration remains visible. */ });
    document.addEventListener('visibilitychange', sync);
    welcome?.addEventListener('close', sync, { once: true });
    return () => {
      stopped = true;
      welcome?.removeEventListener('close', sync);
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

export function AuthScene({ room, preview = false }: { room: Scene; preview?: boolean }) {
  const [index, setIndex] = useState(0);
  const { room: sample, icon: Icon, label, example } = tour[index];
  const scene = preview ? sample : room;
  const [first, second] = paintings[scene];
  return <aside className="auth-scene" data-preview={preview || undefined}>
    <Painting key={scene} room={scene} />
    <div className="auth-brand">
      <img src="/apnaa-192.png" width="64" height="64" alt="" />
      {BRAND.name}
    </div>
    <div>
      <p key={second} className="auth-quote">{first}<br/><em>{second}</em></p>
      {preview && <section aria-label="Preview Apnaa" aria-roledescription="carousel" className="auth-tour">
        <div aria-live="polite" aria-atomic="true">
          <small><Icon size={16}/> {label} <span>{index + 1} / {tour.length}</span></small>
          <p>{example}</p>
        </div>
        <button aria-label="Previous preview" onClick={() => setIndex((index + tour.length - 1) % tour.length)}><ChevronLeft size={18}/></button>
        <button aria-label="Next preview" onClick={() => setIndex((index + 1) % tour.length)}><ChevronRight size={18}/></button>
      </section>}
    </div>
  </aside>;
}

