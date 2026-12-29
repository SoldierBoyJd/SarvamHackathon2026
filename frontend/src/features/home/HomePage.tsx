import { demoSelf } from '@/demo/accounts';
import { useAttachment } from '@/features/conversations/useAttachment';
import type { FamilyActivity } from '@/types/domain';
import { useFamilyHome } from '@/features/families/FamilyGate';
import { useAuth } from '@/features/auth/AuthProvider';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  MessageCircleHeart, MessageCircle, Phone, ArrowLeft, ArrowRight, ArrowUpRight, Check, Heart, BookOpen,
  Image as Photo, Mic, Pencil, Square, X,
} from 'lucide-react';
import { activityKey, QuestionTools, useActivities } from '@/features/activities/questions';
import { familyService, respond } from '@/services/familyService';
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

function Question({ activity, query }: { activity?: FamilyActivity; query: ReturnType<typeof useActivities> }) {
  const prompt = activity?.prompt || '';
  const home = useFamilyHome();
  const queries = useQueryClient();
  const pushToast = useToastStore(s => s.pushToast);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const { picker, attachment, setAttachment, choose, record, recording } = useAttachment(activity?.id ?? 'today');
  const self = home?.user.id ?? demoSelf.id;
  const answer = activity?.responses.filter(r => r.memberId === self).at(-1)?.answerText;
  async function share() {
    if (!activity || activity.locked || activity.completed || busy || recording || (!draft.trim() && !attachment)) return;
    setBusy(true);
    const text = draft.trim() || (attachment?.type === 'voice' ? 'Voice note' : 'Photo');
    const photoUrl = attachment?.type === 'photo' ? attachment.url : undefined;
    const voiceUrl = attachment?.type === 'voice' ? attachment.url : undefined;
    try {
      if (home) {
        const id = await respond('activities', activity.id, { text, photoUrl, voiceUrl });
        queries.setQueryData<FamilyActivity[]>(activityKey(home.active.id), old => old?.map(item =>
          item.id === activity.id && !item.responses.some(r => r.id === id)
            ? { ...item, userParticipated: true, responses: [...item.responses, {
              id, memberId: self, memberName: home.user.name, relationshipLabel: 'You',
              answerText: text, photoUrl, voiceUrl, createdAt: 'Just now',
            }] } : item));
      } else {
        queries.setQueryData<FamilyActivity[]>(activityKey(), old => old?.map(item =>
          item.id === activity?.id ? { ...item, userParticipated: true, responses: [...item.responses, {
            id: crypto.randomUUID(), memberId: self, memberName: demoSelf.name, relationshipLabel: 'You',
            answerText: text, photoUrl, voiceUrl, createdAt: 'Just now',
          }] } : item));
      }
      setDraft(''); setAttachment(undefined); setWriting(false);
      pushToast(home ? 'Answer shared with your family.' : 'Added to demo activities.', 'success');
    } catch { pushToast('Could not share the answer. Please retry.', 'warning'); }
    finally { setBusy(false); }
  }

  return (
    <section className="question-chapter" id="question" aria-labelledby="question-title">
      <div className="question-content">
        <p className="micro chapter-tag">{home && !navigator.onLine ? 'Saved family question' : 'Latest family question'}</p>
        {!activity ? <>
          <h2 id="question-title">{query.isPending ? 'Loading your question…' :
            query.isError ? 'Couldn’t load family questions' : 'What would you like to ask your family?'}</h2>
          {query.isError ? <button className="glass-link" onClick={() => void query.refetch()}>Try again</button> :
            !query.isPending && <Link className="glass-link" to="/activities?ask=1">Ask a question <ArrowUpRight /></Link>}
        </> : <>
        <h2 id="question-title" className="[overflow-wrap:anywhere]">{activity.locked ? 'Encrypted family question' :
          <><em>{prompt.split(' ')[0]}</em> {prompt.split(' ').slice(1).join(' ')}</>}</h2>
        {query.isError && <button className="glass-link" onClick={() => void query.refetch()}>Refresh saved question</button>}
        {!activity.locked && !activity.completed && <>
        <div className="response-actions">
          <button className="glass-link" onClick={record} disabled={busy}>
            {recording ? <><Square /> Stop</> : <><Mic /> Record</>}
          </button>
          <button className="glass-link" onClick={() => { setWriting(!writing); setDraft(''); }}>
            <Pencil /> {writing ? 'Cancel' : 'Write'}
          </button>
          <button className="glass-link" disabled={recording || busy} onClick={() => picker.current?.click()}><Photo /> Add photo</button>
          <input type="file" ref={picker} hidden accept="image/*" onChange={e => {
            void choose(e.target.files?.[0]); e.target.value = '';
          }} />
        </div>
        {attachment && <div className="response-preview">
          {attachment.type === 'voice' ? <audio controls src={attachment.url} /> : <img src={attachment.url} alt="Photo preview" />}
          <button aria-label="Remove attachment" onClick={() => setAttachment(undefined)}><X /></button>
        </div>}
        {writing || attachment ? <form className="response-note" onSubmit={e => { e.preventDefault(); void share(); }}>
          <input autoFocus={writing} maxLength={1500} aria-label="Your answer" value={draft}
            onChange={e => setDraft(e.target.value)} placeholder="Write your story…" />
          <button className="inline-flex items-center gap-1" disabled={busy || recording || (!draft.trim() && !attachment)}>
            <Check size={16} />Share
          </button>
        </form> : answer && <p className="response-note">{answer}</p>}
        </>}
        {home && (writing || attachment) && <p className="mt-2 text-sm">Apnaa can read shared text. Photos and voice notes stay end-to-end encrypted.</p>}
        <QuestionTools key={activity.id + ':' + activity.version} item={activity} />
        <Link className="micro response-link" to={'/activities?question=' + encodeURIComponent(activity.id)}>Read family answers <ArrowUpRight size={16} /></Link>
        </>}
      </div>
    </section>
  );
}

export function HomePage() {
  const { session } = useAuth();
  const home = useFamilyHome();
  const journal = useRef<HTMLDivElement>(null);
  const [nearJournal, setNearJournal] = useState(false);
  useEffect(() => {
    if (!('IntersectionObserver' in window)) { setNearJournal(true); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setNearJournal(true);
        observer.disconnect();
      }
    }, {rootMargin: '0px 0px 320px 0px'});
    observer.observe(journal.current!);
    return () => observer.disconnect();
  }, []);
  const { data: members = [] } = useQuery({ queryKey: ['members'], queryFn: familyService.getMembers, enabled: !home });
  const firstName = session.kind === 'member' ? session.name.trim().split(/\s+/)[0] : members[0]?.preferredName ?? demoSelf.name;
  const { data: conversations = [] } = useQuery({ queryKey: ['conversations'], queryFn: familyService.getConversations, enabled: nearJournal });
  const { data: memories = [] } = useQuery({ queryKey: ['memories'], queryFn: familyService.getMemories, enabled: nearJournal });
  const activityQuery = useActivities();
  const latest = activityQuery.data?.find(item => item.kind === 'daily_question' && !item.completed);
  const { data: events = [] } = useQuery({ queryKey: ['together-events'], queryFn: familyService.getTogetherEvents, enabled: nearJournal });
  const [slide, setSlide] = useState(0);
  const [direction, setDirection] = useState(0);
  const reduced = useWorldStore(s => s.reducedMotion);
  const question = useRef<HTMLDivElement>(null);
  const photos = home ? memories : memories.filter(memory => memory.coverImageUrl);
  function turnPage(step: number) {
    setDirection(step);
    setSlide(current => (current + step + photos.length) % photos.length);
  }
  const memory = photos[slide] ?? photos[0];
  const memoryUrl = '/memories?memory=' + encodeURIComponent(memory?.id ?? '');
  const links = [
    { name: 'Chats', to: '/conversations', headline: conversations[0]?.title ?? "Start a conversation", detail: conversations[0]?.lastMessagePreview },
    { name: 'Together', to: '/together', headline: events[0]?.title ?? 'Plan a gathering', detail: events[0]?.dateLabel },
    { name: 'Activities', to: '/activities', headline: latest?.title ?? 'Ask a question', detail: 'See everyone’s answers' },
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
              {home?.active.name ?? 'Kulkarni family · Demo'}
            </p>
            <h1 id="home-title">
              <em>Where</em>
              <span>Our stories</span>
              <span>come together</span>
            </h1>
            <nav className="opening-actions" aria-label="Family shortcuts">
              <button onClick={() => {
                question.current?.focus({preventScroll:true});
                question.current?.scrollIntoView({behavior: reduced ? 'instant' : 'smooth'});
              }}><MessageCircleHeart/>Today’s question</button>
              <Link to="/conversations"><MessageCircle/>Chats</Link>
              <Link to="/calls"><Phone/>Calls</Link>
              <Link to="/memories"><BookOpen/>Memories</Link>
            </nav>
          </div>
        </section>
        <div ref={question} tabIndex={-1}>
          <Question key={latest?.id} activity={latest} query={activityQuery} />
        </div>
      </div>
      <div className="journal" ref={journal}>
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
              <img loading="lazy" decoding="async" fetchPriority="low" src={memory.coverImageUrl || '/images/museum-gallery.webp'} alt={memory.title} key={memory.id}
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
              {nearJournal && <img alt="" loading="lazy" decoding="async" fetchPriority="low" src={`/images/apnaa-${to.slice(1)}.webp`} />}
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
