import { useAuth } from '@/features/auth/AuthProvider';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Check, Heart, BookOpen,
  Image as Photo, Mic, Pencil, Square, X,
} from 'lucide-react';
import { familyService } from '@/services/familyService';
import { useToastStore } from '@/components/feedback/Toast';
import { useWorldStore } from '@/world/worldStore';
import { BRAND } from '@/config/brand';
import { ParticleSlot } from '@/components/scene/ParticleScene';
import './home.css';
import './scrapbook.css';

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

function Question({ prompt }: { prompt: string }) {
  const pushToast = useToastStore(s => s.pushToast);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState('');
  const [answer, setAnswer] = useState(() => {
    try { return localStorage.getItem('family-question-answer') ?? ''; } catch { return ''; }
  });
  const [recording, setRecording] = useState<'ready' | 'requesting' | 'recording'>('ready');
  const [audioUrl, setAudioUrl] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      recorder.current?.stream.getTracks().forEach(track => track.stop());
    };
  }, []);
  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl); }, [audioUrl]);
  useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl); }, [photoUrl]);

  async function toggleRecording() {
    if (recorder.current?.state === 'recording') {
      recorder.current.stop();
      setRecording('ready');
      return;
    }
    let media: MediaStream | undefined;
    try {
      setRecording('requesting');
      media = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        media.getTracks().forEach(track => track.stop());
        return;
      }
      const rec = new MediaRecorder(media);
      const chunks: Blob[] = [];
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        rec.stream.getTracks().forEach(track => track.stop());
        if (!mounted.current) return;
        setRecording('ready');
        setAudioUrl(URL.createObjectURL(new Blob(chunks, { type: rec.mimeType })));
      };
      recorder.current = rec;
      rec.start();
      setRecording('recording');
    } catch {
      media?.getTracks().forEach(track => track.stop());
      if (mounted.current) {
        setRecording('ready');
        pushToast('Microphone unavailable. Check your browser permissions.', 'info');
      }
    }
  }

  return (
    <section className="question-chapter" id="question" aria-labelledby="question-title">
      <div className="question-content">
        <p className="micro chapter-tag">Today’s family question</p>
        <h2 id="question-title"><em>{prompt.split(' ')[0]}</em> {prompt.slice(prompt.indexOf(' ') + 1)}</h2>
        <div className="response-actions">
          <button className="glass-link" onClick={toggleRecording} disabled={recording === 'requesting'}>
            {recording === 'recording' ? <><Square /> Stop</> : <><Mic /> {recording === 'requesting' ? 'Waiting…' : 'Record'}</>}
          </button>
          <button className="glass-link" onClick={() => { setWriting(!writing); if (!draft) setDraft(answer); }}>
            <Pencil /> {writing ? 'Cancel' : answer ? 'Edit' : 'Write'}
          </button>
          <button className="glass-link" onClick={() => photoInput.current?.click()}><Photo /> Add photo</button>
          <input type="file" ref={photoInput} hidden accept="image/*" onChange={e => {
            const file = e.target.files?.[0];
            if (file) setPhotoUrl(URL.createObjectURL(file));
            e.target.value = '';
          }} />
        </div>
        {writing ? <form className="response-note" onSubmit={e => {
          e.preventDefault();
          if (!draft.trim()) return;
          setAnswer(draft.trim());
          setWriting(false);
          try {
            localStorage.setItem('family-question-answer', draft.trim());
            pushToast('Saved on this device.', 'success');
          } catch { pushToast('Storage unavailable. Your note is visible until you leave this page.', 'warning'); }
        }}>
          <input autoFocus aria-label="Your answer" value={draft} onChange={e => setDraft(e.target.value)} placeholder="Write your story…" />
          <button disabled={!draft.trim()} aria-label="Save answer"><Check /></button>
        </form> : answer && <p className="response-note">{answer}</p>}
        {audioUrl && <div className="response-preview"><audio controls src={audioUrl} />
          <button aria-label="Remove voice preview" onClick={() => setAudioUrl('')}><X /></button></div>}
        {photoUrl && <div className="response-preview"><img src={photoUrl} alt="Selected family photo" />
          <button aria-label="Remove photo preview" onClick={() => setPhotoUrl('')}><X /></button></div>}
        <Link className="micro response-link" to="/activities">Read family answers <ArrowUpRight size={16} /></Link>
      </div>
    </section>
  );
}

export function HomePage() {
  const { session } = useAuth();
  const { data: members = [] } = useQuery({ queryKey: ['members'], queryFn: familyService.getMembers });
  const firstName = session.kind === 'member' ? session.name.trim().split(/\s+/)[0] : members[0]?.preferredName ?? 'Aarav';
  const { data: conversations = [] } = useQuery({ queryKey: ['conversations'], queryFn: familyService.getConversations });
  const { data: memories = [] } = useQuery({ queryKey: ['memories'], queryFn: familyService.getMemories });
  const { data: activities = [] } = useQuery({ queryKey: ['activities'], queryFn: familyService.getActivities });
  const { data: events = [] } = useQuery({ queryKey: ['together-events'], queryFn: familyService.getTogetherEvents });
  const [slide, setSlide] = useState(0);
  const [direction, setDirection] = useState(0);
  const reduced = useWorldStore(s => s.reducedMotion);
  const question = useRef<HTMLDivElement>(null);
  const photos = memories.filter(memory => memory.coverImageUrl);
  function turnPage(step: number) {
    setDirection(step);
    setSlide(current => (current + step + photos.length) % photos.length);
  }
  const memory = photos[slide] ?? photos[0];
  const memoryUrl = '/memories?memory=' + encodeURIComponent(memory?.id ?? '');
  const links = [
    { name: 'Chats', to: '/conversations', headline: conversations[0]?.title, detail: conversations[0]?.lastMessagePreview },
    { name: 'Together', to: '/together', headline: events[0]?.title, detail: events[0]?.dateLabel },
    { name: 'Activities', to: '/activities', headline: activities[0]?.title, detail: 'See everyone’s answers' },
    { name: 'Calls', to: '/calls', headline: 'Call the family', detail: 'Voice and video' },
  ];
  return (
    <>
      <div className="lake-story">
        <div className="lake-pin"><ParticleSlot /></div>
        <section className="opening" aria-labelledby="home-title">
          <div className="opening-copy">
            <p className="micro salutation">
              {greeting()}{firstName && ', ' + firstName}<br />
              {session.kind === 'member' ? 'Sample family space' : BRAND.defaultFamilyOrigin}
            </p>
            <h1 id="home-title">
              <em>Where</em>
              <span>Our stories</span>
              <span>come together</span>
            </h1>
          </div>
          <button className="scroll-cue micro" onClick={() => question.current?.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth' })}>
            <ArrowDown size={18} /> Scroll
          </button>
        </section>
        <div ref={question}>
          <Question prompt={activities[0]?.prompt ?? 'What sound from childhood makes you feel at home?'} />
        </div>
      </div>
      <div className="journal">
        {memory && <section className="memory-feature" aria-labelledby="memory-title">
          <header className="journal-header micro">
            <h2>From the family <em>album</em></h2>
            <Link to="/memories">All memories <ArrowUpRight size={16} /></Link>
          </header>
          <div className="featured-spread" data-direction={direction}>
            <span className="paper-turn" key={'leaf-' + memory.id} aria-hidden="true" />
            <div className="photo-page">
            <span className="album-tab" aria-hidden="true"><Heart size={16} /></span>
            <Link className="feature-image" to={memoryUrl} aria-label={'Open ' + memory.title}>
              <img loading="lazy" decoding="async" fetchPriority="low" src={memory.coverImageUrl} alt={memory.title} key={memory.id}
                onError={e => { if (!e.currentTarget.src.endsWith('/images/museum-gallery.webp')) e.currentTarget.src = '/images/museum-gallery.webp'; }} />
              <span>{memory.dateLabel}</span>
            </Link>
            <svg aria-hidden="true" className="postmark" viewBox="0 0 156 90" fill="none" stroke="currentColor" strokeWidth="1.6">
              <circle cx="110" cy="45" r="41"/><circle cx="110" cy="45" r="36"/>
              <path d="M110 51 C80 32 103 23 110 35 C118 23 139 32 110 51Z"/>
              <text x="110" y="65" textAnchor="middle" stroke="none" fill="currentColor" fontSize="12" letterSpacing="2">APNAA</text>
              {[32,40,48,56].map(y => <path key={y} d={`M3 ${y} q18 -8 36 0 t36 0`} />)}
            </svg>
            </div>
            <div className="feature-copy">
              <div key={memory.id} aria-live="polite">
                <p className="byline">From {memory.authorName}’s collection</p>
                <h2 id="memory-title">{memory.title}</h2>
                <p>{memory.story}</p>
                
              </div>
              <div className="book-controls">
              <Link to={memoryUrl} className="glass-link"><BookOpen size={17}/>Open memory</Link>
              {photos.length > 1 && <div className="feature-pager micro">
                <button aria-label="Previous memory" onClick={() => turnPage(-1)}><ArrowLeft size={19}/></button>
                <span>{String(slide + 1).padStart(2,'0')} / {String(photos.length).padStart(2,'0')}</span>
                <button aria-label="Next memory" onClick={() => turnPage(1)}><ArrowRight size={19}/></button>
              </div>}
              </div>
            </div>
          </div>
        </section>}
        <section className="family-list" aria-label="Around the family">
          <header className="journal-header micro"><h2>Around the <em>family</em></h2><Link to="/family">Our family <ArrowUpRight size={16}/></Link></header>
          <div className="photo-line">
            {links.map(({ to, name, headline, detail }) => <Link className="family-print" to={to} key={to}>
              <img alt="" loading="lazy" decoding="async" src={`/images/apnaa-${to.slice(1)}.webp`} />
              <span>{name} <ArrowUpRight size={20}/></span>
              <strong>{headline}</strong>
              <small>{detail}</small>
            </Link>)}
          </div>
        </section>
        <footer className="journal-footer micro">
          {BRAND.name}
          <button onClick={() => window.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' })}>Back to top ↑</button>
        </footer>
      </div>
    </>
  );
}
