import React from 'react';
import './memory-exhibit.css';
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from 'framer-motion';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  Frame,
  Heart,
  MapPin,
  Mic,
  Pause,
  Play,
  RotateCw,
  Send,
} from 'lucide-react';
import { useWorldStore } from '@/world/worldStore';
import type { MemoryItem } from '@/types/domain';

interface MemoryExhibitProps {
  memories: MemoryItem[];
  initialIndex?: number;
  onToggleOffline: (memory: MemoryItem) => void;
  onAddNote: (memoryId: string, noteText: string) => void;
  onAppreciate: (memoryId: string) => void;
}

type ExhibitMode = 'book' | 'frame';

const frameSwapVariants = {
  enter: (direction: number) => ({
    x: direction > 0 ? 110 : -110,
    rotateY: direction > 0 ? 22 : -22,
    rotateZ: direction > 0 ? 2.5 : -2.5,
    opacity: 0,
    scale: 0.92,
  }),
  center: {
    x: 0,
    rotateY: 0,
    rotateZ: 0,
    opacity: 1,
    scale: 1,
  },
  exit: (direction: number) => ({
    x: direction > 0 ? -110 : 110,
    rotateY: direction > 0 ? -22 : 22,
    rotateZ: direction > 0 ? -2.5 : 2.5,
    opacity: 0,
    scale: 0.92,
  }),
};

export const MemoryExhibit: React.FC<MemoryExhibitProps> = ({
  memories,
  initialIndex = 0,
  onToggleOffline,
  onAddNote,
  onAppreciate,
}) => {
  const reducedMotion = useWorldStore((s) => s.reducedMotion);
  const [mode, setMode] = React.useState<ExhibitMode>('book');
  const [index, setIndex] = React.useState(initialIndex);
  const [direction, setDirection] = React.useState(1);
  const [flipState, setFlipState] = React.useState<{
    fromIndex: number;
    toIndex: number;
    direction: 1 | -1;
    key: number;
  } | null>(null);
  const [frameFlipped, setFrameFlipped] = React.useState(false);
  const [playingVoice, setPlayingVoice] = React.useState(false);
  const [noteDraft, setNoteDraft] = React.useState('');

  // Interactive 3D tilt for the Gallery Frame
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const tiltX = useSpring(useTransform(pointerY, [-0.5, 0.5], [7, -7]), {
    stiffness: 220,
    damping: 22,
  });
  const tiltY = useSpring(useTransform(pointerX, [-0.5, 0.5], [-8, 8]), {
    stiffness: 220,
    damping: 22,
  });

  React.useEffect(() => {
    setIndex(initialIndex);
    setFlipState(null);
    setFrameFlipped(false);
    setPlayingVoice(false);
  }, [memories.length, initialIndex]);

  const current = memories[index] ?? memories[0];
  if (!current) return null;

  const isDesktopBook = () =>
    typeof window !== 'undefined' && window.innerWidth >= 768 && mode === 'book' && !reducedMotion;

  const goNext = () => {
    if (memories.length <= 1 || flipState) return;
    const nextIdx = (index + 1) % memories.length;
    setDirection(1);
    setFrameFlipped(false);
    setPlayingVoice(false);
    if (isDesktopBook()) {
      setFlipState({ fromIndex: index, toIndex: nextIdx, direction: 1, key: Date.now() });
    } else {
      setIndex(nextIdx);
    }
  };

  const goPrev = () => {
    if (memories.length <= 1 || flipState) return;
    const prevIdx = (index - 1 + memories.length) % memories.length;
    setDirection(-1);
    setFrameFlipped(false);
    setPlayingVoice(false);
    if (isDesktopBook()) {
      setFlipState({ fromIndex: index, toIndex: prevIdx, direction: -1, key: Date.now() });
    } else {
      setIndex(prevIdx);
    }
  };

  const completeFlip = () => {
    if (!flipState) return;
    setIndex(flipState.toIndex);
    setFlipState(null);
  };

  const handleNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteDraft.trim()) return;
    onAddNote(current.id, noteDraft.trim());
    setNoteDraft('');
  };

  const handleFramePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    pointerX.set((e.clientX - rect.left) / rect.width - 0.5);
    pointerY.set((e.clientY - rect.top) / rect.height - 0.5);
  };

  const handleFramePointerLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  return (
    <MotionConfig reducedMotion={reducedMotion ? "always" : "user"}>
      <div className="mt-4 flex flex-col items-center">
        {/* Mode Switcher: Open Book vs Gallery Frame */}
        <div className="memory-mode-controls mb-5 flex flex-wrap items-center justify-center gap-3">
          <div
            role="group"
            aria-label="Exhibit display mode"
            className="inline-flex rounded-full border border-white/20 bg-black/40 p-1 backdrop-blur-md"
          >
            <button
              type="button"
              onClick={() => {
                setMode('book');
                setFrameFlipped(false);
              }}
              className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition ${
                mode === 'book'
                  ? 'bg-[var(--room-accent)] text-[#1E1714] shadow'
                  : 'text-[var(--room-paper)] hover:text-white'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Open Book
            </button>
            <button
              type="button"
              onClick={() => setMode('frame')}
              className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition ${
                mode === 'frame'
                  ? 'bg-[var(--room-accent)] text-[#1E1714] shadow'
                  : 'text-[var(--room-paper)] hover:text-white'
              }`}
            >
              <Frame className="h-3.5 w-3.5" />
              Gallery Frame
            </button>
          </div>

          <span className="rounded-full border border-white/15 bg-black/35 px-3 py-1.5 font-mono-meta text-xs text-[var(--room-muted)]">
            <span className="hidden md:inline">Memory </span>{index + 1} / {memories.length}
          </span>
        </div>

        {/* ================================================================
            MODE 1: REAL 3D SPINE-HINGED OPEN HEIRLOOM BOOK
            ================================================================ */}
        {mode === 'book' ? (
<>
<div className="heirloom-book relative hidden w-full max-w-4xl md:block" style={{ perspective: '2200px' }}>
            <div
              className="rounded-[22px] border-2 border-[#5D3F29] bg-gradient-to-br from-[#4D3321] via-[#3A2517] to-[#291A10] p-2.5 shadow-[12px_30px_65px_rgba(0,0,0,0.62)] sm:p-4"
              style={{
                transform: 'rotateX(7deg) rotateY(-4deg) rotateZ(-0.6deg)',
                transformStyle: 'preserve-3d',
              }}
            >
              {(() => {
                const leftItem =
                  flipState && flipState.direction === -1
                    ? memories[flipState.toIndex]
                    : current;
                const leftIdx =
                  flipState && flipState.direction === -1 ? flipState.toIndex : index;

                const rightItem =
                  flipState && flipState.direction === 1
                    ? memories[flipState.toIndex]
                    : current;
                const rightIdx =
                  flipState && flipState.direction === 1 ? flipState.toIndex : index;

                const renderLeftPage = (item: MemoryItem, pageIdx: number, interactive = true) => (
                  <div className="relative flex h-full flex-col justify-between border-b border-[#CBB89D]/50 bg-[#F4E9D2] p-5 sm:p-7 md:border-b-0 md:border-r md:border-[#CBB89D]/60">
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-semibold tracking-wider text-[#80654C] uppercase">
                        <span>{item.dateLabel}</span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" />
                          {item.location}
                        </span>
                      </div>

                      {item.coverImageUrl ? (
                        <figure className="scrapbook-photo mt-4 rounded-[10px] border-[6px] border-[#FFFDF8] bg-[#FFFDF8] p-1 shadow-[0_10px_24px_rgba(40,26,14,0.22)]">
                          <img
                            src={item.coverImageUrl}
                            alt={item.title}
                            loading="lazy"
                            decoding="async"
                            className="aspect-[4/3] w-full rounded-[4px] object-cover"
                          />
                          <figcaption className="mt-2 px-1 pb-1 font-display text-xs italic text-[#5E4B3B]">
                            Captured by {item.authorName}
                          </figcaption>
                        </figure>
                      ) : (
                        <div className="mt-5 flex aspect-[4/3] flex-col items-center justify-center rounded-[12px] border border-[#C6AE8D] bg-[#EDE0C6] p-5 text-center shadow-inner">
                          <button
                            type="button"
                            disabled={!interactive}
                            onClick={() => interactive && setPlayingVoice((v) => !v)}
                            aria-label={playingVoice ? 'Pause voice story' : 'Play voice story'}
                            className="flex h-16 w-16 cursor-pointer items-center justify-center rounded-full bg-[#7A3F23] text-[#FFFDF9] shadow-lg transition hover:scale-105"
                          >
                            {playingVoice ? (
                              <Pause className="h-7 w-7" />
                            ) : (
                              <Play className="ml-1 h-7 w-7" />
                            )}
                          </button>
                          <p className="mt-3 flex items-center gap-1.5 font-display text-base font-medium text-[#2A211B]">
                            <Mic className="h-4 w-4 text-[#7A3F23]" />
                            {playingVoice ? 'Playing Voice Memory…' : 'Listen to Spoken Memory'}
                          </p>
                          {item.voiceTranscriptPreview && (
                            <p className="mt-2 max-w-xs text-xs italic leading-relaxed text-[#5E4B3B]">
                              {item.voiceTranscriptPreview}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="mt-5 flex items-center justify-between text-xs text-[#78614A]">
                      <span>Page {pageIdx * 2 + 1}</span>
                      <button
                        type="button"
                        disabled={!interactive}
                        onClick={() => interactive && onToggleOffline(item)}
                        className="inline-flex cursor-pointer items-center gap-1 font-medium text-[#6B4326] hover:underline"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {item.savedForOffline ? 'Saved in Album' : 'Save Offline'}
                      </button>
                    </div>
                  </div>
                );

                const renderRightPage = (item: MemoryItem, pageIdx: number, interactive = true) => (
                  <div className="relative flex h-full min-h-0 flex-col justify-between bg-[#F9F2E2] p-5 sm:p-7">
                    <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                      <h2 className="font-display text-2xl font-medium leading-snug text-[#231912] sm:text-3xl">
                        {item.title}
                      </h2>

                      <p className="mt-4 text-[15px] leading-relaxed text-[#3D3026]">
                        {item.story}
                      </p>

                      <div className="mt-5 border-t border-[#D6C4AA] pt-4">
                        <p className="text-[11px] font-semibold tracking-wider text-[#7A614B] uppercase">
                          Margin Notes ({item.notes.length})
                        </p>
                        <div className="mt-2 max-h-24 space-y-2 overflow-y-auto pr-1">
                          {item.notes.length === 0 ? (
                            <p className="text-xs italic text-[#8A7460]">
                              Leave the first note on this page…
                            </p>
                          ) : (
                            item.notes.map((n) => (
                              <div
                                key={n.id}
                                className="rounded-[8px] bg-[#EFE3CA]/70 px-3 py-2 text-xs text-[#2E231B]"
                              >
                                <span className="font-semibold">{n.authorName}: </span>
                                <span>{n.text}</span>
                              </div>
                            ))
                          )}
                        </div>

                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (interactive) handleNoteSubmit(e);
                          }}
                          className="mt-3 flex gap-2"
                        >
                          <input
                            type="text"
                            disabled={!interactive}
                            value={interactive ? noteDraft : ''}
                            onChange={(e) => interactive && setNoteDraft(e.target.value)}
                            placeholder="Write a margin note…"
                            className="min-h-9 flex-1 rounded-full border border-[#C6AE8D] bg-white/80 px-3 text-xs text-[#2A211B] placeholder:text-[#8A7460]"
                          />
                          <button
                            type="submit"
                            disabled={!interactive}
                            aria-label="Add note"
                            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#5C3A21] text-white hover:bg-[#462B18]"
                          >
                            <Send className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      </div>
                    </div>

                    <div className="mt-5 flex items-center justify-between border-t border-[#D6C4AA]/70 pt-3 text-xs text-[#78614A]">
                      <button
                        type="button"
                        disabled={!interactive}
                        onClick={() => interactive && onAppreciate(item.id)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#EFE3CA] px-3 py-1.5 font-medium text-[#7A3F23] transition hover:bg-[#E5D3B0]"
                      >
                        <Heart className="h-3.5 w-3.5 fill-current" />
                        {item.reactionsCount}
                      </button>

                      <span>Page {pageIdx * 2 + 2}</span>
                    </div>

                    {/* Interactive Page-Curl Corner */}
                    {memories.length > 1 && interactive && (
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.2 }}
                        onClick={goNext}
                        title="Turn to next page"
                        aria-label="Turn to next page"
                        className="absolute bottom-0 right-0 hidden h-11 w-11 origin-bottom-right cursor-pointer rounded-tl-2xl bg-gradient-to-tl from-[#CBB28D] via-[#E9DBC0] to-transparent shadow-[-3px_-3px_8px_rgba(0,0,0,0.08)] md:block"
                      />
                    )}
                  </div>
                );

                return (
                  <div
                    className="relative grid grid-cols-1 rounded-[14px] bg-[#F7EEDB] text-[#2A211B] shadow-inner md:h-[510px] md:grid-cols-2"
                    style={{ transformStyle: 'preserve-3d' }}
                  >
                    {/* Center Book Spine Shadow */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-1/2 z-10 hidden w-8 -translate-x-1/2 bg-gradient-to-r from-black/0 via-black/22 to-black/0 md:block"
                    />

                    {/* Stationary Left & Right Pages angled subtly into the spine */}
                    <div
                      className="min-w-0 overflow-hidden rounded-t-[14px] md:rounded-l-[14px] md:rounded-tr-none"
                      style={{
                        transform: 'rotateY(3.5deg)',
                        transformOrigin: 'right center',
                      }}
                    >
                      {renderLeftPage(leftItem, leftIdx, !flipState)}
                    </div>
                    <div
                      className="min-w-0 overflow-hidden rounded-b-[14px] md:rounded-r-[14px] md:rounded-bl-none"
                      style={{
                        transform: 'rotateY(-3.5deg)',
                        transformOrigin: 'left center',
                      }}
                    >
                      {renderRightPage(rightItem, rightIdx, !flipState)}
                    </div>

                    {/* Real 3D Double-Sided Turning Leaf (Desktop/Tablet) */}
                    {flipState && (
                      <motion.div
                        key={flipState.key}
                        initial={{ rotateY: 0 }}
                        animate={{
                          rotateY: flipState.direction === 1 ? -180 : 180,
                        }}
                        transition={{
                          duration: 0.72,
                          ease: [0.42, 0.08, 0.22, 1],
                        }}
                        onAnimationComplete={completeFlip}
                        style={{
                          transformStyle: 'preserve-3d',
                          transformOrigin:
                            flipState.direction === 1 ? 'left center' : 'right center',
                          left: flipState.direction === 1 ? '50%' : '0%',
                        }}
                        className="pointer-events-none absolute inset-y-0 z-30 hidden w-1/2 md:block"
                      >
                        {/* Front Face of Turning Leaf */}
                        <div
                          style={{ backfaceVisibility: 'hidden' }}
                          className={`absolute inset-0 overflow-hidden shadow-[0_12px_32px_rgba(20,12,6,0.28)] ${
                            flipState.direction === 1 ? 'rounded-r-[14px]' : 'rounded-l-[14px]'
                          }`}
                        >
                          {flipState.direction === 1
                            ? renderRightPage(memories[flipState.fromIndex], flipState.fromIndex, false)
                            : renderLeftPage(memories[flipState.fromIndex], flipState.fromIndex, false)}
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/10 via-transparent to-black/5" />
                        </div>

                        {/* Back Face of Turning Leaf */}
                        <div
                          style={{
                            backfaceVisibility: 'hidden',
                            transform: 'rotateY(180deg)',
                          }}
                          className={`absolute inset-0 overflow-hidden shadow-[0_12px_32px_rgba(20,12,6,0.28)] ${
                            flipState.direction === 1 ? 'rounded-l-[14px]' : 'rounded-r-[14px]'
                          }`}
                        >
                          {flipState.direction === 1
                            ? renderLeftPage(memories[flipState.toIndex], flipState.toIndex, false)
                            : renderRightPage(memories[flipState.toIndex], flipState.toIndex, false)}
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-black/12 via-transparent to-black/5" />
                        </div>
                      </motion.div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
          <div className="mobile-memory-sheet">
            <div className="mobile-memory-meta">
              <span>{current.dateLabel}</span>
              <span><MapPin size={13} /> {current.location}</span>
            </div>
            <div className="mobile-memory-scroll" key={current.id}>
              {current.coverImageUrl ? (
                <figure className="mobile-memory-photo">
                  <img src={current.coverImageUrl} alt={current.title} loading="lazy" decoding="async" />
                  <figcaption>Captured by {current.authorName}</figcaption>
                </figure>
              ) : (
                <div className="mobile-memory-voice">
                  <button type="button" onClick={() => setPlayingVoice(v => !v)} aria-label={playingVoice ? 'Pause voice story' : 'Play voice story'}>
                    {playingVoice ? <Pause size={22} /> : <Play size={22} />}
                  </button>
                  <span>{playingVoice ? 'Playing voice memory…' : 'Listen to spoken memory'}</span>
                  {current.voiceTranscriptPreview && <small>{current.voiceTranscriptPreview}</small>}
                </div>
              )}
              <h2>{current.title}</h2>
              <p className="mobile-memory-story">{current.story}</p>
              <div className="mobile-memory-notes">
                <p>Margin notes ({current.notes.length})</p>
                {current.notes.map(n => <div key={n.id}><strong>{n.authorName}: </strong>{n.text}</div>)}
                <form onSubmit={handleNoteSubmit}>
                  <input value={noteDraft} onChange={e => setNoteDraft(e.target.value)} placeholder="Write a margin note…" aria-label="Write a margin note" />
                  <button type="submit" aria-label="Add note"><Send size={16} /></button>
                </form>
              </div>
            </div>
            <div className="mobile-memory-actions">
              <button type="button" onClick={() => onAppreciate(current.id)} aria-label="Appreciate memory"><Heart size={15} /> {current.reactionsCount}</button>
              <button type="button" onClick={() => onToggleOffline(current)}><Download size={15} /> {current.savedForOffline ? 'Saved in Album' : 'Save Offline'}</button>
            </div>
          </div>
</>
) : (
          /* ================================================================
             MODE 2: 3D TILTING & 180° FLIPPABLE GALLERY PHOTO FRAME
             ================================================================ */
          <div className="flex w-full max-w-2xl flex-col items-center" style={{ perspective: '1600px' }}>
            {/* Hanging Brass Wire */}
            <div className="relative h-8 w-40">
              <svg viewBox="0 0 160 32" className="h-full w-full" aria-hidden="true">
                <circle cx="80" cy="4" r="3" fill="#E6B673" />
                <line x1="80" y1="4" x2="12" y2="32" stroke="#D5A664" strokeWidth="1.5" />
                <line x1="80" y1="4" x2="148" y2="32" stroke="#D5A664" strokeWidth="1.5" />
              </svg>
            </div>

            <AnimatePresence mode="wait" custom={direction}>
              <motion.div
                key={current.id}
                custom={direction}
                variants={frameSwapVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ type: 'spring', stiffness: 180, damping: 21 }}
                onPointerMove={handleFramePointerMove}
                onPointerLeave={handleFramePointerLeave}
                style={{
                  rotateX: tiltX,
                  rotateY: tiltY,
                  transformStyle: 'preserve-3d',
                }}
                className="w-full"
              >
                {/* 180° Flippable Frame Container */}
                <motion.div
                  animate={{ rotateY: frameFlipped ? 180 : 0 }}
                  transition={{ type: 'spring', stiffness: 140, damping: 18 }}
                  style={{ transformStyle: 'preserve-3d' }}
                  className="relative w-full"
                >
                  {/* FRONT OF FRAME */}
                  <div
                    style={{ backfaceVisibility: 'hidden' }}
                    className="w-full rounded-[18px] border-[10px] border-[#5D3C24] bg-[#452B19] p-3 shadow-[0_26px_60px_rgba(0,0,0,0.6),inset_0_0_0_2px_#C69858]"
                  >
                    <div className="rounded-[8px] bg-[#F5ECD9] p-4 text-[#2A211B] shadow-inner sm:p-6">
                      {current.coverImageUrl ? (
                        <img
                          src={current.coverImageUrl}
                          alt={current.title}
                          loading="lazy"
                          decoding="async"
                          className="aspect-[16/10] w-full rounded-[4px] object-cover shadow-md"
                        />
                      ) : (
                        <div className="flex aspect-[16/10] flex-col items-center justify-center rounded-[4px] bg-[#EAE0C8] p-6 text-center">
                          <button
                            type="button"
                            onClick={() => setPlayingVoice((v) => !v)}
                            className="flex h-16 w-16 cursor-pointer items-center justify-center rounded-full bg-[#7A3F23] text-white shadow-lg"
                          >
                            {playingVoice ? (
                              <Pause className="h-7 w-7" />
                            ) : (
                              <Play className="ml-1 h-7 w-7" />
                            )}
                          </button>
                          <p className="mt-3 font-display text-lg">
                            {playingVoice ? 'Playing Voice Story…' : 'Voice Memory Portrait'}
                          </p>
                          <p className="mt-1 max-w-md text-xs italic text-[#5E4B3B]">
                            {current.voiceTranscriptPreview}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* BACK OF FRAME (Revealed on 180° 3D Flip) */}
                  <div
                    style={{
                      backfaceVisibility: 'hidden',
                      transform: 'rotateY(180deg)',
                    }}
                    className="absolute inset-0 w-full rounded-[18px] border-[10px] border-[#4A2E1A] bg-[#362113] p-3 shadow-[0_26px_60px_rgba(0,0,0,0.6)]"
                  >
                    <div className="flex h-full flex-col justify-between overflow-y-auto rounded-[8px] bg-[#FAF4E6] p-6 text-[#2A211B]">
                      <div>
                        <p className="text-xs font-semibold tracking-wider text-[#8A4F24] uppercase">
                          Handwritten on Back of Frame · {current.dateLabel}
                        </p>
                        <h3 className="font-display mt-2 text-2xl font-medium text-[#241A13]">
                          {current.title}
                        </h3>
                        <p className="mt-3 text-sm leading-relaxed text-[#3D3026]">
                          {current.story}
                        </p>
                      </div>
                      <div className="mt-4 flex items-center justify-between border-t border-[#D4C3A8] pt-3 text-xs text-[#6B5847]">
                        <span>
                          {current.location} · Shared by {current.authorName}
                        </span>
                        <button
                          type="button"
                          onClick={() => onAppreciate(current.id)}
                          className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[#8A4F24]"
                        >
                          <Heart className="h-3.5 w-3.5 fill-current" />
                          {current.reactionsCount}
                        </button>
                      </div>
                    </div>
                  </div>
                </motion.div>
              </motion.div>
            </AnimatePresence>

            {/* Brass Museum Plaque */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3 rounded-[var(--radius-md)] border border-[#D5A664]/45 bg-gradient-to-b from-[#422D1D] to-[#2B1C12] px-5 py-2.5 text-center shadow-lg">
              <div>
                <p className="font-display text-sm font-medium text-[#FFE6C2]">{current.title}</p>
                <p className="text-[11px] text-[#E6D9CA]/80">
                  {current.dateLabel} · {current.location}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFrameFlipped((f) => !f)}
                className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[#F3B670]/45 bg-[#E69D52]/20 px-3 text-xs font-medium text-[#FFE6C2] hover:bg-[#E69D52]/35"
              >
                <RotateCw className="h-3.5 w-3.5" />
                {frameFlipped ? 'Flip to Photo' : 'Flip Frame for Story'}
              </button>
            </div>
          </div>
        )}

        {/* Playful Previous / Next Controls */}
        {memories.length > 1 && (
          <div className="memory-page-controls mt-5 flex items-center gap-4">
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={goPrev}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-white/20 bg-black/40 px-4 text-xs font-medium text-[#FFF8EE] backdrop-blur-md transition hover:bg-black/60"
            >
              <ChevronLeft className="h-4 w-4" />
              {mode === 'book' ? 'Previous Page' : 'Previous Frame'}
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={goNext}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--room-accent)] px-4 text-xs font-semibold text-[#1E1714] shadow transition hover:bg-[var(--room-paper)]"
            >
              {mode === 'book' ? 'Turn Page' : 'Next Frame'}
              <ChevronRight className="h-4 w-4" />
            </motion.button>
          </div>
        )}
      </div>
    </MotionConfig>
  );
};

