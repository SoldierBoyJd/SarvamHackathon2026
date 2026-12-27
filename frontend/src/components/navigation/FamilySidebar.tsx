import { SignOutButton } from '@/features/auth/SignOutButton';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { NavLink } from 'react-router-dom';
import {
  Home, MessageCircleHeart, Phone, BookImage, Gamepad2, CalendarHeart, Users, Sprout,
  ArrowUpRight, Bot, Settings, Search, Sun, Moon, Box, Bell, Pause, Play, X,
} from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { SyncStatusPill } from '@/components/feedback/SyncStatusPill';
import { useAppPreferences } from '@/offline/queue/syncStore';
import { useWorldStore } from '@/world/worldStore';
import { familyService } from '@/services/familyService';

export const FAMILY_ROOMS = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/conversations', label: 'Chats', icon: MessageCircleHeart },
  { to: '/calls', label: 'Calls', icon: Phone },
  { to: '/memories', label: 'Memories', icon: BookImage },
  { to: '/activities', label: 'Activities', icon: Gamepad2 },
  { to: '/together', label: 'Together', icon: CalendarHeart },
  { to: '/family', label: 'Family', icon: Users },
];

const extras = [
  { to: '/ai-companion', label: 'AI helper', icon: Bot },
  { to: '/settings', label: 'Settings & privacy', icon: Settings },
];

export function ThemeSwitch({ label = false }: { label?: boolean }) {
  const setTheme = useAppPreferences(s => s.setTheme);
  return (
    <button className="theme-switch" aria-label="Toggle light and dark mode" title="Toggle light and dark mode"
      onClick={() => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark')}>
      <Sun size={18} /><Moon size={18} />
      {label && 'Change theme'}
    </button>
  );
}

export type Panel = 'menu' | 'search' | 'updates';

interface PanelProps {
  panel: Panel;
  onClose: () => void;
  onSwitch: (panel: Panel) => void;
  toggle3D: () => void;
  showWorld: boolean;
}

export function FamilySidebar({ panel, onClose, onSwitch, toggle3D, showWorld }: PanelProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const expanded = useAppPreferences(s => s.sidebarExpanded);
  const setExpanded = useAppPreferences(s => s.setSidebarExpanded);
  const reduced = useWorldStore(s => s.reducedMotion);
  const setReduced = useWorldStore(s => s.setReducedMotion);
  const [query, setQuery] = useState('');
  const { data: memories = [] } = useQuery({
    queryKey: ['memories'], queryFn: familyService.getMemories, enabled: panel === 'search',
  });
  const { data: conversations = [] } = useQuery({
    queryKey: ['conversations'], queryFn: familyService.getConversations, enabled: panel === 'updates',
  });
  useLayoutEffect(() => {
    const el = dialog.current!;
    if (!el.open) el.showModal();
    return () => { if (el.open) el.close(); };
  }, []);
  useLayoutEffect(() => {
    if (panel === 'search') dialog.current?.querySelector('input')?.focus();
    else dialog.current?.querySelector('button')?.focus();
  }, [panel]);

  const term = useDebouncedValue(query, 200).trim().toLowerCase();
  const results = [
    ...FAMILY_ROOMS, ...extras,
    ...memories.map(m => ({ to: '/memories?memory=' + encodeURIComponent(m.id), label: m.title })),
  ].filter(item => item.label.toLowerCase().includes(term));

  return (
    <dialog className="family-menu" ref={dialog} aria-label="Family navigation"
      onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="menu-surface">
        <header className="menu-head">
          <button className="micro" onClick={() => onSwitch('menu')}>Menu</button>
          <div>
            <button onClick={() => onSwitch('search')} aria-label="Search family rooms"><Search size={19} /></button>
            <button onClick={() => onSwitch('updates')} aria-label="Family updates"><Bell size={19} /></button>
            <button aria-label="Close menu" onClick={onClose}><X size={23} /></button>
          </div>
        </header>
        {panel === 'menu' ? (
          <>
            <nav aria-label="Family rooms" className={expanded ? 'menu-rooms is-orbit' : 'menu-rooms'}>
              <button className="menu-leaf" aria-label={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
                title={expanded ? 'Collapse sidebar' : 'Expand sidebar'} aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}><Sprout /></button>
              {expanded && <svg className="menu-arc" viewBox="0 0 210 400" aria-hidden="true">
                <path d="M32 30 a170 170 0 0 1 0 340" />
                <circle cx="32" cy="200" r="64"/><circle cx="32" cy="200" r="112"/>
              </svg>}
              {FAMILY_ROOMS.map(({ to, label, icon: Icon }, index) => {
                const a = Math.PI * index / (FAMILY_ROOMS.length - 1);
                return <NavLink key={to} to={to} onClick={onClose} aria-label={label}
                  style={{ left: 32 + Math.sin(a) * 170, top: 200 - Math.cos(a) * 170 }}>
                  <span className="micro">0{index + 1}</span>
                  <i><Icon size={19} /></i>{label}<ArrowUpRight size={17} />
                </NavLink>;
              })}
            </nav>
            <div className="menu-settings">
              <button onClick={() => { toggle3D(); onClose(); }}><Box size={17} />{showWorld ? 'Return to 2D' : '3D courtyard'}</button>
              <ThemeSwitch label />
              <button onClick={() => setReduced(!reduced)}>{reduced ? <Play size={16}/> : <Pause size={16}/>}{reduced ? 'Enable motion' : 'Reduce motion'}</button>
              {extras.map(({ to, label, icon: Icon }) => (
                <NavLink key={to} to={to} onClick={onClose}><Icon size={17} />{label}</NavLink>
              ))}
              <SignOutButton />
              <SyncStatusPill />
            </div>
          </>
        ) : (
          <div className="menu-results">
            {panel === 'search' ? <>
              <input type="search" aria-label="Search rooms and memories" placeholder="Search rooms and memories"
                value={query} onChange={e => setQuery(e.target.value)} />
              {results.map(r => <NavLink key={r.to} to={r.to} onClick={onClose}>{r.label}<ArrowUpRight /></NavLink>)}
              {!results.length && (
                <EmptyState
                  icon={<Search size={20} />}
                  title="No rooms or memories found"
                  description="Try a different word or clear your search."
                />
              )}
            </> : <>
              <h2>Family updates</h2>
              {conversations.map(c => <NavLink key={c.id} to={'/conversations?thread=' + c.id} onClick={onClose}>
                <span>{c.title}<small>{c.lastMessagePreview}</small></span><ArrowUpRight />
              </NavLink>)}
            </>}
          </div>
        )}
      </div>
    </dialog>
  );
}
