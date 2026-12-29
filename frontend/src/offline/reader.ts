import { setActiveEncryptionFamily } from '@/crypto/e2eeAdapter';
import { readPost, readReply } from '@/services/familyContent';
import type { EntryView } from '@/services/apnaaApi';
import { savedQuestions } from './questionCopies';
import { currentQuestions } from './questionScope';

const main = document.querySelector('main')!;
const status = document.querySelector('#status')!;
function text(parent: HTMLElement, tag: string, content: string) {
  const el = document.createElement(tag);
  el.textContent = content;
  parent.append(el);
}

async function read(row: EntryView) {
  const plain = await readPost(row);
  if (plain === row.ciphertext) return;
  try { return JSON.parse(plain); } catch { return { prompt: plain }; }
}

function clear() {
  main.replaceChildren();
  status.textContent = 'Connect and sign in to sync family questions on this device.';
}

async function show() {
  const scope = currentQuestions();
  if (!scope) return clear();
  const valid = () => {
    const active = currentQuestions();
    return active?.user === scope.user && active.family === scope.family && active.expires === scope.expires;
  };
  const check = () => { if (!valid()) clear(); };
  window.addEventListener('storage', check);
  window.addEventListener('pageshow', check);
  document.addEventListener('visibilitychange', check);
  window.setInterval(check, 30000);
  const copy = await savedQuestions(scope.user, scope.family);
  if (!copy || !valid()) return clear();
  setActiveEncryptionFamily(scope.family);
  status.textContent = 'Offline · Saved ' + new Date(copy.saved).toLocaleString() + ' · Read only';
  const rows = copy.rows.filter(row => row.kind === 'daily_question');
  if (!rows.length) text(main, 'p', 'No family questions were saved at the last sync.');
  const requested = new URLSearchParams(location.search).get('question');
  const selected = rows.findIndex(row => row.id === requested);
  if (selected > 0) rows.unshift(...rows.splice(selected,1));
  for (const row of rows) {
    const question = await read(row);
    if (!valid()) return clear();
    const card = document.createElement('article');
    main.append(card);
    text(card,'time',row.day);
    text(card,'h2',question?.prompt || 'Question key hasn’t synced yet');
    for (const answer of row.responses ?? []) {
      const value = await readReply(answer);
      if (!valid()) return clear();
      const section = document.createElement('section');
      card.append(section);
      text(section,'strong',value?.name || 'Family member');
      text(section,'p',value?.text || 'Answer key hasn’t synced yet');
      if (value.mediaLocked) text(section,'p','Attachment key hasn’t synced yet');
      if (typeof value?.photoUrl === 'string' && value.photoUrl.startsWith('data:image/jpeg;base64,')) {
        const image = new Image();
        image.alt = 'Shared photo';
        image.src = value.photoUrl;
        section.append(image);
      }
      if (typeof value?.voiceUrl === 'string' && /^data:audio\/(webm|mp4|ogg);base64,/.test(value.voiceUrl)) {
        const audio = new Audio(value.voiceUrl);
        audio.controls = true;
        section.append(audio);
      }
    }
  }
}
window.addEventListener('online', () => location.replace('/activities'));
void show().catch(clear);
