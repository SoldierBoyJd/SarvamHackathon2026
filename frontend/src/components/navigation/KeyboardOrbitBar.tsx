import React from 'react';
import {
  Home,
  MessageCircleHeart,
  Phone,
  BookImage,
  Gamepad2,
  CalendarHeart,
  Users,
  Eye,
  EyeOff,
  Box,
} from 'lucide-react';
import { ORBIT_NODE_ORDER } from '@/world/sceneConfig';
import { useWorldStore } from '@/world/worldStore';
import type { DestinationId } from '@/world/types';

const ICONS: Record<DestinationId, React.ComponentType<{ className?: string }>> = {
  home: Home,
  conversations: MessageCircleHeart,
  calls: Phone,
  memories: BookImage,
  activities: Gamepad2,
  together: CalendarHeart,
  family: Users,
  'ai-companion': Home,
  settings: Home,
};

const LABELS: Record<DestinationId, string> = {
  home: 'Home',
  conversations: 'Chats',
  calls: 'Calls',
  memories: 'Memories',
  activities: 'Activities',
  together: 'Together',
  family: 'Family',
  'ai-companion': 'AI Helper',
  settings: 'Settings',
};

interface KeyboardOrbitBarProps {
  onSelectDestination: (id: DestinationId) => void;
}

export const KeyboardOrbitBar: React.FC<KeyboardOrbitBarProps> = ({ onSelectDestination }) => {
  const activeDestination = useWorldStore((s) => s.activeDestination);
  const webglSupported = useWorldStore((s) => s.webglSupported);
  const prefer2DFallback = useWorldStore((s) => s.prefer2DFallback);
  const exploreWorldMode = useWorldStore((s) => s.exploreWorldMode);
  const setFocusedNode = useWorldStore((s) => s.setFocusedNode);
  const setPrefer2DFallback = useWorldStore((s) => s.setPrefer2DFallback);
  const setExploreWorldMode = useWorldStore((s) => s.setExploreWorldMode);

  const is3DActive = webglSupported && !prefer2DFallback;

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      const next = (idx + 1) % ORBIT_NODE_ORDER.length;
      const nextBtn = document.getElementById(`orbit-pill-${ORBIT_NODE_ORDER[next]}`);
      nextBtn?.focus();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = (idx - 1 + ORBIT_NODE_ORDER.length) % ORBIT_NODE_ORDER.length;
      const prevBtn = document.getElementById(`orbit-pill-${ORBIT_NODE_ORDER[prev]}`);
      prevBtn?.focus();
    }
  };

  return (
    <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-[#FFE4BC]/20 bg-[#1B1410]/78 px-2.5 py-1.5 shadow-[0_10px_30px_rgba(0,0,0,0.4)] backdrop-blur-md">
      <nav aria-label="3D Orbit destinations" className="flex flex-wrap items-center gap-1">
        {ORBIT_NODE_ORDER.map((id, idx) => {
          const Icon = ICONS[id];
          const isActive = activeDestination === id;
          return (
            <button
              key={id}
              id={`orbit-pill-${id}`}
              type="button"
              onClick={() => onSelectDestination(id)}
              onFocus={() => setFocusedNode(id)}
              onBlur={() => setFocusedNode(null)}
              onMouseEnter={() => setFocusedNode(id)}
              onMouseLeave={() => setFocusedNode(null)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              aria-current={isActive ? 'page' : undefined}
              className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-all ${
                isActive
                  ? 'bg-gradient-to-r from-[#F4C27A] to-[#D98842] text-[#24160E] shadow-[0_0_14px_rgba(243,182,112,0.55)]'
                  : 'text-[#F5EAD9]/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{LABELS[id]}</span>
            </button>
          );
        })}
      </nav>

      {is3DActive && (
        <div className="ml-1 flex items-center gap-1 border-l border-white/15 pl-2">
          <button
            type="button"
            onClick={() => setExploreWorldMode(!exploreWorldMode)}
            aria-label={exploreWorldMode ? 'Show content cards' : 'Explore 3D world'}
            title={exploreWorldMode ? 'Show content cards' : 'Explore 3D world'}
            className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11px] font-medium transition-colors ${
              exploreWorldMode
                ? 'bg-[#E69D52]/30 text-[#FFE5BE]'
                : 'text-[#E6D9CA]/80 hover:bg-white/10 hover:text-white'
            }`}
          >
            {exploreWorldMode ? (
              <>
                <Eye className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Show Cards</span>
              </>
            ) : (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Explore 3D</span>
              </>
            )}
          </button>
        </div>
      )}

      {webglSupported && (
        <button
          type="button"
          onClick={() => setPrefer2DFallback(!prefer2DFallback)}
          aria-label={prefer2DFallback ? 'Switch to 3D World' : 'Switch to 2D View'}
          title={prefer2DFallback ? 'Switch to 3D World' : 'Switch to 2D View'}
          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full px-2 text-[11px] font-medium text-[#E6D9CA]/75 transition-colors hover:bg-white/10 hover:text-white"
        >
          <Box className="h-3.5 w-3.5" />
          <span>{prefer2DFallback ? '3D' : '2D'}</span>
        </button>
      )}
    </div>
  );
};
