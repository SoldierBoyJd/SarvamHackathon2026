import { useEffect, useRef, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { walkThrough } from './walkThrough';
import { useToastStore } from '@/components/feedback/Toast';
import { familyService } from '@/services/familyService';
import type { DestinationId } from '@/world/types';
import { useAppPreferences } from '@/offline/queue/syncStore';
import { useWorldStore } from '@/world/worldStore';
import { House, useHouse, type Item } from './houseContext';
import './house.css';

const rooms: Record<DestinationId, { name: string; items: Item[] }> = {
  home: { name: 'Evening courtyard', items: [
    ['Gate · Family garden', 115,143,51,44,'/family',undefined,'opening'],
    ['Lantern · Change lighting',204,106,18,29,'light'],
    ['Door · Tea veranda',326,123,25,62,'/conversations',undefined,'door'],
  ] },
  conversations: { name: 'Tea veranda', items: [
    ['Teapot',36,157,38,40,'chat0'],
    ['Bells',107,41,33,36,'chat1'],
    ['Flowers',303,149,30,36,'chat2'],
    ['Garden doorway · Celebration garden',232,106,66,110,'/together',undefined,'opening'],
  ] },
  calls: { name: 'Sunset rooftop', items: [
    ['Telephone · Choose someone',32,169,56,34,'direct'],
    ['Veranda · Family calls',351,113,42,48,'group'],
    ['Sunset · Evening courtyard',115,100,22,22,'/'],
  ] },
  memories: { name: 'Family museum', items: [
    ['Photo 1',91,64,28,42,'photo0'], ['Photo 2',116,74,15,32,'photo1'],
    ['Photo 3',341,88,30,38,'photo2'], ['Photo 4',169,89,18,16,'photo3'],
    ['Open album',83,155,85,31,'/memories?album=all'], ['Archway · Courtyard',231,93,34,70,'/',undefined,'opening'],
  ] },
  activities: { name: 'Games attic', items: [
    ['Carrom · Family trivia',200,158,113,41,'act-trivia'],
    ['Window · Photo challenge',180,91,64,40,'act-photo-quest'],
    ['Books · Ask Grandma',99,92,41,44,'ask-grandma'],
    ['Doorway · Writing study',346,94,28,62,'/settings',undefined,'opening'],
  ] },
  together: { name: 'Celebration garden', items: [
    ['Table · Plan a gathering',300,157,95,43,'plan'],
    ['Steps · Upcoming events',112,162,67,28,'events'],
    ['Door · Family museum',74,105,14,57,'/memories',undefined,'door'],
    ['Diyas · Change lighting',41,186,51,23,'light'],
  ] },
  family: { name: 'Banyan garden', items: [
    ['Push the swing',99,139,49,46,'swing'],
    ['Front door · Courtyard',335,132,24,38,'/',undefined,'door'],
    ['Veranda · Family gathering',279,143,44,27,'/together',undefined,'opening'],
  ] },
  'ai-companion': { name: 'Observatory', items: [
    ['Telescope · Shooting star',334,109,58,50,'meteor'],
    ['Notebook · Memory summary',193,164,48,21,'summarize'],
    ['Lantern · Change lighting',325,51,19,23,'light'],
    ['Door · Writing study',23,108,27,60,'/settings',undefined,'door'],
  ] },
  settings: { name: 'Writing study', items: [
    ['Clock · Motion settings',327,35,42,42,'motion'],
    ['Book · Reading comfort',202,144,53,18,'reading'],
    ['Archway · Courtyard',326,112,41,85,'/',undefined,'opening'],
    ['Window · Change lighting',55,89,57,78,'light'],
  ] },
};
export function RoomInteractions({room, children}: {room: DestinationId; children: ReactNode}) {
  const navigate = useNavigate();
  const reduced = useWorldStore(s => s.reducedMotion);
  const setTheme = useAppPreferences(s => s.setTheme);
  const {data: memories = []} = useQuery({
    queryKey: ['memories'], queryFn: familyService.getMemories, enabled: room === 'memories',
  });
  const photos = memories.filter(m => m.coverImageUrl);
  const {data: chats = []} = useQuery({
    queryKey: ['conversations'], queryFn: familyService.getConversations, enabled: room === 'conversations',
  });
  const items = rooms[room].items.flatMap<Item>(item => {
    if (item[5].startsWith('chat')) {
      const chat = chats[Number(item[5].slice(4))];
      return chat ? [[item[0] + ' · ' + chat.title, item[1], item[2], item[3], item[4],
        '/conversations?thread=' + encodeURIComponent(chat.id)]] : [];
    }
    if (!item[5].startsWith('photo')) return [item];
    const photo = photos[Number(item[5].slice(5))];
    return photo ? [[photo.title,item[1],item[2],item[3],item[4],'/memories?memory='+encodeURIComponent(photo.id),photo.coverImageUrl]] : [];
  });
  const impulse = useRef(-10000);
  const walk = useRef<AbortController | null>(null);
  const pushToast = useToastStore(s => s.pushToast);
  useEffect(() => { impulse.current = -10000; }, [room]);
  useEffect(() => () => walk.current?.abort(), []);

  function activate(item: Item, target: HTMLButtonElement) {
    const action = item[5];
    if (action === 'light') {
      setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
      return;
    }
    if (action === 'swing' || action === 'meteor') {
      if (reduced) pushToast('Animation paused by Reduce motion', 'info');
      impulse.current = performance.now();
      return;
    }
    if (action.startsWith('/')) {
      if (reduced || !item[7]) {
        navigate(action);
      } else {
        walk.current?.abort();
        walk.current = new AbortController();
        walkThrough(target, action, item[7] === 'door', () => navigate(action), walk.current.signal);
      }
      return;
    }
    // Reuse the room's own controls, preserving drafts and confirmations.
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>('[data-room-action="' + action + '"]');
      if (el?.matches('button')) el.click();
      if (action !== 'plan') {
        el?.focus({ preventScroll: true });
        el?.scrollIntoView({block:'center', behavior: reduced ? 'instant' : 'smooth'});
      }
    });
  }

  return <House.Provider value={{room, items, activate, impulse}}>{children}</House.Provider>;
}

export function RoomObjects({ room }: {room: DestinationId}) {
  const { items, activate, impulse, room: current } = useHouse();
  if (room !== current) return null;
  return <div className="room-objects" role="group" aria-label={rooms[room].name}>
    {items.map((item,i) => {
      const [label,x,y,w,h,action,cover] = item;
      return <button key={action} type="button" aria-label={label}
        data-object={action} data-side={x < 74 ? "left" : x > 298 ? "right" : "center"}
        style={{left:x/376*100+'%',top:y/212*100+'%',width:w/376*100+'%',height:h/212*100+'%'}}
        onFocus={e => {
          if (e.currentTarget.matches(':focus-visible') && window.scrollY > 0) window.scrollTo({top:0,behavior:'instant'});
        }}
        onMouseEnter={() => {
          if (action === 'swing') impulse.current = performance.now();
        }} onClick={event => activate(item,event.currentTarget)}>
        {cover && <img className="framed-memory" data-frame={i+1} src={cover} alt="" loading="lazy" decoding="async" draggable={false}
          onError={e => { e.currentTarget.hidden = true; }} />}
        <i /><span>{label}</span>
      </button>;
    })}
  </div>;
}
