import React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAppPreferences } from '@/offline/queue/syncStore';
import {
  Home,
  MessageCircleHeart,
  Phone,
  BookImage,
  Gamepad2,
  CalendarHeart,
  Users,
  Sprout,
} from 'lucide-react';

export interface OrbitalItem {
  id: string;
  label: string;
  to?: string;
  badge?: number;
  icon: React.ComponentType<{ className?: string }>;
  onClick?: () => void;
}

/**
 * Desktop & Tablet Polar Orbital Arc Navigation
 * Supports both Expanded (full sweeping orbital arc + labels) and Contracted (compact icon dock).
 */
export const DesktopOrbitalRail: React.FC<{ expanded: boolean }> = ({ expanded }) => {
  const location = useLocation();
  const { setSidebarExpanded } = useAppPreferences();

  const items: OrbitalItem[] = [
    { id: 'home', label: 'Home', to: '/', icon: Home },
    { id: 'chats', label: 'Chats', to: '/conversations', badge: 3, icon: MessageCircleHeart },
    { id: 'calls', label: 'Calls', to: '/calls', icon: Phone },
    { id: 'memories', label: 'Memories', to: '/memories', icon: BookImage },
    { id: 'activities', label: 'Activities', to: '/activities', icon: Gamepad2 },
    { id: 'together', label: 'Together', to: '/together', icon: CalendarHeart },
    { id: 'family', label: 'Family', to: '/family', icon: Users },
  ];

  // Compact contracted vertical dock
  if (!expanded) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 py-4">
        <button
          type="button"
          onClick={() => setSidebarExpanded(true)}
          aria-label="Expand sidebar"
          title="Expand sidebar"
          className="hearth-emblem-glow mb-2 flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border border-[#FFE4BC]/50 bg-gradient-to-br from-[#F3C07A] via-[#C67B3E] to-[#4A2E1B] text-[#FFFDF9] transition-transform hover:scale-105"
        >
          <Sprout className="h-6 w-6" />
        </button>

        <nav aria-label="Compact family rooms" className="flex flex-col items-center gap-2">
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = item.to
              ? item.to === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(item.to)
              : false;

            const iconPill = (
              <span
                title={item.label}
                className={`relative flex h-11 w-11 items-center justify-center rounded-full border transition-all duration-200 ${
                  isActive
                    ? 'border-[#FFE6C2] bg-gradient-to-br from-[#F7C77E] to-[#D4833E] text-[#24160E] shadow-[0_0_20px_rgba(243,182,112,0.65)]'
                    : 'border-white/18 bg-[#231A15]/75 text-[#FBF5EC] backdrop-blur-sm hover:border-[#F3B670]/60 hover:bg-[#34261E]'
                }`}
              >
                <Icon className="h-4.5 w-4.5" />
                {item.badge && (
                  <span className="absolute -right-1 -top-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-[#E0463A] px-1 text-[10px] font-bold text-white shadow">
                    {item.badge}
                  </span>
                )}
              </span>
            );

            if (item.to) {
              return (
                <NavLink key={item.id} to={item.to} aria-label={item.label}>
                  {iconPill}
                </NavLink>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                onClick={item.onClick}
                className="cursor-pointer"
              >
                {iconPill}
              </button>
            );
          })}
        </nav>
      </div>
    );
  }

  // Expanded Polar Orbital Arc
  const startAngle = -62;
  const endAngle = 62;
  const step = (endAngle - startAngle) / (items.length - 1);
  const arcRadius = 152;
  const centerX = 44;
  const centerY = 230;

  return (
    <div className="relative flex flex-1 items-center">
      <div className="relative h-[460px] w-full">
        <svg
          aria-hidden="true"
          viewBox="0 0 280 460"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <defs>
            <radialGradient id="hearthGlow" cx="16%" cy="50%" r="55%">
              <stop offset="0%" stopColor="rgba(244, 184, 108, 0.36)" />
              <stop offset="50%" stopColor="rgba(230, 157, 82, 0.10)" />
              <stop offset="100%" stopColor="rgba(230, 157, 82, 0)" />
            </radialGradient>
          </defs>
          <rect x="0" y="0" width="280" height="460" fill="url(#hearthGlow)" />

          <circle
            cx={centerX}
            cy={centerY}
            r="68"
            fill="none"
            stroke="rgba(255, 224, 178, 0.28)"
            strokeWidth="1"
          />
          <circle
            cx={centerX}
            cy={centerY}
            r="112"
            fill="none"
            stroke="rgba(255, 224, 178, 0.18)"
            strokeWidth="1"
          />
          <circle
            cx={centerX}
            cy={centerY}
            r={arcRadius}
            fill="none"
            stroke="rgba(255, 224, 178, 0.24)"
            strokeWidth="1.2"
          />
          <circle
            cx={centerX}
            cy={centerY}
            r="204"
            fill="none"
            stroke="rgba(255, 224, 178, 0.10)"
            strokeWidth="1"
            strokeDasharray="3 6"
          />

          {items.map((item, idx) => {
            const angleRad = ((startAngle + idx * step) * Math.PI) / 180;
            const x2 = centerX + Math.cos(angleRad) * arcRadius;
            const y2 = centerY + Math.sin(angleRad) * arcRadius;
            return (
              <line
                key={item.id}
                x1={centerX}
                y1={centerY}
                x2={x2}
                y2={y2}
                stroke="rgba(255, 224, 178, 0.14)"
                strokeWidth="1"
              />
            );
          })}
        </svg>

        <button
          type="button"
          onClick={() => setSidebarExpanded(false)}
          aria-label="Contract sidebar"
          title="Contract sidebar"
          style={{ left: `${centerX - 36}px`, top: `${centerY - 36}px` }}
          className="hearth-emblem-glow absolute z-10 flex h-[72px] w-[72px] cursor-pointer items-center justify-center rounded-full border border-[#FFE4BC]/50 bg-gradient-to-br from-[#F3C07A] via-[#C67B3E] to-[#4A2E1B] text-[#FFFDF9] transition-transform hover:scale-105"
        >
          <Sprout className="h-8 w-8 drop-shadow" />
        </button>

        <nav aria-label="Orbital family rooms" className="absolute inset-0 z-10">
          {items.map((item, idx) => {
            const Icon = item.icon;
            const angleRad = ((startAngle + idx * step) * Math.PI) / 180;
            const x = centerX + Math.cos(angleRad) * arcRadius;
            const y = centerY + Math.sin(angleRad) * arcRadius;

            const isActive = item.to
              ? item.to === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(item.to)
              : false;

            const nodeContent = (
              <div className="group flex items-center gap-2.5">
                <span
                  className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-all duration-200 ${
                    isActive
                      ? 'h-12 w-12 border-[#FFE6C2] bg-gradient-to-br from-[#F7C77E] to-[#D4833E] text-[#24160E] shadow-[0_0_24px_rgba(243,182,112,0.75)]'
                      : 'border-white/20 bg-[#231A15]/75 text-[#FBF5EC] backdrop-blur-sm group-hover:border-[#F3B670]/60 group-hover:bg-[#34261E]'
                  }`}
                >
                  <Icon className={isActive ? 'h-5 w-5' : 'h-4 w-4'} />
                  {item.badge && (
                    <span className="absolute -right-1 -top-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-[#E0463A] px-1 text-[10px] font-bold text-white shadow">
                      {item.badge}
                    </span>
                  )}
                </span>
                <span
                  className={`text-xs font-medium tracking-wide ${
                    isActive
                      ? 'font-semibold text-[#FFE6C2]'
                      : 'text-[#F5EAD9]/85 group-hover:text-white'
                  }`}
                >
                  {item.label}
                </span>
              </div>
            );

            const posStyle: React.CSSProperties = {
              position: 'absolute',
              left: `${x - (isActive ? 24 : 20)}px`,
              top: `${y - (isActive ? 24 : 20)}px`,
            };

            if (item.to) {
              return (
                <NavLink key={item.id} to={item.to} style={posStyle}>
                  {nodeContent}
                </NavLink>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                style={posStyle}
                className="cursor-pointer text-left"
              >
                {nodeContent}
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
};

/**
 * Mobile Full Circular Orbital Ring (shown at the top of Home on mobile)
 */
export const MobileCircularOrbit: React.FC = () => {
  const navigate = useNavigate();

  const angles = [-90, -30, 30, 90, 150, 210];
  const items: Array<OrbitalItem & { angle: number }> = [
    { id: 'home', label: 'Home', to: '/', icon: Home, angle: angles[0] },
    { id: 'calls', label: 'Calls', to: '/calls', icon: Phone, angle: angles[1] },
    { id: 'family', label: 'Family', to: '/family', icon: Users, angle: angles[2] },
    { id: 'together', label: 'Together', to: '/together', icon: CalendarHeart, angle: angles[3] },
    { id: 'activities', label: 'Activities', to: '/activities', icon: Gamepad2, angle: angles[4] },
    { id: 'chats', label: 'Chats', to: '/conversations', badge: 3, icon: MessageCircleHeart, angle: angles[5] },
  ];

  const radius = 90;

  return (
    <div className="relative mx-auto my-2 flex h-60 w-60 items-center justify-center md:hidden">
      <div className="pointer-events-none absolute inset-2 rounded-full border border-[#F5D6B0]/25" />
      <div className="pointer-events-none absolute inset-9 rounded-full border border-dashed border-[#F5D6B0]/18" />

      <div className="hearth-emblem-glow flex h-16 w-16 items-center justify-center rounded-full border border-[#FFE4BC]/50 bg-gradient-to-br from-[#F3C07A] via-[#C67B3E] to-[#4A2E1B] text-white">
        <Sprout className="h-7 w-7" />
      </div>

      {items.map((item) => {
        const Icon = item.icon;
        const rad = (item.angle * Math.PI) / 180;
        const x = Math.cos(rad) * radius;
        const y = Math.sin(rad) * radius;
        const isHomeNode = item.id === 'home';

        return (
          <button
            key={item.id}
            type="button"
            aria-label={item.label}
            title={item.label}
            onClick={() => (item.to ? navigate(item.to) : item.onClick?.())}
            style={{ transform: `translate(${x}px, ${y}px)` }}
            className={`absolute flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border transition-transform active:scale-95 ${
              isHomeNode
                ? 'border-[#FFE6C2] bg-gradient-to-br from-[#F7C77E] to-[#D4833E] text-[#24160E] shadow-[0_0_18px_rgba(243,182,112,0.65)]'
                : 'border-white/20 bg-[#231A15]/80 text-[#FBF5EC] backdrop-blur-sm'
            }`}
          >
            <Icon className="h-4.5 w-4.5" />
            {item.badge && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E0463A] px-1 text-[10px] font-bold text-white">
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
