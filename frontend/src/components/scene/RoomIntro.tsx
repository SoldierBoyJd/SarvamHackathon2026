import type { ReactNode } from 'react';
import { ParticleSlot } from './ParticleScene';

export function RoomIntro({ caption, title, description, children }: {
  caption: string; title: ReactNode; description: ReactNode; children?: ReactNode;
}) {
  return (
    <header className="room-intro">
      <div className="intro-copy">
        <p className="micro">{caption}</p>
        <h1>{title}</h1>
        <p className="intro-description">{description}</p>
        {children}
      </div>
      <ParticleSlot />
    </header>
  );
}
