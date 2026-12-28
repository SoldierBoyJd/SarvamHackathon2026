import { CalendarPlus, Download, ExternalLink } from 'lucide-react';
import { downloadCalendar, googleCalendar, type CalendarEvent } from '@/services/calendar';

export function CalendarActions({ event }: { event: CalendarEvent }) {
  const date = new Date(event.date + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== event.date) return null;
  return <details className="my-3 text-sm">
    <summary className="inline-flex cursor-pointer items-center gap-2 font-semibold">
      <CalendarPlus size={16}/> Add to calendar
    </summary>
    <p className="my-2 max-w-sm text-xs leading-relaxed">
      {event.startsAt ? (event.minutes || 60) + ' minutes' : 'All day'} · Only the title, date, time, repeat schedule and place are included.
    </p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="inline-flex items-center gap-2 rounded-full border border-current/30 px-3 py-2"
        onClick={() => window.open(googleCalendar(event), '_blank', 'noopener,noreferrer')}>
        <ExternalLink size={15}/> Google Calendar
      </button>
      <button type="button" className="inline-flex items-center gap-2 rounded-full border border-current/30 px-3 py-2"
        onClick={() => downloadCalendar(event)}>
        <Download size={15}/> Apple Calendar (.ics)
      </button>
    </div>
  </details>;
}
