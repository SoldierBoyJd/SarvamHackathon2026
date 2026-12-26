import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Box, CornerDownRight, Menu, Search, Sprout } from 'lucide-react';
import { FamilySidebar, FAMILY_ROOMS, ThemeSwitch, type Panel } from '@/components/navigation/FamilySidebar';
import { ParticleScene } from '@/components/scene/ParticleScene';
import { CallOverlay } from '@/features/calls/CallOverlay';
import { ToastContainer, useToastStore } from '@/components/feedback/Toast';
import { BRAND } from '@/config/brand';
import { useCallStore } from '@/features/calls/callStore';
import { DESTINATIONS, routeToDestination } from '@/world/sceneConfig';
import { useWorldStore } from '@/world/worldStore';
import type { DestinationId } from '@/world/types';

const WorldCanvas = lazy(() => import('@/world/WorldCanvas').then(m => ({ default: m.WorldCanvas })));
const shortcuts = FAMILY_ROOMS.filter(r => ['/conversations', '/memories', '/together'].includes(r.to));

function Wordmark() {
  return (
    <NavLink to="/" className="wordmark" aria-label={BRAND.name + ' home'}>
      Family<em>Space</em>
    </NavLink>
  );
}

export function AppShell({ nextPath, leaving }: { nextPath: string; leaving: boolean }) {
  const { pathname, key: locationKey } = useLocation();
  const navigate = useNavigate();
  const { pushToast } = useToastStore();
  const session = useCallStore(s => s.session);
  const showWorld = useWorldStore(s => s.exploreWorldMode && s.webglSupported && !s.prefer2DFallback && s.deviceTier !== 'fallback');
  const setExploreWorldMode = useWorldStore(s => s.setExploreWorldMode);
  const setActiveDestination = useWorldStore(s => s.setActiveDestination);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const home = pathname === '/';
  const destination = routeToDestination(nextPath);

  useLayoutEffect(() => {
    setPanel(null);
    setExploreWorldMode(false);
    if (!leaving) window.scrollTo(0, 0);
  }, [locationKey, leaving, setExploreWorldMode]);

  useLayoutEffect(() => {
    if (!session) setActiveDestination(routeToDestination(pathname));
  }, [pathname, session, setActiveDestination]);

  useEffect(() => {
    const scroll = () => setScrolled(window.scrollY > 40);
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !panel && showWorld) setExploreWorldMode(false);
    };
    scroll();
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('keydown', escape);
    };
  }, [panel, showWorld, setExploreWorldMode]);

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
    <div className={`app-shell ${showWorld ? 'world-shell' : home ? 'home-shell' : 'room-shell'}`}>
      {showWorld && <Suspense fallback={<p className="world-loading micro">Opening the courtyard…</p>}>
        <WorldCanvas onSelectDestination={selectDestination} />
      </Suspense>}
      <header className={`site-header ${scrolled && !showWorld ? 'is-scrolled' : ''}`}>
        <Wordmark />
        <nav className="room-shortcuts micro" aria-label="Quick navigation">
          {shortcuts.map(({ to, label }) => <NavLink key={to} to={to}>{label}</NavLink>)}
          <button className="menu-trigger" aria-haspopup="dialog" onClick={() => setPanel('menu')}>
            <Sprout size={16} />Menu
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
      <ParticleScene destination={destination} paused={showWorld}>
        <main className="shell-main" inert={showWorld || leaving} aria-hidden={showWorld}
          data-transition={leaving ? 'leaving' : 'entering'}>
          <div className={home ? 'home-content' : 'room-transition'} key={pathname}><Outlet /></div>
        </main>
      </ParticleScene>
      <div className="floating-nav">
        <button aria-label="Open menu" aria-haspopup="dialog" onClick={() => setPanel('menu')}><Menu /></button>
        <Wordmark />
        <NavLink className="helper-orb" to="/ai-companion" title="AI helper" aria-label="AI helper" />
      </div>
      {showWorld && <button className="return-button glass-link" onClick={toggle3D}>Return to 2D</button>}
      {panel && <FamilySidebar panel={panel} onClose={() => setPanel(null)} onSwitch={setPanel} toggle3D={toggle3D} showWorld={showWorld} />}
      <CallOverlay />
      <ToastContainer />
    </div>
  );
}
