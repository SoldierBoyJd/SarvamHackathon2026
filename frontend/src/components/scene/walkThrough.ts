import { routeToDestination } from '@/world/sceneConfig';
import type { DestinationId } from '@/world/types';

export const roomImage = (id: DestinationId) => id === 'home'
  ? '/images/apnaa-courtyard.webp' : '/images/apnaa-' + id + '.webp';

const smooth = (p: number) => {
  const x = Math.max(0, Math.min(1, p));
  return x*x*(3-2*x);
};

// Keep the door fixed to the exact painted location, including pointer drift
// and responsive cropping. The next room is visible through the opening before
// the camera crosses the threshold and React replaces the current page.
export function walkThrough(button: HTMLButtonElement, path: string, opening: boolean, enter: () => void, signal: AbortSignal) {
  const art = button.closest('.room-art');
  const source = art?.querySelector('img');
  if (!art || !source || !button.isConnected) return enter();
  const rect = art.getBoundingClientRect();
  const door = button.getBoundingClientRect();
  const width = document.documentElement.clientWidth, height = innerHeight;
  const x = door.left + door.width/2, y = door.top + door.height/2;
  const overlay = document.createElement('div');
  overlay.className = 'walk-through';
  overlay.setAttribute('aria-hidden','true');
  const layer = (name: string) => {
    const el = document.createElement('div');
    el.className = name;
    overlay.append(el);
    return el;
  };
  const haze = layer('room-haze');
  const old = layer('walk-origin');
  const beyond = layer('walk-destination');
  const panel = layer('walk-panel');
  const destination = new Image();
  destination.src = roomImage(routeToDestination(path));
  const background = 'url("' + source.currentSrc + '")';
  haze.style.backgroundImage = background;
  old.style.backgroundImage = background;
  old.style.maskImage = 'linear-gradient(black '+(rect.top+rect.height*.84)+'px, transparent '+rect.bottom+'px)';
  old.style.backgroundSize = rect.width + 'px ' + rect.height + 'px';
  old.style.backgroundPosition = rect.left + 'px ' + rect.top + 'px';
  old.style.transformOrigin = x + 'px ' + y + 'px';
  // Move the decoded image as a compositor layer inside the doorway.
  beyond.append(destination);
  const pan = (x/width-.5)*.18 * Math.max(0,height*16/9-width);
  if (opening) {
    Object.assign(panel.style, {
      left: door.left+'px', top: door.top+'px', width: door.width+'px', height: door.height+'px',
      backgroundImage: background, backgroundSize: old.style.backgroundSize,
      backgroundPosition: (rect.left-door.left)+'px '+(rect.top-door.top)+'px',
    });
  } else panel.hidden = true;
  overlay.addEventListener('wheel', event => event.preventDefault(), { passive: false });
  document.body.append(overlay);
  const started = performance.now();
  let frame = 0, crossed = false;
  function finish() {
    cancelAnimationFrame(frame);
    overlay.remove();
    window.removeEventListener('popstate', finish);
    window.removeEventListener('keydown', escape);
    signal.removeEventListener('abort', finish);
  }
  function escape(event: KeyboardEvent) {
    if (event.key === 'Escape') finish();
    else if (event.key === 'Tab' || event.key === 'Enter' || event.key === ' ') event.preventDefault();
  }
  window.addEventListener('popstate', finish);
  window.addEventListener('keydown', escape);
  signal.addEventListener('abort', finish);
  function step(now: number) {
    const ms = now-started;
    const advance = smooth((ms-135)/855);
    const openingAngle = smooth((ms-130)/510);
    const stride = Math.sin(advance*Math.PI*4) * Math.sin(advance*Math.PI);
    // A pinhole camera magnifies the nearby wall faster than the far room.
    // Limit the pan to the available painted edge until we pass through.
    const scale = 1 / (1 - .86*advance);
    const turn = smooth((ms-155)/690);
    const shift = (pivot: number, extent: number, start: number, end: number) => {
      const delta = (extent/2-pivot)*turn;
      const margin = delta > 0 ? pivot-start : end-pivot;
      return Math.sign(delta)*Math.min(Math.abs(delta),margin*(scale-1));
    };
    const cx = x + shift(x,width,rect.left,rect.right);
    const cy = y + shift(y,height,rect.top,rect.bottom) + stride*height*.008;
    old.style.transform = 'translate3d('+(cx-x)+'px,'+(cy-y)+'px,0) scale('+scale+')';
    if (opening) {
      panel.style.transform = 'translate3d('+(cx-x-door.width*(scale-1)/2)+'px,'+(cy-y)
        +'px,0) perspective(650px) scale('+scale+') rotateY('+(-92*openingAngle)+'deg)';
    }
    const through = smooth((ms-460)/565);
    const halfW = door.width*scale/2*(1-through)+width*.55*through;
    const halfH = door.height*scale/2*(1-through)+height*.55*through;
    beyond.style.clipPath = 'inset('+(cy-halfH)+'px '+(width-cx-halfW)+'px '+(height-cy-halfH)+'px '+(cx-halfW)+'px round '+(opening ? 1 : 12)*(1-through)+'%)';
    beyond.style.opacity = String(smooth((ms-90)/210));
    // Inside the threshold the far wall advances more slowly than the frame.
    destination.style.transform = 'translate3d('+(-pan*(1-through))+'px,0,0)';
    destination.style.opacity = String(.56+.44*through);
    overlay.style.opacity = String(smooth(ms/130)*(1-smooth((ms-1040)/450)));
    if (ms >= 755 && !crossed) { crossed = true; enter(); }
    if (ms < 1490) frame = requestAnimationFrame(step);
    else finish();
  }
  frame = requestAnimationFrame(step);
}
