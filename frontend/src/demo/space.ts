import Dexie, { type Table } from 'dexie';
import type { QueryClient } from '@tanstack/react-query';
import type { ChatMessage, FamilyActivity, MemoryItem, TogetherEvent } from '@/types/domain';
import type { Leaf, Kind, Fields } from '@/features/roots/archive';
import { demoSelf } from './accounts';

const db = new Dexie('apnaa-judge-home');
db.version(1).stores({chat:'id,conversationId', album:'id', roots:'id', saved:''});
export const chat:Table<ChatMessage,string> = db.table('chat');
export const album:Table<MemoryItem,string> = db.table('album');
export const roots:Table<Leaf,string> = db.table('roots');
const saved = db.table('saved');

function dateAhead(days:number) {
  const d = new Date();
  d.setDate(d.getDate()+days);
  d.setMinutes(d.getMinutes()-d.getTimezoneOffset());
  return d.toISOString().slice(0,10);
}

function tree() {
  const samples:Leaf[] = [];
  function add(id:string,kind:Kind,data:Fields,author='member-aaji') {
    samples.push({id,kind,data,author,version:1,files:[]});
  }
  for (const [from,to,relation] of [
    ['aaji','baba','parent'],['baba','aai','partner'],['baba','aarav','parent'],
    ['aai','aarav','parent'],['baba','diya','parent'],['aai','diya','parent'],
    ['diya','rohan','partner'],
  ] as const) add(from+'-'+to,'connection',{from:'member-'+from,to:'member-'+to,relation});
  add('poha','tradition',{title:'Sunday poha together',category:'Sunday mornings',place:'Pune and London',
    object:'Lamp',since:'1988',repeat:'WEEKLY',date:dateAhead((7-new Date().getDay())%7),
    story:'Whoever wakes up first calls the others. We squeeze the lime at the same time, even across time zones.'});
  add('diwali','tradition',{title:'The first Diwali lantern',object:'Lamp',category:'Diwali',
    story:'Each year the youngest person picks two colours and Baba folds the paper.'},'member-diya');
  add('recipe','recipe',{title:'Aaji’s kanda poha',tradition:'poha',ingredients:'Poha, onion, peanuts, curry leaves, turmeric, lime',
    steps:'Rinse the poha. Toast the peanuts, soften the onion with curry leaves, then fold everything together.',
    story:'Aaji always keeps a handful of roasted peanuts aside for the very end.'});
  add('origin','origin',{title:'Our house beside the Krishna',place:'Wai, Maharashtra',language:'Marathi',
    year:'1957',journey:'From Wai to Pune, Bengaluru and London. The brass bell travelled with us.'});
  add('elder','question',{title:'What did the first monsoon smell like in Wai?'},'member-aarav');
  add('rain','story',{title:'The first rain',who:'member-aaji',question:'elder',
    story:'Wet stone and hot tea. Your great-grandfather would set out six little paper boats before anyone had their breakfast.'});
  add('move','milestone',{title:'Diya moved to London',date:'2019-08-10',who:'member-diya',story:'The first Sunday video breakfast began that week.'},'member-diya');
  return samples;
}

export async function demoRoots() {
  return db.transaction('rw',roots,saved,async () => {
    if (!await saved.get('seeded')) {
      await roots.bulkPut(tree());
      await saved.put(true,'seeded');
    }
    return roots.toArray();
  });
}

export async function demoActivities(seed:FamilyActivity[]) {
  const rows:FamilyActivity[] = await saved.get('activities') ?? seed;
  return rows.map(q => ({...q, authorId:q.authorId ?? 'member-aarav',
    userParticipated:q.responses.some(r=>r.memberId===demoSelf.id),
    responses:q.responses.map(r=>({...r,relationshipLabel:r.memberId===demoSelf.id?'You':'Family'}))}));
}

export async function demoEvents(seed:TogetherEvent[]) {
  const rows:TogetherEvent[] = await saved.get('together-events') ?? seed.map((e,i) => ({
    ...e,dateIso:dateAhead([8, (7-new Date().getDay())%7 || 7, 16][i] ?? 25),
  }));
  return rows.map(e => ({
    ...e,userRsvped:e.rsvpMemberIds.includes(demoSelf.id),
    daysAway:Math.round((Date.parse(e.dateIso)-Date.parse(dateAhead(0)))/86400000),
    dateLabel:e.startsAt ? new Date(e.startsAt).toLocaleString() :
      new Date(e.dateIso+'T12:00').toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'}),
  })).sort((a,b)=>a.daysAway-b.daysAway);
}

// Persist only explicit edits in the demo query client. No live family data
// or login credentials are copied to this database.
export function followDemo(queries:QueryClient, onError:()=>void) {
  return queries.getQueryCache().subscribe(event=>{
    if (event.type !== 'updated' || event.action.type !== 'success' || !event.action.manual) return;
    const [room,scope] = event.query.queryKey;
    const data = event.query.state.data;
    if (!Array.isArray(data)) return;
    if ((room === 'activities' && scope === 'demo') || room === 'together-events')
      void saved.put(data,room).catch(onError);
    if (room === 'memories') void album.bulkPut(data).catch(onError);
  });
}

export async function resetDemo() {
  await db.transaction('rw',db.tables,async () => {
    for (const table of db.tables) await table.clear();
  });
  for (let i=localStorage.length-1;i>=0;i--) {
    const key = localStorage.key(i);
    if (key?.startsWith('apnaa:roots-display:judge-demo:')) localStorage.removeItem(key);
  }
}
