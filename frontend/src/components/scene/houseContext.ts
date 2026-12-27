import { createContext, useContext } from 'react';
import type { DestinationId } from '@/world/types';

// Targets use the painting coordinates used by roomMotion, before cover cropping.
export type Item = [label: string, x: number, y: number, width: number, height: number, action: string, cover?: string, passage?: 'door' | 'opening'];

export const House = createContext<{
  room: DestinationId; items: Item[];
  activate: (item: Item, target: HTMLButtonElement) => void;
  impulse: { current: number };
} | null>(null);

export function useHouse() {
  const house = useContext(House);
  if (!house) throw new Error('Room objects require the shared room interaction provider.');
  return house;
}
