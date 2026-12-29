import { demoSelf } from '@/demo/accounts';
import { CalendarActions } from '@/components/CalendarActions';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  TreeDeciduous, CookingPot, MapPin, History, Lamp, MessagesSquare, Plus, SlidersHorizontal,
  ChevronRight, SunMoon, UserPlus, Link2, ScrollText, Trash2, Pencil, RefreshCw,
} from 'lucide-react';
import { familyService } from '@/services/familyService';
import { e2eeAdapter } from '@/crypto/e2eeAdapter';
import { useFamilyHome } from '@/features/families/FamilyGate';
import { InvitationModal, InviteSomeone } from '@/features/families/Invitations';
import { useToastStore } from '@/components/feedback/Toast';
import { MemoryMedia } from '@/features/memories/MemoryMedia';
import { type Kind, type Leaf, blank, loadRoots, deleteRoot, types, canChange } from './archive';
import { buildTree, languages, type Person } from './kin';
import { FamilyTree } from './FamilyTree';
import { themes, Garland, objects, decorations, due } from './Courtyard';
import { Editor, Sheet, fields } from './Editor';
import './roots.css';

const pages = [
  ['tree','Family tree',TreeDeciduous],['tradition','Traditions',Lamp],['origin','Origins',MapPin],
  ['recipe','Recipes',CookingPot],['question','Ask your elders',MessagesSquare],['milestone','Timeline',History],
] as const;
const hints = {
  tradition:'Keep the little rituals, celebrations and everyday habits your family shares.',
  origin:'Record the places you came from, family sayings and the journeys between homes.',
  recipe:'Pass on the ingredients, instructions and little tricks that make a dish yours.',
  question:'Leave a question for a relative. Anyone in your family can add a written or recorded answer.',
  milestone:'See birthdays, remembrance dates, celebrations and your family album together.',
};
type Page = typeof pages[number][0];
type Pref = {language:number; lighting:string; detailed:boolean; motion:boolean; names:Record<string,string>};
function preferences(key:string):Pref {
  const fallback = {language:0,lighting:'auto',detailed:false,motion:true,names:{}};
  try {return {...fallback,...JSON.parse(localStorage.getItem(key)||'{}')};}catch{return fallback;}
}
function Tile({item,open,subtitle}:{item:Leaf;open:()=>void;subtitle:string}){
  const Icon = Object.hasOwn(objects,item.data.object) ? objects[item.data.object as keyof typeof objects] :
    pages.find(([key])=>key===item.kind)?.[2] ?? ScrollText;
  return <button className="root-tile" onClick={open}>
    {item.files[0]?.thumbnail?<img src={item.files[0].thumbnail} alt=""/>:<span><Icon/></span>}
    <div><small>{subtitle || types[item.kind]}</small><h3>{item.data.title}</h3>
      <p>{item.data.story || item.data.custom || item.data.ingredients || item.data.place}</p></div>
    <ChevronRight/>
  </button>;
}

export default function RootsPage(){
  const home=useFamilyHome();
  const family=home?.active.id??'judge-demo', self=home?.user.id ?? demoSelf.id;
  const scope={family,self,live:!!home};
  const queryKey=['roots',family,self];
  const queries=useQueryClient();
  const navigate=useNavigate();
  const toast=useToastStore(s=>s.pushToast);
  const roots=useQuery({queryKey,queryFn:()=>loadRoots(scope)});
  const members=useQuery({queryKey:['members'],queryFn:familyService.getMembers});
  const items=useMemo(()=>roots.data?.filter(l=>!l.locked)??[],[roots.data]);
  const role=members.data?.find(m=>m.id===self)?.familyRole;
  const admin=!home || role==='owner' || role==='administrator';
  const {people,edges,resolve}=useMemo(()=>buildTree(items,members.data??[]),[items,members.data]);
  const [page,go]=useState<Page>('tree');
  const memories=useQuery({queryKey:['memories'],queryFn:familyService.getMemories,enabled:page==='milestone'});
  const events=useQuery({queryKey:['together-events'],queryFn:familyService.getTogetherEvents,enabled:page==='milestone'});
  const [editing,edit]=useState<Leaf>();
  const [view,show]=useState<string>();
  const [focus,person]=useState<string>();
  const [settings,customise]=useState(false);
  const [inviting,invite]=useState(false);
  const [deleting,confirm]=useState<Leaf>();
  const [busy,wait]=useState(false);
  const [search,find]=useState('');
  const key=['apnaa','roots-display',family,self].join(':');
  const [pref,setPref]=useState(()=>preferences(key));
  const [namesReady,ready]=useState(false);
  useEffect(()=>{
    let cancelled=false;
    async function load(){
      try {
        if (!home) {
          const names = JSON.parse(localStorage.getItem(key+':names') ?? '{}');
          if (!cancelled) { setPref(p=>({...p,names})); ready(true); }
          return;
        }
        const cipher=localStorage.getItem(key+':names');
        if (cipher) {
          const names=JSON.parse(await e2eeAdapter.decryptPayloadFromStorage(cipher));
          if (!cancelled && names && Object.values(names).every(n=>typeof n==='string'))
            setPref(p=>({...p,names}));
        }
      } catch { /* A device without this key still has automatic labels. */ }
      if (!cancelled) ready(true);
    }
    void load();
    return ()=>{cancelled=true;};
  },[key]);
  useEffect(()=>{
    if(!namesReady||!Object.keys(pref.names).length)return;
    let cancelled=false;
    const timer=setTimeout(()=>{
      if (!home) {
        try { localStorage.setItem(key+':names',JSON.stringify(pref.names)); } catch { /* session only */ }
        return;
      }
      void e2eeAdapter.encryptPayloadForStorage(JSON.stringify(pref.names)).then(cipher=>{
        if(!cancelled)localStorage.setItem(key+':names',cipher);
      }).catch(()=>{ /* Retain the name in this session. */ });
    },300);
    return ()=>{cancelled=true;clearTimeout(timer);};
  },[key,namesReady,pref.names]);
  function update(patch:Partial<Pref>){
    const next={...pref,...patch};
    setPref(next);
    try {localStorage.setItem(key,JSON.stringify({...next,names:undefined}));}catch{/* in-memory preferences */}
  }
  const [clock,tick]=useState(()=>new Date());
  useEffect(()=>{
    const refresh=()=>tick(new Date());
    const timer=window.setInterval(refresh,60000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
  },[]);
  const dark=pref.lighting==='night'||(pref.lighting==='auto'&&(clock.getHours()>=19||clock.getHours()<6));
  const theme=items.find(l=>l.kind==='theme');
  const [style,image,accent,gold,pattern]=themes[Number(theme?.data.theme)]??themes[0];
  const occasions=items.filter(l=>l.kind==='tradition' && theme?.data.seasonal?.split(',').includes(l.id) && due(l));
  const ornaments=[...new Set([...(theme?.data.decor??'Marigolds,Leaf toran').split(','),
    ...occasions.flatMap(l=>[decorations.includes(l.data.object)?l.data.object:l.data.object==='Kite'?'Kites':'Lights','Flowers'])])];
  const selected=people.get(focus??'');
  const current=items.find(l=>l.id===view)??selected?.leaf;
  const traditions=items.filter(l=>l.kind==='tradition');
  const title=(id:string)=>people.get(resolve(id))?.name??'Relative';
  function clear(){show(undefined);person(undefined);confirm(undefined);edit(undefined);customise(false);invite(false);}
  function open(p:Person){clear();person(p.id);}
  function read(item:Leaf){clear();show(item.id);}
  function change(item:Leaf){clear();edit(item);}
  function saved(item:Leaf){
    queries.setQueryData<Leaf[]>(queryKey,prev=>[item,...(prev??[]).filter(l=>l.id!==item.id)]);
    clear();
    if(item.kind==='person' && !editing?.version) {
      go('tree');person(item.id);
    } else if (['story','question','recipe','tradition','origin','milestone'].includes(item.kind))show(item.id);
    toast('Saved to Our Roots.','success');
  }
  async function remove(){
    if(!deleting)return;
    wait(true);
    try{
      await deleteRoot(scope,deleting.id);
      queries.setQueryData<Leaf[]>(queryKey,prev=>prev?.filter(l=>l.id!==deleting.id));
      clear();
      toast('Removed from Our Roots.','success');
    }catch{toast('Couldn’t remove this entry. Refresh and check your access.','warning');}
    finally{wait(false);}
  }
  const linked=items.filter(l=>l.kind==='binding' && l.data.to===focus);
  const name=current?.data.title || selected?.name || 'Our Roots';
  const prompt=items.find(l=>l.id===current?.data.question);
  const detail=current?.data;
  const replies=items.filter(l=>l.kind==='story' && l.data.question===current?.id && current);
  const matches=(item:Leaf)=>Object.values(item.data).join(' ').toLowerCase().includes(search.toLowerCase().trim());
  const entries=items.filter(l=>(l.kind===page || (page==='question' && l.kind==='story'))&&matches(l));
  const moments:Array<{date:string;label:string;action:()=>void}>=[];
  if(page==='milestone'){
    for(const l of items){
      const {date,year,since,passed,title:name}=l.data;
      const day=date||year||since;
      if(day&&name)moments.push({date:day,label:(['person','profile'].includes(l.kind)?'Birth of ':'')+name,action:()=>read(l)});
      if(passed)moments.push({date:passed,label:'Remembering '+name,action:()=>read(l)});
    }
    for(const m of memories.data??[])moments.push({date:m.dateLabel,label:m.title,action:()=>navigate('/memories?memory='+m.id)});
    for(const e of events.data??[])moments.push({date:e.dateIso,label:e.title,action:()=>navigate('/together')});
    moments.sort((a,b)=>a.date.localeCompare(b.date));
  }
  const loading=roots.isLoading||members.isLoading, error=roots.isError||members.isError;
  const canEdit=current&&canChange(current,self,admin);
  const canRemove=canEdit && (current.kind!=='person'||admin);
  const addButton=(kind:Kind)=><button className="root-primary" onClick={()=>change(blank(kind))}><Plus/>Add {types[kind].toLowerCase()}</button>;
  const relationshipLinks=selected?edges.filter(e=>[e.from,e.to].includes(selected.id)):[];
  return <div className="roots" data-night={dark} data-motion={pref.motion}
    style={{'--root-art':'url(/images/apnaa-'+image+'.webp)','--root-accent':accent,'--root-gold':gold} as CSSProperties}>
    <header className="root-court">
      <Garland style={pattern} ornaments={ornaments}/>
      <div className="root-welcome">
        <div><p className="root-kicker">{home?.active.name??'Kulkarni demo'} · {style}</p>
          <h1>Our <em>Roots</em></h1>
          <p>{people.size} {people.size===1?'person':'people'} · {traditions.length} {traditions.length===1?'tradition':'traditions'}
            {theme?.data.culture?' · '+theme.data.culture:''}</p></div>
        <div className="root-row">
          {theme?.files[0]?.thumbnail && <button className="root-heirloom" onClick={()=>read(theme)}><img src={theme.files[0].thumbnail} alt="Family heirloom"/></button>}
          <button onClick={()=>customise(true)}><SlidersHorizontal/>Personalise</button>
        </div>
      </div>
      {(occasions.length>0 || items.some(l=>l.kind==='tradition'&&l.data.object)) &&
        <div className="root-keepsakes">{items.filter(l=>l.kind==='tradition'&&(l.data.object||occasions.includes(l))).slice(0,7).map(l=>{
          const Icon=Object.hasOwn(objects,l.data.object)?objects[l.data.object as keyof typeof objects]:Lamp;
          return <button key={l.id} onClick={()=>read(l)}><Icon/>{occasions.includes(l)?'Today · ':''}{l.data.title}</button>;
        })}</div>}
    </header>
    <div className="root-book">
      <nav aria-label="Explore Our Roots">{pages.map(([id,label,Icon])=>
        <button key={id} aria-pressed={page===id} onClick={()=>{go(id);find('');}}><Icon/>{label}</button>)}</nav>
      {error?<div className="root-message"><p>Couldn’t open your family archive.</p>
        <button onClick={()=>{void roots.refetch();void members.refetch();}}><RefreshCw/>Try again</button></div>:
      loading?<p role="status" className="root-message">Opening your family archive…</p>:<>
        {roots.data?.some(l=>l.locked) && <p className="root-hint">Some entries are waiting for a family key on this device.</p>}
        {items.some(l=>l.mediaLocked) && <p className="root-hint">Some attachments need a family key. You can still read the text.</p>}
        {page==='tree'?<FamilyTree people={people} edges={edges} self={self} language={pref.language} customNames={pref.names}
          open={open} edit={change} detailed={pref.detailed} setDetailed={detailed=>update({detailed})}/>:
          <section className="root-section">
            <div className="root-tools"><h2>{pages.find(p=>p[0]===page)?.[1]}</h2>
              <input aria-label="Search archive" placeholder="Search this section" type="search" value={search} onChange={e=>find(e.target.value)}/>
              {page==='question' && <button onClick={()=>change(blank('story'))}><Plus/>Add story</button>}
              {addButton(page)}
            </div>
            <p>{hints[page]}</p>
            {page==='milestone'?<div className="root-time">
              {moments.filter(m=>(m.date+' '+m.label).toLowerCase().includes(search.toLowerCase())).map((m,i)=>
                <button key={i} onClick={m.action}><time>{m.date}</time><strong>{m.label}</strong><ChevronRight/></button>)}
              {!moments.length && <p>Add a milestone or a dated memory to begin.</p>}
            </div>:<div className="root-cards">
              {entries.map(l=><Tile key={l.id} item={l} open={()=>read(l)} subtitle={l.data.who?title(l.data.who):l.data.category||l.data.date||l.data.year}/>)}
              {!entries.length && <button className="root-empty" onClick={()=>change(blank(page))}>
                <Plus/>{search?'No matches. Add a new entry':'Add your first '+types[page].toLowerCase()}</button>}
            </div>}
          </section>}
      </>}
    </div>
    {settings && <Sheet title="Personalise Our Roots" close={clear}>
      <div className="root-form">
        <h3>{style}</h3>
        <p>{theme?.data.culture || 'Your family shares this courtyard.'}</p>
        {admin && <button className="root-primary" disabled={loading||error} onClick={()=>change(theme??blank('theme',{theme:'0',decor:'Marigolds,Leaf toran'}))}>Customise family courtyard</button>}
        <h3>On this device</h3>
        <label>Relationship names<select value={pref.language} onChange={e=>update({language:Number(e.target.value)})}>
          {languages.map((name,i)=><option key={i} value={i}>{name}</option>)}</select></label>
        <label>Lighting<select value={pref.lighting} onChange={e=>update({lighting:e.target.value})}>
          <option value="auto">Local time</option><option value="day">Daylight</option><option value="night">Evening</option></select></label>
        <label className="root-check"><input type="checkbox" checked={pref.motion} onChange={e=>update({motion:e.target.checked})}/>Animated lights</label>
        <button onClick={clear}><SunMoon/>Done</button>
      </div>
    </Sheet>}
    {editing && <Editor key={editing.id} item={editing} scope={scope} people={people} edges={edges} items={items} close={clear} done={saved}/>}
    {inviting && admin && home && <InvitationModal title={'Invite to '+home.active.name} close={clear}><InviteSomeone family={home.active}/></InvitationModal>}
    {!deleting && (selected||current) && <Sheet title={name} close={clear}>
      <div className="root-form root-detail">
        {selected?.member && <p>Registered family member</p>}
        {prompt && <button onClick={()=>read(prompt)}>{prompt.data.title}</button>}
        {current && detail && <>
          <p className="root-kicker">{types[current.kind]} · {title(current.author)}</p>
          {current.files.length>0 && <MemoryMedia key={current.id} item={{title:name,files:current.files,authorName:title(current.author),story:detail.story}}/>}
          {detail.who && <p>For {title(detail.who)}</p>}
          {Object.entries(fields).map(([k,v])=>detail[k] && <div key={k}><strong>{k==='date'&&['person','profile'].includes(current.kind)?'Birthday':v}</strong><p>{detail[k]}</p></div>)}
          {detail.participants && <p>With {detail.participants.split(',').map(title).join(', ')}</p>}
          {detail.memory && <Link to={'/memories?memory='+encodeURIComponent(detail.memory)}>Open family memory <ChevronRight/></Link>}
          {items.filter(l=>l.id===detail.tradition || l.data.tradition===current.id).map(l=><button key={l.id} onClick={()=>read(l)}>{l.data.title}</button>)}
          {detail.date && ['tradition','person','profile'].includes(current.kind) &&
            <CalendarActions event={{id:current.id, date:detail.date,
              title:current.kind==='tradition' ? detail.title : name + '’s birthday',
              repeat:current.kind==='tradition' ? detail.repeat : 'YEARLY',
              place:current.kind==='tradition' ? detail.place : undefined}}/>}
          {current.kind==='tradition' && <div className="root-row">
            <button onClick={()=>navigate('/together',{state:{tradition:{title:detail.title,date:detail.date,place:detail.place}}})}>Plan celebration</button>
            <button onClick={()=>change(blank('story',{tradition:current.id,title:detail.title}))}>Add a story</button>
          </div>}
          {current.kind==='question' && <>
            <button className="root-primary" onClick={()=>change(blank('story',{question:current.id,title:'Answer · '+name.slice(0,110),who:self}))}>Write or record an answer</button>
            {replies.map(l=><Tile key={l.id} item={l} open={()=>read(l)} subtitle={title(l.author)}/>)}
          </>}
        </>}
        {selected && <>
          {selected.id!==self && <label>My name for this relationship
            <input disabled={!namesReady} maxLength={42} placeholder="Automatic on this device" value={pref.names[selected.id]??''}
              onChange={e=>update({names:{...pref.names,[selected.id]:e.target.value}})}/>
          </label>}
          {selected.id===self && !current && <button onClick={()=>change(blank('profile',{title:selected.name}))}>Add my profile</button>}
          <div className="root-row">
            <button onClick={()=>change(blank('connection',{from:selected.id,relation:'parent'}))} disabled={people.size<2}><Link2/>Connect relative</button>
            {admin&&!selected.member && <>
              <button onClick={()=>change(blank('binding',{from:selected.id}))}>Link account</button>
              {home && <button onClick={()=>{clear();invite(true);}}><UserPlus/>Invite to family</button>}
            </>}
          </div>
          {relationshipLinks.map(e=><div className="root-row" key={e.leaf.id}>
            <p>{title(e.from)} · {e.relation} · {title(e.to)}</p>
            {admin && <><button onClick={()=>change(e.leaf)}>Correct</button><button onClick={()=>confirm(e.leaf)}>Unlink</button></>}
          </div>)}
          {linked.map(l=><div className="root-row" key={l.id}>
            <button onClick={()=>{const profile=items.find(i=>i.id===l.data.from);if(profile)read(profile);}}>Original profile</button>
            {admin&&<button onClick={()=>confirm(l)}>Unlink account</button>}
          </div>)}
          {items.filter(l=>l.data.who && resolve(l.data.who)===selected.id).map(l=>
            <Tile key={l.id} item={l} open={()=>read(l)} subtitle={types[l.kind]}/>)}
        </>}
        <div className="root-row">
          {canEdit&&<button onClick={()=>change(current)}><Pencil/>Edit</button>}
          {canRemove&&<button onClick={()=>confirm(current)}><Trash2/>Remove</button>}
        </div>
      </div>
    </Sheet>}
    {deleting && <Sheet title={'Remove '+types[deleting.kind].toLowerCase()+'?'} busy={busy} close={()=>confirm(undefined)}>
      <div className="root-form"><p>“{deleting.data.title||'This link'}” will be removed from the shared archive. Family accounts and memberships stay unchanged.</p>
        <div className="root-row"><button disabled={busy} onClick={()=>confirm(undefined)}>Cancel</button>
          <button className="root-primary" disabled={busy} onClick={remove}>Confirm removal</button></div>
      </div>
    </Sheet>}
  </div>;
}
