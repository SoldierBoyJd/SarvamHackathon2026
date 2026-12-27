import { useFamilyHome } from '@/features/families/FamilyGate';
import { RoomIntro } from '@/components/scene/RoomIntro';
import { ParticleSlot } from '@/components/scene/ParticleScene';
import React from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Mic,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { familyService, publishEntry, respond } from '@/services/familyService';
import { Button } from '@/components/ui/Button';
import { CardGridSkeleton } from '@/components/feedback/Skeleton';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useToastStore } from '@/components/feedback/Toast';

import type { MemoryCategory, MemoryItem } from '@/types/domain';

const MemoryExhibit = React.lazy(() => import('./MemoryExhibit').then(m => ({ default: m.MemoryExhibit })));

const CATEGORIES: Array<{ id: MemoryCategory; label: string }> = [
  { id: 'all', label: 'All Archive' },
  { id: 'milestones', label: 'Milestones' },
  { id: 'voice_stories', label: 'Voice Stories' },
  { id: 'recipes', label: 'Family Recipes' },
  { id: 'travel', label: 'Journeys' },
];

const YEAR_META: Record<number, { subtitle: string }> = {
  2026: { subtitle: 'This Year' },
  2025: { subtitle: 'Trips & Celebrations' },
  2019: { subtitle: 'Family Trip' },
  2015: { subtitle: 'Our Home' },
};

export const MemoriesPage: React.FC = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const {key} = useLocation();
  const memoryId = params.get('memory');
  const openAlbum = Boolean(memoryId) || params.get('album') === 'all';
  const { pushToast } = useToastStore();
  const queries = useQueryClient();
  const home = useFamilyHome();
  const self = home?.user.id ?? 'member-aarav';
  const { data: initialMemories = [], isLoading: loadingMemories } = useQuery({
    queryKey: ['memories'],
    queryFn: familyService.getMemories,
  });

  const memories = initialMemories;
  const setMemories = (update: (items: MemoryItem[]) => MemoryItem[]) =>
    queries.setQueryData<MemoryItem[]>(['memories'], current => update(current ?? []));
  const [category, setCategory] = React.useState<MemoryCategory>('all');
  const [selectedYear, setSelectedYear] = React.useState<number | null>(openAlbum ? 0 : null);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [search, setSearch] = React.useState('');
  const [createOpen, setCreateOpen] = React.useState(false);

  // Create form state
  const [newTitle, setNewTitle] = React.useState('');
  const [newLocation, setNewLocation] = React.useState('Pune, India');
  const [newCategory, setNewCategory] =
    React.useState<Exclude<MemoryCategory, 'all'>>('milestones');
  const [newStory, setNewStory] = React.useState('');

  // Apply deep links from search without clearing notes or newly added memories.
  React.useEffect(() => {
    setSelectedYear(openAlbum ? 0 : null);
    setCategory('all');
    setSearch('');
    setSearchOpen(false);
  }, [openAlbum, key]);

  const isGalleryView = selectedYear === null && !search.trim();
  const toolbar = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (isGalleryView || !toolbar.current || !window.matchMedia('(max-width: 767px)').matches) return;
    toolbar.current.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [isGalleryView, key]);

  const yearBuckets = React.useMemo(() => {
    const map = new Map<number, { year: number; count: number; cover?: string; label: string }>();
    for (const m of memories) {
      const existing = map.get(m.year);
      if (existing) {
        existing.count += 1;
        if (!existing.cover && m.coverImageUrl) existing.cover = m.coverImageUrl;
      } else {
        const meta = YEAR_META[m.year];
        map.set(m.year, {
          year: m.year,
          count: 1,
          cover: m.coverImageUrl,
          label: meta?.subtitle ?? 'Family Stories',
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.year - a.year);
  }, [memories]);

  const debouncedSearch = useDebouncedValue(search, 200);
  const filtered = React.useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return memories.filter((m) => {
      const catOk = category === 'all' || m.category === category;
      const yearOk = selectedYear === null || selectedYear === 0 || m.year === selectedYear;
      const searchOk =
        !q ||
        m.title.toLowerCase().includes(q) ||
        m.story.toLowerCase().includes(q) ||
        m.location.toLowerCase().includes(q) ||
        String(m.year).includes(q);
      return catOk && yearOk && searchOk;
    });
  }, [memories, category, selectedYear, debouncedSearch]);

  const toggleOfflineSave = async (memory: MemoryItem) => {
    const updated: MemoryItem = { ...memory, savedForOffline: !memory.savedForOffline };
    setMemories((prev) => prev.map((m) => (m.id === memory.id ? updated : m)));
    try { await familyService.saveMemoryOffline(updated); }
    catch {
      setMemories(prev => prev.map(m => m.id === memory.id ? memory : m));
      pushToast('Could not update the offline copy.', 'warning');
      return;
    }
    pushToast(
      updated.savedForOffline
        ? `“${memory.title}” saved for offline reading.`
        : `Removed offline copy of “${memory.title}”.`,
      'success',
    );
  };

  const handleAddNote = async (memoryId: string, noteText: string) => {
    if (home) {
      try { await respond('memories', memoryId, { text: noteText }); }
      catch { pushToast('Could not save the note.', 'warning'); return; }
    }
    setMemories((prev) =>
      prev.map((m) =>
        m.id === memoryId
          ? {
              ...m,
              notes: [
                ...m.notes,
                {
                  id: `note-${Date.now()}`,
                  authorName: home?.user.name || (home ? 'You' : 'Aarav'),
                  text: noteText,
                  createdAt: 'Just now',
                },
              ],
            }
          : m,
      ),
    );
    pushToast('Margin note written into the family album.', 'success');
  };

  const handleAppreciate = async (memoryId: string) => {
    if (home) {
      try { await respond('memories', memoryId, { text: '' }); }
      catch { pushToast('Could not send appreciation.', 'warning'); return; }
    }
    setMemories((prev) =>
      prev.map((m) =>
        m.id === memoryId ? { ...m, reactionsCount: m.reactionsCount + 1 } : m,
      ),
    );
    pushToast('Sent appreciation to this memory.', 'success');
  };

  const handleCreateMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newStory.trim()) return;
    const item: MemoryItem = {
      id: `mem-${Date.now()}`,
      title: newTitle.trim(),
      story: newStory.trim(),
      category: newCategory,
      dateLabel: new Date().toISOString().slice(0, 10),
      year: new Date().getUTCFullYear(),
      location: newLocation.trim() || 'Home',
      authorId: self,
      authorName: home?.user.name || (home ? 'You' : 'Aarav'),
      featuredMemberIds: [self],
      mediaType: newCategory === 'voice_stories' ? 'voice_story' : 'single_photo',
      coverImageUrl:
        home || newCategory === 'voice_stories'
          ? undefined
          : 'https://images.unsplash.com/photo-1511895426328-dc8714191300?auto=format&fit=crop&w=1000&q=80',
      savedForOffline: !home,
      reactionsCount: 0,
      notes: [],
    };
    try {
      if (home) {
        const { title, story, location } = item;
        item.id = (await publishEntry('memories', item.category, item.dateLabel, { title, story, location })).id;
      } else await familyService.saveMemoryOffline(item);
    } catch { pushToast('Could not save this memory. Your draft is still here.', 'warning'); return; }
    setMemories((prev) => [item, ...prev]);
    setCreateOpen(false);
    setSelectedYear(item.year);
    setCategory('all');
    setSearch('');
    setNewTitle('');
    setNewStory('');
    pushToast('Memory preserved in Our Family Museum.', 'success');
  };

  return (
    <div className="memories-room animate-calm-enter mx-auto max-w-6xl px-4 pb-8 sm:px-8 lg:px-10">
      <div className="relative min-h-[calc(100dvh-7rem)] text-[var(--room-text)]">
        {/* Top Museum Navigation Bar */}
        <div ref={toolbar} className="memory-toolbar flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (!isGalleryView) {
                if (openAlbum) navigate('/memories', { replace: true });
                setSelectedYear(null);
                setSearch('');
                setCategory('all');
              } else {
                navigate('/');
              }
            }}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full px-2 text-sm font-medium text-[var(--room-text)] transition hover:bg-white/10"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 backdrop-blur-sm">
              <ArrowLeft className="h-4 w-4" />
            </span>
            <span>
              {isGalleryView
                ? 'Memories'
                : selectedYear === 0
                  ? <>Full album<span className="hidden md:inline"> · All years</span></>
                  : `All Years · ${selectedYear ?? 'Search'}`}
            </span>
          </button>

          {!isGalleryView && <ParticleSlot className="album-particles" />}
          <div className="flex items-center gap-2.5">
            {searchOpen || search ? (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--room-muted)]/75" />
                <input
                  type="search"
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search stories, years…"
                  aria-label="Search memories"
                  className="min-h-10 w-48 rounded-full border border-white/25 bg-black/40 pl-9 pr-8 text-sm text-[var(--room-text)] placeholder:text-[var(--room-muted)]/60 backdrop-blur-md sm:w-64"
                />
                <button
                  type="button"
                  aria-label="Close search"
                  onClick={() => {
                    setSearch('');
                    setSearchOpen(false);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--room-muted)]/75 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                aria-label="Search memories"
                onClick={() => setSearchOpen(true)}
                className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-black/30 text-[var(--room-text)] backdrop-blur-sm hover:bg-black/45"
              >
                <Search className="h-4 w-4" />
              </button>
            )}

            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="h-4 w-4" />}
              onClick={() => setCreateOpen(true)}
            >
              <span className="hidden md:inline">Preserve a Memory</span>
              <span className="md:hidden">Add</span>
            </Button>
          </div>
        </div>

        {/* STAGE 1: Full-Bleed "Our Family Museum" Overview */}
        {isGalleryView ? (
          <div className="museum-overview">
            <RoomIntro caption="The family album" title={<><em>Our Family</em> Museum</>}
              description="A collection of our stories, journeys and moments.">
              <button type="button" onClick={() => setSelectedYear(0)} className="glass-link">
                <BookOpen size={16} /> Open Family Album
              </button>
            </RoomIntro>

            <div className="year-stack">
              {loadingMemories && memories.length === 0 ? (
                <CardGridSkeleton count={3} />
              ) : yearBuckets.length === 0 ? (
                <EmptyState
                  icon={<BookOpen size={22} />}
                  title="No memories yet"
                  description="Add your first family story or photograph to start the album."
                />
              ) : yearBuckets.map((bucket) => (
                <button
                  key={bucket.year}
                  type="button"
                  onClick={() => setSelectedYear(bucket.year)}
                  className="group flex w-full cursor-pointer items-center gap-4 rounded-[var(--radius-lg)] border border-[var(--room-text)]/65 bg-[var(--room-paper)]/92 p-3 text-left text-[var(--room-ink)] shadow-[0_10px_28px_rgba(12,8,6,0.34)] backdrop-blur-md transition duration-200 hover:-translate-y-0.5 hover:bg-[var(--room-paper)]"
                >
                  {bucket.cover ? (
                    <img
                      src={bucket.cover}
                      alt={`${bucket.year}`}
                      loading="lazy"
                      decoding="async"
                      className="h-16 w-16 shrink-0 rounded-[var(--radius-md)] object-cover shadow-xs"
                    />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-terracotta)]/15">
                      <Mic className="h-6 w-6 text-[var(--accent-terracotta)]" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="font-display text-xl font-semibold leading-tight text-[var(--room-ink)]">
                      {bucket.year}
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-[var(--room-ink)]">{bucket.label}</p>
                    <p className="text-xs text-[var(--room-ink)]">{bucket.count} {bucket.count === 1 ? 'memory' : 'memories'}</p>
                  </div>

                  <ChevronRight className="mr-1 h-5 w-5 shrink-0 text-[var(--room-ink)] transition-transform group-hover:translate-x-0.5" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          /* STAGE 2: Interactive Open Book / Gallery Frame Exhibit */
          <div className="mt-4">
            <div className="mobile-memory-filters md:hidden">
              <select aria-label="Memory year" value={selectedYear ?? 0}
                onChange={e => setSelectedYear(Number(e.target.value))}>
                <option value={0}>All years</option>
                {yearBuckets.map(b => <option key={b.year} value={b.year}>{b.year}</option>)}
              </select>
              <select aria-label="Memory category" value={category}
                onChange={e => setCategory(e.target.value as MemoryCategory)}>
                {CATEGORIES.map(cat => <option key={cat.id} value={cat.id}>{cat.label}</option>)}
              </select>
            </div>
            <div className="memory-filters hidden md:flex flex-wrap items-center justify-between gap-3">
              <div className="memory-year-filters flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedYear(0)}
                  className={`min-h-8 cursor-pointer rounded-full px-3 text-xs font-semibold transition ${
                    selectedYear === 0
                      ? 'bg-[var(--room-paper)] text-[var(--room-ink)]'
                      : 'border border-white/20 bg-black/35 text-[var(--room-text)] hover:bg-black/50'
                  }`}
                >
                  All Years
                </button>
                {yearBuckets.map((b) => (
                  <button
                    key={b.year}
                    type="button"
                    onClick={() => setSelectedYear(b.year)}
                    className={`min-h-8 cursor-pointer rounded-full px-3 text-xs font-semibold transition ${
                      selectedYear === b.year
                        ? 'bg-[var(--room-paper)] text-[var(--room-ink)]'
                        : 'border border-white/20 bg-black/35 text-[var(--room-text)] hover:bg-black/50'
                    }`}
                  >
                    {b.year}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Memory categories">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={category === cat.id}
                    onClick={() => setCategory(cat.id)}
                    className={`min-h-8 cursor-pointer rounded-full px-3 text-xs font-medium transition-colors ${
                      category === cat.id
                        ? 'bg-[var(--room-accent)] text-[var(--room-ink)]'
                        : 'border border-white/18 bg-black/35 text-[var(--room-text)] hover:bg-black/50'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="mt-12 rounded-[var(--radius-lg)] border border-dashed border-white/25 bg-black/35 p-12 text-center backdrop-blur-md">
                <BookOpen className="mx-auto h-8 w-8 text-[var(--room-accent)]" />
                <p className="font-display mt-3 text-xl text-[var(--room-text)]">No matching memories</p>
                <p className="mt-1 text-sm text-[var(--room-muted)]/80">
                  Try another year or category, or preserve a new family story.
                </p>
              </div>
            ) : (
              <React.Suspense fallback={<p role="status">Opening the album…</p>}>
              <MemoryExhibit key={key}
                memories={filtered}
                initialIndex={Math.max(0, filtered.findIndex(memory => memory.id === memoryId))}
                onToggleOffline={toggleOfflineSave}
                onAddNote={handleAddNote}
                onAppreciate={handleAppreciate}
              />
              </React.Suspense>
            )}
          </div>
        )}
      </div>

      {/* Preserve a Memory Modal */}
      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Preserve a new memory"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-overlay)] p-4"
        >
          <form
            onSubmit={handleCreateMemory}
            className="w-full max-w-lg rounded-[var(--radius-lg)] bg-[var(--room-paper)] p-6 text-[#1E1B18] shadow-[var(--shadow-elevated)]"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-medium">Preserve a Memory</h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setCreateOpen(false)}
                className="rounded-full p-2 text-[#787067] hover:bg-[var(--room-muted)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="mem-title" className="block text-xs font-medium text-[#544D46]">
                  Title
                </label>
                <input
                  id="mem-title"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Diwali lanterns on the terrace"
                  className="mt-1 min-h-11 w-full rounded-[var(--radius-md)] border border-black/15 bg-white px-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="mem-cat" className="block text-xs font-medium text-[#544D46]">
                    Collection
                  </label>
                  <select
                    id="mem-cat"
                    value={newCategory}
                    onChange={(e) =>
                      setNewCategory(e.target.value as Exclude<MemoryCategory, 'all'>)
                    }
                    className="mt-1 min-h-11 w-full rounded-[var(--radius-md)] border border-black/15 bg-white px-3 text-sm"
                  >
                    <option value="milestones">Milestones</option>
                    <option value="voice_stories">Voice Stories</option>
                    <option value="recipes">Family Recipes</option>
                    <option value="travel">Journeys</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="mem-loc" className="block text-xs font-medium text-[#544D46]">
                    Location
                  </label>
                  <input
                    id="mem-loc"
                    value={newLocation}
                    onChange={(e) => setNewLocation(e.target.value)}
                    className="mt-1 min-h-11 w-full rounded-[var(--radius-md)] border border-black/15 bg-white px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="mem-story" className="block text-xs font-medium text-[#544D46]">
                  Story
                </label>
                <textarea
                  id="mem-story"
                  required
                  rows={4}
                  value={newStory}
                  onChange={(e) => setNewStory(e.target.value)}
                  placeholder="Write what happened, who was there, and why it matters…"
                  className="mt-1 w-full rounded-[var(--radius-md)] border border-black/15 bg-white p-3 text-sm"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Save to Archive
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
