export type CalendarEvent = {
  id: string;
  title: string;
  date: string;
  startsAt?: string;
  minutes?: number;
  place?: string;
  repeat?: string;
};

const utc = (date: Date) => date.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
const day = (date: Date) => date.toISOString().slice(0, 10).replaceAll('-', '');
const escape = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/[\r\n]+/g, '\\n');

// iCalendar lines are limited in UTF-8 octets, including continuation spaces.
function fold(line: string) {
  const encoder = new TextEncoder();
  let result = '', length = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (length + bytes > 75) {
      result += '\r\n ';
      length = 1;
    }
    result += char;
    length += bytes;
  }
  return result;
}

function range(event: CalendarEvent) {
  const { date, startsAt, minutes, repeat } = event;
  const freq = repeat && ['WEEKLY', 'MONTHLY', 'YEARLY'].includes(repeat) ? repeat : '';
  const start = new Date(startsAt || date + 'T00:00:00Z');
  const duration = minutes && [15,30,45,60,90,120,180].includes(minutes) ? minutes : 60;
  const end = new Date(start.getTime() + (startsAt ? duration : 1440) * 60_000);
  const format = startsAt ? utc : day;
  return { from: format(start), to: format(end), freq };
}

export function googleCalendar(event: CalendarEvent) {
  const { from, to, freq } = range(event);
  const url = new URL('https://calendar.google.com/calendar/r/eventedit');
  url.searchParams.set('action', 'TEMPLATE');
  url.searchParams.set('text', event.title);
  url.searchParams.set('dates', from + '/' + to);
  if (event.place) url.searchParams.set('location', event.place);
  if (freq) url.searchParams.set('recur', 'RRULE:FREQ=' + freq);
  return url.href;
}

export function calendarFile(event: CalendarEvent) {
  const { from, to, freq } = range(event);
  const type = event.startsAt ? ':' : ';VALUE=DATE:';
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Apnaa//Family Calendar//EN',
    'BEGIN:VEVENT', 'UID:' + escape(event.id) + '@apnaa', 'DTSTAMP:' + utc(new Date()),
    'DTSTART' + type + from, 'DTEND' + type + to,
    'SUMMARY:' + escape(event.title), 'LOCATION:' + escape(event.place || ''),
    ...(freq ? ['RRULE:FREQ=' + freq] : []),
    'BEGIN:VALARM', event.startsAt ? 'TRIGGER:-PT15M' : 'TRIGGER:-P1D',
    'ACTION:DISPLAY', 'DESCRIPTION:' + escape(event.title),
    'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
}

export function downloadCalendar(event: CalendarEvent) {
  const url = URL.createObjectURL(new Blob([calendarFile(event)], {type:'text/calendar;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'apnaa-event.ics';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
