import { useSyncExternalStore } from 'react';

const compact = window.matchMedia('(max-width: 767px), (max-width: 960px) and (max-height: 500px)');

function subscribe(onChange: () => void) {
  compact.addEventListener('change', onChange);
  return () => compact.removeEventListener('change', onChange);
}

export function useCompactChat() {
  return useSyncExternalStore(subscribe, () => compact.matches);
}
