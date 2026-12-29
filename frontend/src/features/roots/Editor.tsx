import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Paperclip, X, Star } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { fileKind, MAX_BYTES, MAX_FILES, MemoryUploads } from '@/services/memoryMedia';
import { familyService } from '@/services/familyService';
import { ApiError } from '@/services/apnaaApi';
import { FilePreview } from '@/features/memories/MemoryMedia';
import { prepare } from '@/features/memories/MemoryEditor';
import { decorations, objects, themes } from './Courtyard';
import { problem, relations, type Person, type Edge } from './kin';
import { StoryTools, VoiceButton } from './StoryTools';
import { types, saveRoot, sharedRoot, type Leaf, type Scope, today } from './archive';

export const fields:Record<string,string> = {
  nickname:'Known as',date:'Date',year:'Year or era',place:'Place',job:'Occupation',saying:'Favourite saying',
  passed:'In remembrance',language:'Languages',meaning:'Family name and meaning',journey:'Migration history',
  values:'Family values and customs',since:'Since',category:'Category',custom:'How we celebrate',needs:'What to bring',
  ingredients:'Ingredients',steps:'Method',time:'Cooking time',tip:'Family secret',story:'Story',occasion:'When we gather',
  author:'Shared by',culture:'Cultural influences',repeat:'Repeat',object:'Keepsake',
};
const prompts=['What was a Sunday like in your childhood?','How did you meet your partner?','Which family tradition should we keep alive?','What did your first home look like?'];
export function Sheet({title,close,children,busy=false}:{title:string;close:()=>void;children:ReactNode;busy?:boolean}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=ref.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog ref={ref} className="root-sheet" aria-label={title} onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <header><h2>{title}</h2><button disabled={busy} aria-label="Close" onClick={close}><X/></button></header>
    {children}
  </dialog>;
}

export function Editor({item,scope,people,edges,items,close,done}:{
  item:Leaf;scope:Scope;people:Map<string,Person>;edges:Edge[];items:Leaf[];
  close:()=>void;done:(item:Leaf)=>void;
}) {
  const {kind}=item;
  const [d,set]=useState(item.data);
  const [files,attach]=useState(item.files);
  const [current,select]=useState(0);
  const [error,fail]=useState('');
  const [status,busy]=useState('');
  const [recording,record]=useState(false);
  const [linkMemory,link]=useState(!!d.memory);
  const uploads=useRef<MemoryUploads|null>(null);
  useEffect(()=>()=>{void uploads.current?.dispose();},[]);
  const {data:memories=[],isLoading} = useQuery({queryKey:['memories'],queryFn:familyService.getMemories,enabled:linkMemory});
  const profile=kind==='person'||kind==='profile';
  const connect=kind==='connection', binding=kind==='binding', theme=kind==='theme';
  const setField=(key:string,value:string)=>set(prev=>({...prev,[key]:value}));
  function input(key:string,label=fields[key],type='text',required=false){
    const props={value:d[key]??'',required,onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>setField(key,e.target.value)};
    return <label key={key}>{label}{type==='area'?<textarea {...props} rows={key==='story'?4:2} maxLength={key==='story'?8000:2500}/>:
      <input {...props} type={type} maxLength={key==='title'?120:240} max={type==='date'&&profile?today():undefined}/>}</label>;
  }
  function options(key:string,label:string,values:Record<string,string>,required=false){
    return <label>{label}<select value={d[key]??''} required={required} onChange={e=>setField(key,e.target.value)}>
      <option value="">{required?'Choose…':'None'}</option>
      {Object.entries(values).map(([id,name])=><option key={id} value={id}>{name}</option>)}
    </select></label>;
  }
  function pickPerson(key:string,label:string,required=false,condition:(p:Person)=>boolean=()=>true){
    return options(key,label,Object.fromEntries([...people.values()].filter(condition).map(p=>[p.id,p.name])),required);
  }
  function multi(key:string,label:string,values:Record<string,string>){
    const chosen=(d[key]||'').split(',').filter(Boolean);
    return <fieldset className="root-tags"><legend>{label}</legend>
      {Object.entries(values).map(([id,name])=><button type="button" key={id} aria-pressed={chosen.includes(id)}
        onClick={()=>setField(key,(chosen.includes(id)?chosen.filter(v=>v!==id):[...chosen,id]).join(','))}>{name}</button>)}</fieldset>;
  }
  async function add(incoming:File[]){
    if (!incoming.length) return;
    fail('');busy('Preparing…');
    try {
      if(files.length+incoming.length>MAX_FILES) throw Error('Choose up to eight files.');
      const next=[...files];
      for(const f of incoming) {
        next.push(await prepare(f));
        if(next.reduce((sum,v)=>sum+v.size,0)>MAX_BYTES) throw Error('Choose up to 25 MB in total.');
      }
      select(files.length);attach(next);
    } catch(e) {fail(e instanceof Error?e.message:'Couldn’t prepare the file.');}
    finally {busy('');}
  }
  async function submit(e:FormEvent){
    e.preventDefault();
    if(status||recording)return;
    const data = Object.fromEntries(Object.entries(d).map(([k,v])=>[k,v.trim()]));
    if(connect){
      const issue=problem(edges.filter(e=>e.leaf.id!==item.id),data.from,data.to,data.relation);
      if(issue)return fail(issue);
      if(!people.has(data.from)||!people.has(data.to))return fail('Choose existing relatives.');
    } else if(binding){
      if(items.some(l=>l.kind==='binding' && l.id!==item.id && (l.data.from===data.from||l.data.to===data.to)))return fail('This person is already linked.');
      if(edges.some(e=>[e.from,e.to].includes(data.from)&&[e.from,e.to].includes(data.to)))return fail('Remove the direct relationship between these two profiles first.');
    } else if(!theme && !data.title)return fail('Enter a name or title.');
    if(profile && data.passed && data.date && data.passed<data.date)return fail('Check the birth and remembrance dates.');
    if(kind==='tradition' && data.repeat && !data.date)return fail('Choose a first celebration date for the reminder.');
    busy('Saving…');fail('');
    try {
      uploads.current ??= new MemoryUploads();
      const result=await saveRoot(scope,{...item,data,files},uploads.current,busy);
      done(result);
    } catch(err){
      fail(err instanceof ApiError && err.status===409?'This record changed. Reopen it to use the latest version.':
        err instanceof Error && err.message==='too_large'?'Shorten the story or use a smaller cover.':
          'Couldn’t save. Check your access and connection, then try again.');
      busy('');
    }
  }
  const selected=files[current];
  const name=(item.version?'Edit ':'Add ')+types[kind].toLowerCase();
  return <Sheet title={theme?'Personalise our courtyard':name} close={close} busy={!!status}>
    <form onSubmit={submit}>
      <fieldset disabled={!!status} className="root-form">
        {scope.live && sharedRoot(kind) && <p>Apnaa can read the text you save here to sync it across family devices. Attachments stay end-to-end encrypted.</p>}
        {theme?<><p>These choices are shared with your family. Pick the details that feel like home.</p>
          {options('theme','Courtyard style',Object.fromEntries(themes.map(([label],i)=>[i,label])),true)}
          {input('culture')}
          {multi('decor','Decorations',Object.fromEntries(decorations.map(o=>[o,o])))}
          {multi('seasonal','Light up on celebration dates',Object.fromEntries(items.filter(l=>l.kind==='tradition'&&l.data.date).map(l=>[l.id,l.data.title])))}
          <p>Add dated traditions to unlock automatic decorations. A single cover photo here becomes your family heirloom.</p>
        </>:connect||binding?<>
          {pickPerson('from',binding?'Relative without an account':'First person',true,p=>!binding||!p.member)}
          {connect && options('relation','Is the following relative of',relations,true)}
          {pickPerson('to',binding?'Registered family member':'Second person',true,p=>p.id!==d.from && (!binding||!!p.member))}
          <p>{binding?'Combines the two tree nodes. Both histories stay available and no account permissions change.':'Only administrators can change or remove a saved relationship.'}</p>
        </>:<>
          {kind==='question' && <div className="root-prompts">{prompts.map(s=><button key={s} type="button" onClick={()=>setField('title',s)}>{s}</button>)}</div>}
          {input('title',profile?'Full name':kind==='question'?'Your question':'Title','text',true)}
          {profile && <>
            <div className="root-pair">{input('nickname')}{options('gender','Kinship terms',{m:'Masculine',f:'Feminine'})}</div>
            <div className="root-pair">{input('date','Birthday','date')}{input('year','Approximate birth year')}</div>
            {input('place','Birthplace')}{input('job')}{input('saying')}
            {kind==='person' && input('passed','Date of passing, if applicable','date')}
            {kind==='person' && !item.version && <p>After saving, connect this person to the tree. No account or invitation will be created.</p>}
          </>}
          {kind==='origin' && <>{input('place','Village or hometown')}{input('year')}{input('meaning')}{input('language')}
            {input('journey',undefined,'area')}{input('values',undefined,'area')}</>}
          {kind==='tradition' && <>
            <div className="root-pair">{input('category','Custom category')}{input('since')}</div>
            {options('object','Keepsake',Object.fromEntries(Object.keys(objects).map(k=>[k,k])))}
            {input('occasion')}{input('place')}
            <div className="root-pair">{input('date','Celebration date','date')}
              {options('repeat','Repeat',{YEARLY:'Every year',MONTHLY:'Every month',WEEKLY:'Every week'})}</div>
            {input('custom',undefined,'area')}{input('needs',undefined,'area')}
            {multi('participants','Who takes part?',Object.fromEntries([...people.values()].map(p=>[p.id,p.name])))}
          </>}
          {kind==='recipe' && <>{input('time')}{input('ingredients',undefined,'area')}{input('steps',undefined,'area')}{input('tip')}
            {options('tradition','Family tradition',Object.fromEntries(items.filter(l=>l.kind==='tradition').map(l=>[l.id,l.data.title])))}</>}
          {['milestone','story'].includes(kind) && <>{input('date','Date','date',kind==='milestone')}{input('place')}</>}
          {!profile && pickPerson('who',kind==='question'?'Ask a relative':kind==='tradition'?'Started by':kind==='recipe'?'Recipe by':'About')}
          {input('story','Story','area')}
          <label className="root-check"><input type="checkbox" checked={linkMemory} onChange={e=>{
            link(e.target.checked);if(!e.target.checked)setField('memory','');
          }}/>Link an existing family memory</label>
          {linkMemory && options('memory',isLoading?'Loading album…':'Memory',Object.fromEntries(memories.map(m=>[m.id,m.title])))}
        </>}
        {!connect && !binding && <>
          <div className="root-files">
            <div className="root-row">
              <label className="root-picker"><Paperclip/>Attach files<input aria-label="Attach files" type="file" multiple disabled={recording}
                onChange={e=>{void add(Array.from(e.target.files??[]));e.target.value='';}}/></label>
              {!theme && <VoiceButton active={recording} setActive={record} add={add} fail={fail}/>}
            </div>
            <p>Photos, clips or documents · 8 files · 25 MB total</p>
            {selected && <>
              <div className="memory-stage"><FilePreview key={selected.id} file={selected} editing/></div>
              <div className="root-row">{files.map((f,i)=><button type="button" key={f.id} disabled={recording} aria-pressed={current===i} onClick={()=>select(i)}>{i+1} · {fileKind(f.type)}</button>)}</div>
              <div className="root-row">{current>0 && <button type="button" disabled={recording} onClick={()=>{attach([selected,...files.filter(f=>f!==selected)]);select(0);}}><Star/>Make cover</button>}
                <button type="button" disabled={recording} onClick={()=>{attach(files.filter(f=>f!==selected));select(0);}}><X/>Remove file</button></div>
            </>}
          </div>
          {!theme && <StoryTools text={d.story??''} files={files} live={scope.live} blocked={recording}
            append={result=>setField('story',[(d.story??'').trim(),result].filter(Boolean).join('\n\n'))}/>}
        </>}
      </fieldset>
      <footer>{error && <p role="alert">{error}</p>}
        <button type="button" disabled={!!status} onClick={close}>Cancel</button>
        <button className="root-primary" disabled={!!status||recording}>{status||'Save'}</button>
      </footer>
    </form>
  </Sheet>;
}
