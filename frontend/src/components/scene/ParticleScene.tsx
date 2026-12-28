import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useWorldStore } from '@/world/worldStore';
import type { DestinationId } from '@/world/types';
import { createScene } from './particleEngine';
import { RoomBackdrop } from './RoomBackdrop';
import { sculptures } from './sculptures';
import './scene.css';

const Slot = createContext<(el: HTMLButtonElement | null) => void>(() => {});
const Destination = createContext<DestinationId>('home');

// Every page provides a real keyboard and pointer target in its own layout.
// The shared drawing surface is transparent to input, even during a flight.
export function ParticleSlot({ className = '' }: { className?: string }) {
  const reduced = useWorldStore(s => s.reducedMotion);
  const id = useContext(Destination);
  const attach = useContext(Slot);
  return <button ref={attach} type="button" className={'particle-slot ' + className}
    aria-label={'Spin the particle ' + (id === 'home' ? 'heart and family portrait' : sculptures[id].name)} disabled={reduced}
    title={reduced ? undefined : 'Drag to turn · Tap to scatter'} />;
}

const stars = Array.from({ length: 72 }, (_, i) =>
  <i key={i} style={{ left: `${(i * 83.63) % 100}%`, top: `${(i * i * 16.87) % 80}%`,
    animationDelay: `-${i * .57}s`, animationDuration: `${6 + i % 5}s` }} />);

export function ParticleScene({ destination, paused, covered, children }: {
  destination: DestinationId; paused: boolean; covered: boolean; children: ReactNode;
}) {
  const reduced = useWorldStore(s => s.reducedMotion);
  const [slot, setSlot] = useState<HTMLButtonElement | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<ReturnType<typeof createScene>>(undefined);

  useLayoutEffect(() => {
    engine.current = createScene(canvas.current!, stage.current!);
    return () => engine.current?.destroy();
  }, []);

  useLayoutEffect(() => {
    engine.current?.update(destination, slot, reduced, paused);
  }, [destination, slot, reduced, paused]);

  return (
    <>
      <div ref={stage} className="lake-stage" data-scene={destination}>
        <RoomBackdrop destination={destination} paused={paused || covered} reduced={reduced} />
        <div className="lake-mist" />
        <div className="lake-stars" hidden={paused}>{stars}</div>
      </div>
      <div className="particle-layer" aria-hidden="true"><canvas ref={canvas} /></div>
      <Destination.Provider value={destination}>
        <Slot.Provider value={setSlot}>{children}</Slot.Provider>
      </Destination.Provider>
    </>
  );
}
