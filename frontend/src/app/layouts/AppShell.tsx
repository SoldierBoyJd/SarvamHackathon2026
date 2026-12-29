import { useCompactChat } from '@/features/conversations/useCompactChat';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Box, CornerDownRight, Menu, Search, TreeDeciduous } from 'lucide-react';
import { FamilySidebar, FAMILY_ROOMS, ThemeSwitch, type Panel } from '@/components/navigation/FamilySidebar';
import { RoomInteractions } from '@/components/scene/RoomInteractions';
import { ParticleScene } from '@/components/scene/ParticleScene';
import { CallOverlay } from '@/features/calls/CallOverlay';
import { ToastContainer, useToastStore } from '@/components/feedback/Toast';
import { BRAND } from '@/config/brand';
import { useCallStore } from '@/features/calls/callStore';
import { DESTINATIONS, routeToDestination } from '@/world/sceneConfig';
import { useWorldStore } from '@/world/worldStore';
import type { DestinationId } from '@/world/types';

const WorldCanvas = lazy(() => import('@/world/WorldCanvas').then(m => ({ default: m.WorldCanvas })));
const shortcuts = FAMILY_ROOMS.filter(r => ['/conversations', '/memories', '/together', '/roots'].includes(r.to));

function Wordmark() {
  return (
    <NavLink to="/" className="wordmark" aria-label={BRAND.name + ' home'}>
      <img src="/apnaa-192.png" width="44" height="44" alt="" />{BRAND.name}
    </NavLink>
  );
}

export function AppShell({ nextKey, nextPath, leaving }: { nextKey: string; nextPath: string; leaving: boolean }) {
  const { pathname, search, key: locationKey } = useLocation();
  const navigate = useNavigate();
  const { pushToast } = useToastStore();
  const session = useCallStore(s => s.session);
  const showWorld = useWorldStore(s => s.exploreWorldMode && s.webglSupported && !s.prefer2DFallback && s.deviceTier !== 'fallback');
  const setExploreWorldMode = useWorldStore(s => s.setExploreWorldMode);
  const setActiveDestination = useWorldStore(s => s.setActiveDestination);
  const [panel, setPanel] = useState<Panel | null>(null);
  const dock = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const home = pathname === '/';
  const compactChat = useCompactChat();
  const thread = pathname.replace(/\/+$/, '') === '/conversations' && Boolean(new URLSearchParams(search).get('thread'));
  const destination = routeToDestination(nextPath);

  useLayoutEffect(() => {
    setPanel(null);
    setExploreWorldMode(false);
  }, [nextKey, setExploreWorldMode]);

  useLayoutEffect(() => {
    const params = new URLSearchParams(search);
    const detail = params.has('thread') || params.has('memory') || params.has('album');
    const main = document.querySelector('.shell-main');
    const bar = document.querySelector('.site-header');
    // Detail links should land on the open book or conversation. The room
    // stays above the content and is available by scrolling back up.
    const top = detail && main ? parseFloat(getComputedStyle(main).paddingTop) - (bar?.clientHeight ?? 0) - 12 : 0;
    window.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
  }, [locationKey, search]);

  useLayoutEffect(() => {
    if (!showWorld && !session) setActiveDestination(routeToDestination(pathname));
  }, [pathname, session, showWorld, setActiveDestination]);

  useEffect(() => {
    let lastY = window.scrollY;
    let pastHeader = lastY > 40;
    setScrolled(pastHeader);
    let bottom = 0;
    const bounds = new ResizeObserver(() => {
      bottom = document.documentElement.scrollHeight - 16;
    });
    bounds.observe(document.body);
    const scroll = () => {
      const y = Math.max(0, window.scrollY);
      if (pastHeader !== (y > 40)) {
        pastHeader = y > 40;
        setScrolled(pastHeader);
      }
      // Make space while reading. A short upward swipe brings navigation back.
      if (!dock.current || innerWidth > 760) return;
      const atEnd = y + innerHeight >= bottom;
      if (!atEnd && y > 40 && Math.abs(y - lastY) < 8) return;
      const hide = !atEnd && y > lastY && y > 80;
      if (dock.current.hasAttribute('data-away') !== hide) dock.current.toggleAttribute('data-away', hide);
      lastY = y;
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !panel && showWorld) setExploreWorldMode(false);
    };
    dock.current?.removeAttribute('data-away');
    scroll();
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('keydown', escape);
    return () => {
      bounds.disconnect();
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('keydown', escape);
    };
  }, [panel, showWorld, setExploreWorldMode, locationKey]);

  const selectDestination = useCallback((id: DestinationId) => {
    setActiveDestination(id);
    setExploreWorldMode(false);
    navigate(DESTINATIONS[id].route);
  }, [navigate, setActiveDestination, setExploreWorldMode]);

  const toggle3D = () => {
    const world = useWorldStore.getState();
    if (showWorld) {
      world.setExploreWorldMode(false);
      world.setPrefer2DFallback(true);
    } else if (world.enable3D()) {
      world.setExploreWorldMode(true);
    } else {
      pushToast('3D needs WebGL 2. Check your browser’s hardware acceleration.', 'info');
    }
  };

  return (
    <div data-thread={thread || undefined} className={`app-shell ${showWorld ? 'world-shell' : home ? 'home-shell' : 'room-shell'}`}>
      {showWorld && <Suspense fallback={<p className="world-loading micro">Opening the courtyard…</p>}>
        <WorldCanvas onSelectDestination={selectDestination} />
      </Suspense>}
      <header className={`site-header ${scrolled && !showWorld ? 'is-scrolled' : ''}`}>
        <Wordmark />
        <nav className="room-shortcuts micro" aria-label="Quick navigation">
          {shortcuts.map(({ to, label }) => <NavLink key={to} to={to}>
            {to === '/roots' && <TreeDeciduous size={16} aria-hidden="true" />}{label}
          </NavLink>)}
          <button className="menu-trigger" aria-haspopup="dialog" onClick={() => setPanel('menu')}>
            <Menu size={16} />Menu
          </button>
        </nav>
        <div className="header-tools">
          <ThemeSwitch />
          <button aria-label="Search rooms and memories" onClick={() => setPanel('search')}><Search size={18} /></button>
          <button className="micro world-switch" onClick={toggle3D}
            aria-label={showWorld ? 'Switch to 2D' : 'Switch to 3D'}><Box size={16} />{showWorld ? '2D' : '3D'}</button>
        </div>
        <NavLink className="glass-link" to="/family">Our family <CornerDownRight size={17} /></NavLink>
      </header>
      {pathname.replace(/\/+$/, '') === '/roots' ? <main className="roots-main" inert={showWorld || leaving}
        hidden={showWorld} data-transition={leaving ? 'leaving' : 'entering'}><Outlet /></main> : <RoomInteractions room={destination}>
      <ParticleScene destination={destination} paused={showWorld || !!session} covered={thread && compactChat}>
        <main className="shell-main" inert={showWorld || leaving} aria-hidden={showWorld}
          data-transition={leaving ? 'leaving' : 'entering'}>
          <div className={home ? 'home-content' : 'room-transition'} key={pathname}><Outlet /></div>
        </main>
      </ParticleScene>
      </RoomInteractions>}
      {(!thread || !compactChat || showWorld) && <div className="floating-nav" ref={dock}>
        <button aria-label="Open menu" aria-haspopup="dialog" onClick={() => setPanel('menu')}><Menu /></button>
        <Wordmark />
        <NavLink className="roots-shortcut" to="/roots"><TreeDeciduous size={19} aria-hidden="true" />Our Roots</NavLink>
        <NavLink className="helper-orb" to="/ai-companion" title="AI helper" aria-label="AI helper" />
      </div>}
      {showWorld && <button className="return-button glass-link" onClick={toggle3D}>Return to 2D</button>}
      {panel && <FamilySidebar panel={panel} onClose={() => setPanel(null)} onSwitch={setPanel} toggle3D={toggle3D} showWorld={showWorld} />}
      <CallOverlay />
      <ToastContainer />
    </div>
  );
}
