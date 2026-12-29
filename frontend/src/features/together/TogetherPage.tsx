import { demoSelf } from '@/demo/accounts';
import { CalendarActions } from '@/components/CalendarActions';
import { useFamilyHome } from '@/features/families/FamilyGate';
import { RoomIntro } from '@/components/scene/RoomIntro';
import React from 'react';
import { useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarHeart, Check, MapPin, Plus, Cake, Sparkles, Users, X } from 'lucide-react';
import { familyService, daysUntil, publishEntry, respond } from '@/services/familyService';
import { Button } from '@/components/ui/Button';
import { useToastStore } from '@/components/feedback/Toast';
import type { TogetherEvent } from '@/types/domain';

export const TogetherPage: React.FC = () => {
  const { pushToast } = useToastStore();
  const queries = useQueryClient();
  const home = useFamilyHome();
  const self = home?.user.id ?? demoSelf.id;
  const { data: initialEvents = [] } = useQuery({
    queryKey: ['together-events'],
    queryFn: familyService.getTogetherEvents,
  });

  const events = initialEvents;
  const setEvents = (update: (items: TogetherEvent[]) => TogetherEvent[]) =>
    queries.setQueryData<TogetherEvent[]>(['together-events'], current => update(current ?? []));
  const plan = useLocation().state?.tradition;
  const [modalOpen, setModalOpen] = React.useState(!!plan);
  const [title, setTitle] = React.useState<string>(plan?.title ?? '');
  const [minutes, setMinutes] = React.useState(60);
  const [dateLabel, setDateLabel] = React.useState<string>(plan?.date ? plan.date + 'T12:00' : '');
  const [locationOrMode, setLocationOrMode] = React.useState<string>(plan?.place || 'Group Video Table');
  const [notes, setNotes] = React.useState('');

  const toggleRsvp = async (eventId: string) => {
    const event = events.find(item => item.id === eventId);
    if (!event) return;
    if (home) {
      try { await respond('events', eventId, { attending: !event.userRsvped }); }
      catch { pushToast('Could not update attendance.', 'warning'); return; }
    }
    setEvents((prev) =>
      prev.map((evt) => {
        if (evt.id !== eventId) return evt;
        const nextRsvp = !evt.userRsvped;
        return {
          ...evt,
          userRsvped: nextRsvp,
          rsvpMemberIds: nextRsvp
            ? [...evt.rsvpMemberIds, self]
            : evt.rsvpMemberIds.filter((id) => id !== self),
        };
      }),
    );
    pushToast('Updated your attendance.', 'success');
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !dateLabel.trim()) return;
    const newEvt: TogetherEvent = {
      id: `evt-${Date.now()}`,
      title: title.trim(),
      kind: 'gathering',
      dateIso: dateLabel.slice(0, 10),
      startsAt: new Date(dateLabel).toISOString(),
      minutes,
      dateLabel: new Date(dateLabel).toLocaleString(),
      daysAway: daysUntil(dateLabel),
      locationOrMode: locationOrMode.trim() || 'Family Video Call',
      notes: notes.trim() || 'Family gathering.',
      rsvpMemberIds: [self],
      userRsvped: true,
    };
    if (home) {
      try { newEvt.id = (await publishEntry('events', newEvt.kind, newEvt.dateIso, newEvt)).id; }
      catch { pushToast('Could not save the gathering. Your draft is still here.', 'warning'); return; }
    }
    setEvents((prev) => [newEvt, ...prev]);
    setModalOpen(false);
    setTitle('');
    setDateLabel('');
    setMinutes(60);
    setNotes('');
    pushToast('Added to the shared family calendar.', 'success');
  };

  return (
    <div className="animate-calm-enter mx-auto max-w-5xl px-4 py-4 sm:px-6 lg:px-10 lg:py-6">
      <RoomIntro caption="Shared family calendar" title={<em>Together</em>}
        description="Birthdays, anniversaries and Sunday tea calls across time zones.">
        <Button
          variant="primary"
          icon={<Plus className="h-4 w-4" />}
          data-room-action="plan" onClick={() => setModalOpen(true)}
        >
          Plan a Gathering
        </Button>
      </RoomIntro>

      <div data-room-action="events" tabIndex={-1} className="mt-8 space-y-5">
        {events.map((evt) => (
          <article
            key={evt.id}
            className="flex flex-col justify-between gap-5 rounded-[var(--radius-lg)] border border-[var(--room-muted)]/20 bg-[var(--room-panel)]/76 p-5 text-[var(--room-text)] shadow-[var(--shadow-elevated)] backdrop-blur-md sm:flex-row sm:items-center sm:p-6"
          >
            <div className="flex items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-[var(--radius-md)] bg-[var(--room-accent)]/20 text-center">
                {evt.kind === 'birthday' ? (
                  <Cake className="h-5 w-5 text-[var(--room-accent)]" />
                ) : evt.kind === 'anniversary' ? (
                  <Sparkles className="h-5 w-5 text-[var(--room-accent)]" />
                ) : (
                  <CalendarHeart className="h-5 w-5 text-[#9FD1B9]" />
                )}
                <span className="mt-1 text-[10px] font-semibold text-[var(--room-muted)]">
                  {evt.daysAway}d
                </span>
              </div>

              <div>
                <p className="text-xs font-medium text-[var(--room-accent)]">
                  {evt.dateLabel}
                </p>
                <h2 className="font-display mt-0.5 text-xl font-medium text-[var(--room-text)]">
                  {evt.title}
                </h2>
                <p className="mt-1 text-sm text-[var(--room-muted)]/85">{evt.notes}</p>
                <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-[var(--room-muted)]/70">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-[var(--room-accent)]" />
                    {evt.locationOrMode}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-[var(--room-accent)]" />
                    {evt.rsvpMemberIds.length} joining
                  </span>
                </div>
                <CalendarActions event={{ id: evt.id, title: evt.title, date: evt.dateIso, startsAt: evt.startsAt,
                  minutes: evt.minutes, place: evt.locationOrMode,
                  repeat: ['birthday','anniversary'].includes(evt.kind) ? 'YEARLY' : undefined }}/>
              </div>
            </div>

            <div className="shrink-0">
              <Button
                variant={evt.userRsvped ? 'sage' : 'secondary'}
                icon={evt.userRsvped ? <Check className="h-4 w-4" /> : undefined}
                onClick={() => toggleRsvp(evt.id)}
              >
                {evt.userRsvped ? 'I’m Joining' : 'Count Me In'}
              </Button>
            </div>
          </article>
        ))}
      </div>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Plan a family gathering"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-overlay)] p-4"
        >
          <form
            onSubmit={handleAddEvent}
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-[var(--radius-lg)] bg-[var(--bg-surface)] p-6 text-[var(--ink-primary)] shadow-[var(--shadow-elevated)]"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-medium">Plan a Gathering</h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setModalOpen(false)}
                className="rounded-full p-2 text-[var(--ink-muted)] hover:bg-[var(--bg-surface-warm)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="evt-title" className="block text-xs font-medium text-[var(--ink-secondary)]">
                  Event Name
                </label>
                <input
                  id="evt-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Makar Sankranti Video Call"
                  className="mt-1 min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--border-medium)] bg-[var(--bg-canvas)] px-3 text-sm"
                />
              </div>

              <div>
                <label htmlFor="evt-date" className="block text-xs font-medium text-[var(--ink-secondary)]">
                  Date & Time
                </label>
                <input
                  id="evt-date" type="datetime-local"
                  required
                  value={dateLabel}
                  onChange={(e) => setDateLabel(e.target.value)}
                  placeholder="e.g. January 14 · 6:30 PM IST"
                  className="mt-1 min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--border-medium)] bg-[var(--bg-canvas)] px-3 text-sm"
                />
              </div>

              <div>
                <label htmlFor="evt-duration" className="block text-xs font-medium text-[var(--ink-secondary)]">Duration</label>
                <select id="evt-duration" value={minutes} onChange={e => setMinutes(Number(e.target.value))}
                  className="mt-1 min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--border-medium)] bg-[var(--bg-canvas)] px-3 text-sm">
                  {[15,30,45,60,90,120,180].map(n => <option value={n} key={n}>{n} minutes</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="evt-loc" className="block text-xs font-medium text-[var(--ink-secondary)]">
                  Where
                </label>
                <input
                  id="evt-loc"
                  value={locationOrMode}
                  onChange={(e) => setLocationOrMode(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--border-medium)] bg-[var(--bg-canvas)] px-3 text-sm"
                />
              </div>

              <div>
                <label htmlFor="evt-notes" className="block text-xs font-medium text-[var(--ink-secondary)]">
                  Notes
                </label>
                <textarea
                  id="evt-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional details…"
                  className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--border-medium)] bg-[var(--bg-canvas)] p-3 text-sm"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Add to Calendar
              </Button>
            </div>
            {home && <p className="mt-2 text-xs">Apnaa can read family calendar details and RSVPs to keep them in sync.</p>}
          </form>
        </div>
      )}
    </div>
  );
};

