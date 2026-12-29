import { demoSelf } from '@/demo/accounts';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Camera, Check, Film, ImagePlus, LockKeyhole, Mic, Paperclip, Square, Star, Trash2, X } from 'lucide-react';
import { familyService } from '@/services/familyService';
import { ApiError } from '@/services/apnaaApi';
import { MAX_BYTES, MAX_FILES, fileKind, memoryKind, MemoryUploads, openFile } from '@/services/memoryMedia';
import { useToastStore } from '@/components/feedback/Toast';
import type { MemoryFile, MemoryItem } from '@/types/domain';
import { useFamilyHome } from '@/features/families/FamilyGate';
import { FilePreview } from './MemoryMedia';
import './memory-editor.css';

export const collections = [
  ['milestones', 'Milestones'], ['everyday', 'Everyday moments'], ['voice_stories', 'Voice Stories'],
  ['recipes', 'Family Recipes'], ['travel', 'Journeys'],
] as const;

function today() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

async function photo(blob: Blob, previewOnly = false) {
  const img = new Image();
  const url = URL.createObjectURL(blob);
  try {
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    function resize(edge: number) {
      const ratio = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    }
    resize(192);
    const thumbnail = canvas.toDataURL('image/jpeg', .68);
    if (previewOnly) return {blob, thumbnail};
    resize(2048);
    const optimized = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(b => b ? resolve(b) : reject(new Error()), 'image/jpeg', .88));
    return {blob: optimized, thumbnail};
  } finally { URL.revokeObjectURL(url); }
}

export async function prepare(file: File): Promise<MemoryFile> {
  if (!file.size) throw new Error('This file is empty.');
  if (file.size > MAX_BYTES) throw new Error('Choose a file smaller than 25 MB.');
  const item: MemoryFile = {
    id: crypto.randomUUID(), name: file.name.slice(0, 140), blob: file,
    type: file.type.split(';')[0] || 'application/octet-stream', size: file.size,
  };
  if (/^image\/(jpeg|png|webp|heic|heif|avif)$/.test(item.type)) {
    try {
      const converted = await photo(file);
      return {...item, ...converted, size: converted.blob.size, type:'image/jpeg',
        name: item.name.replace(/\.[^.]+$/, '') + '.jpg'};
    } catch { throw new Error('This photo can’t be opened here. Try a JPEG, PNG or WebP image.'); }
  }
  return item;
}

export function MemoryEditor({ original, close, saved }: {
  original?: MemoryItem; close: () => void; saved: (item: MemoryItem) => void;
}) {
  const home = useFamilyHome();
  const toast = useToastStore(s => s.pushToast);
  const modal = useRef<HTMLDialogElement>(null);
  const uploads = useRef<MemoryUploads | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const {data: members = []} = useQuery({queryKey: ['members'], queryFn: familyService.getMembers});
  const [title, setTitle] = useState(original?.title ?? '');
  const [day, setDay] = useState(original?.dateLabel ?? today());
  const [category, setCategory] = useState<MemoryItem['category']>(original?.category ?? 'milestones');
  const [place, setPlace] = useState(original?.location ?? '');
  const [story, setStory] = useState(original?.story ?? '');
  const [tagged, setTagged] = useState(original?.featuredMemberIds ?? []);
  const [files, setFiles] = useState<MemoryFile[]>(original?.files ?? []);
  const [current, select] = useState(0);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [recording, setRecording] = useState(false);
  const [dragging, setDragging] = useState(false);
  const file = files[current];
  const locked = !!busy || recording;
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => {
      dialog.close();
      clearTimeout(timer.current);
      if (recorder.current) {
        recorder.current.onstop = null;
        recorder.current.stream.getTracks().forEach(t => t.stop());
      }
      void uploads.current?.dispose();
    };
  }, []);

  async function add(incoming: File[]) {
    if (!incoming.length) return;
    setError('');
    if (incoming.length + files.length > MAX_FILES) {
      setError('You can add up to eight files to one memory.');
      return;
    }
    setBusy('Preparing…');
    try {
      const next = [...files];
      let total = files.reduce((n, f) => n + f.size, 0);
      for (const input of incoming) {
        const prepared = await prepare(input);
        total += prepared.size;
        if (total > MAX_BYTES) throw new Error('Keep the combined file size under 25 MB.');
        next.push(prepared);
      }
      setFiles(next);
      select(files.length);
    } catch (e) { setError(e instanceof Error ? e.message : 'Couldn’t open this file.'); }
    finally { setBusy(''); }
  }

  function picker(label: string, icon: React.ReactNode, accept?: string, camera = false) {
    return <label className="memory-picker">{icon}{label}
      <input type="file" aria-label={label} accept={accept} multiple={!camera}
        capture={camera ? 'environment' : undefined} disabled={locked}
        onChange={e => { void add(Array.from(e.target.files ?? [])); e.target.value = ''; }}/>
    </label>;
  }

  async function record() {
    if (recorder.current) {
      if (recorder.current.state === 'recording') recorder.current.stop();
      return;
    }
    setBusy('Opening microphone…');
    setError('');
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({audio:true});
      if (!modal.current?.open) { stream.getTracks().forEach(t => t.stop()); return; }
      const source = recorder.current = new MediaRecorder(stream, {audioBitsPerSecond:64000});
      const chunks: Blob[] = [];
      source.ondataavailable = e => chunks.push(e.data);
      source.onstop = () => {
        clearTimeout(timer.current);
        source.stream.getTracks().forEach(t => t.stop());
        recorder.current = null;
        setRecording(false);
        const type = source.mimeType.split(';')[0];
        const ext = type === 'audio/mp4' ? 'm4a' : type === 'audio/ogg' ? 'ogg' : 'webm';
        void add([new File(chunks, 'Voice story.' + ext, {type})]);
      };
      source.start();
      setRecording(true);
      timer.current = window.setTimeout(() => { if (source.state === 'recording') source.stop(); }, 180000);
    } catch {
      stream?.getTracks().forEach(t => t.stop());
      recorder.current = null;
      setError('Couldn’t record. Allow microphone access or choose an audio file.');
    } finally { setBusy(''); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (locked || !title.trim() || (!story.trim() && !files.length)) return;
    setBusy('Saving…');
    setError('');
    try {
      const list = [...files];
      if (fileKind(list[0]?.type ?? '') === 'photo' && !list[0].thumbnail) {
        const {thumbnail} = await photo(await openFile(list[0]), true);
        list[0] = {...list[0], thumbnail};
      }
      const item: MemoryItem = {
        id:original?.id ?? crypto.randomUUID(), version:original?.version,
        title:title.trim(), category, location:place.trim(), story:story.trim(),
        dateLabel:day, year:Number(day.slice(0,4)), files:list, mediaType:memoryKind(list),
        coverImageUrl:list[0]?.thumbnail, featuredMemberIds:tagged,
        people:tagged.map(id => members.find(m => m.id === id)?.name ??
          original?.people?.[original.featuredMemberIds.indexOf(id)] ?? 'Family member'),
        authorId:home?.user.id ?? demoSelf.id, authorName:home?.user.name || (home ? 'You' : demoSelf.name),
        savedForOffline:original?.savedForOffline ?? !home, notes:original?.notes ?? [],
        reactionsCount:original?.reactionsCount ?? 0,
      };
      let result = item;
      if (home) {
        uploads.current ??= new MemoryUploads();
        result = await uploads.current.save(item, home.active.id, setBusy);
        if (result.savedForOffline) {
          try { await familyService.saveMemoryOffline(result); }
          catch { toast('Saved to the archive, but the offline copy could not be updated.', 'warning'); }
        }
      } else await familyService.saveMemoryOffline(item);
      saved(result);
    } catch (e) {
      if (e instanceof ApiError && e.message === 'stale') setError('This memory changed elsewhere. Reopen it before editing.');
      else if (e instanceof ApiError && e.message === 'storage_unconfigured') setError('Media storage is not configured. You can still save a written story.');
      else if (e instanceof Error && e.message === 'story_size') setError('The story is too long. Shorten the text or captions and try again.');
      else setError('Couldn’t save. Check your connection and try again. Your draft is still here.');
      setBusy('');
    }
  }

  return <dialog className="memory-editor" ref={modal} aria-labelledby="memory-editor-title"
    onCancel={e => busy ? e.preventDefault() : close()}>
    <form onSubmit={submit}>
      <header>
        <h2 id="memory-editor-title">{original ? 'Edit memory' : 'Preserve a Memory'}</h2>
        <button type="button" aria-label="Close" disabled={!!busy} onClick={close}><X size={19}/></button>
      </header>
      <div className="memory-fields">
        <div className={'memory-drop' + (dragging ? ' dragging' : '')}
          onDragOver={e => { e.preventDefault(); if (!locked) setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => {e.preventDefault(); setDragging(false); if (!locked) void add(Array.from(e.dataTransfer.files));}}>
          {file && <>
            <div className="memory-stage"><FilePreview key={file.id} file={file} editing/></div>
            <div className="memory-strip">
              {files.map((f,i) => <button type="button" key={f.id} aria-pressed={i === current} disabled={locked}
                aria-label={'Preview ' + f.name} title={f.name} onClick={() => select(i)}>
                {f.thumbnail ? <img src={f.thumbnail} alt=""/> : <span>{i+1} · {fileKind(f.type)}</span>}
              </button>)}
            </div>
            <div className="memory-file-tools">
              <button type="button" disabled={locked || current === 0} onClick={() => {
                setFiles([file,...files.filter(f => f !== file)]); select(0);
              }}>{current === 0 ? <Check size={15}/> : <Star size={15}/>}{current === 0 ? 'Cover' : 'Make cover'}</button>
              <button type="button" disabled={locked} onClick={() => {
                setFiles(files.filter(f => f !== file)); select(Math.max(0,current-1)); setError('');
              }}><Trash2 size={15}/> Remove</button>
            </div>
            <input value={file.caption ?? ''} maxLength={120} disabled={locked} placeholder="Add a caption (optional)"
              aria-label="Attachment caption" onChange={e => setFiles(files.map(f => f === file ? {...f, caption:e.target.value} : f))}/>
          </>}
          <div className="memory-pickers">
            {picker('Photos', <ImagePlus/>, 'image/*')}
            {picker('Camera', <Camera/>, 'image/*', true)}
            {picker('Video', <Film/>, 'video/*')}
            <button type="button" className={recording ? 'recording' : ''} disabled={!!busy}
              onClick={record}>{recording ? <Square/> : <Mic/>}{recording ? 'Stop' : 'Record'}</button>
            {picker('Files', <Paperclip/>)}
          </div>
          <small>{recording ? 'Recording voice story… Up to 3 minutes.' :
            files.length ? files.length + ' of 8 files · ' + (files.reduce((s,f) => s + f.size, 0) / 1048576).toFixed(1) + ' / 25 MB' :
            'Choose or drop up to 8 files · 25 MB total'}</small>
        </div>
        <label>Title<input required maxLength={140} placeholder="Diwali on the terrace" value={title} onChange={e => setTitle(e.target.value)}/></label>
        <div className="memory-pair">
          <label>Memory date<input required type="date" value={day} max={today()} onChange={e => setDay(e.target.value)}/></label>
          <label>Collection<select value={category} onChange={e => setCategory(e.target.value as MemoryItem['category'])}>
            {collections.map(([value,label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
        </div>
        <label>Location <span>Optional</span><input maxLength={120} value={place} placeholder="Where did it happen?" onChange={e => setPlace(e.target.value)}/></label>
        {members.length > 0 && <fieldset>
          <legend>Who was there? <span>Optional</span></legend>
          <div className="memory-tags">{members.map(m =>
            <button type="button" key={m.id} aria-pressed={tagged.includes(m.id)}
              onClick={() => setTagged(tagged.includes(m.id) ? tagged.filter(id => id !== m.id) : [...tagged,m.id])}>
              {tagged.includes(m.id) && <Check size={13}/>} {m.name}
            </button>)}</div>
        </fieldset>}
        <label>Story {files.length > 0 && <span>Optional</span>}
          <textarea required={!files.length} maxLength={5000} rows={3} placeholder="What do you want your family to remember?"
            value={story} onChange={e => setStory(e.target.value)}/>
        </label>
      </div>
      <footer>
        {error && <p role="alert">{error}</p>}
        <div>
          <small><LockKeyhole size={14}/>{home ? 'Family only' : 'On this device'}</small>
          <button type="button" onClick={close} disabled={!!busy}>Cancel</button>
          <button className="memory-save" type="submit" disabled={locked || !title.trim() || (!story.trim() && !files.length)}>
            {busy || (original ? 'Save changes' : 'Save to Archive')}
          </button>
        </div>
      </footer>
    </form>
  </dialog>;
}
