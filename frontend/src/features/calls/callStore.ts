import { create } from 'zustand';
import { demoSelf } from '@/demo/accounts';
import { useToastStore } from '@/components/feedback/Toast';
import { ApiError, directChat, apnaaApi as api, ensureLiveContext, isLiveSession, type CallInfo } from '@/services/apnaaApi';
import { CallTransport, type MediaFlags, type Remote } from './CallTransport';

type Mode = 'voice' | 'video';
type Session = {
  id: string;
  mode: Mode;
  status: 'preparing' | 'incoming' | 'outgoing' | 'connecting' | 'active' | 'reconnecting';
  title: string;
  people: CallInfo['people'];
  startedAt?: number;
  demo?: boolean;
  demoPeers?: string[];
};
interface CallState extends MediaFlags {
  session: Session | null;
  local: MediaStream | null;
  peers: Record<string, Remote>;
  isMinimized: boolean;
  switching: boolean;
  notice: string;
  startOutgoingCall: (mode: Mode, title: string, memberIds: string[], conversation?: string) => void;
  handleCallEvent: (id?: string, state?: string) => Promise<void>;
  acceptIncomingCall: (audioOnly?: boolean) => void;
  endCall: () => void;
  toggleMute: () => void;
  toggleCamera: () => void;
  switchDevice: (kind: 'video' | 'audio', deviceId?: string) => void;
  shareScreen: () => void;
  toggleMinimize: () => void;
}
type Attempt = {
  ice?: Promise<RTCIceServer[]>;
  dialed?: CallInfo;
  poll?: AbortController;
  leftNotice?: number;
  id?: string;
  user?: string;
  answering?: boolean;
  transport?: CallTransport;
  deadline?: number;
  sync?: number;
  lastSync?: number;
  restoreCamera?: boolean;
};
let current: Attempt | undefined;
let sequence = 0;
const initial = {
  session: null, local: null, peers: {}, isMinimized: false, switching: false,
  muted: false, video: false, sharing: false, notice: '',
};
const read = () => useCallStore.getState();
const update = (patch: Partial<CallState>) => useCallStore.setState(patch);
const session = (patch: Partial<Session>) => {
  const previous = read().session;
  if (previous) update({ session: { ...previous, ...patch } });
};
const warn = (message: string) => useToastStore.getState().pushToast(message, 'warning');
const stop = (stream?: MediaStream | null) => stream?.getTracks().forEach(track => track.stop());
const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const camera = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 }, facingMode: { ideal: 'user' } };

function explain(error: unknown) {
  if (error instanceof ApiError) {
    if (error.message === 'busy') return 'Already on another call. Try again shortly.';
    if (error.message === 'call_size') return 'Select up to five relatives on the Calls page.';
    if (error.status === 429) return 'Too many calls. Wait a minute and try again.';
    if (error.status === 409 || error.status === 404) return 'This call is no longer available.';
    if (error.status === 401) return 'Sign in again to call your family.';
  }
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return 'Allow microphone or camera access in your browser’s site settings, then retry.';
    if (error.name === 'NotFoundError') return 'No matching device found. Check your microphone or camera.';
    if (error.name === 'NotReadableError') return 'This device is busy. Close other camera or microphone apps and retry.';
  }
  return 'Could not connect. Check your network and try again.';
}

function sendEnd(id: string, action: 'reject' | 'end') {
  void api.transitionCall(id, action).catch(() => undefined);
}

function finish(message?: string, signal = true) {
  const attempt = current;
  const state = read();
  current = undefined;
  sequence++;
  clearTimeout(attempt?.deadline);
  clearTimeout(attempt?.leftNotice);
  clearInterval(attempt?.sync);
  attempt?.poll?.abort();
  attempt?.transport?.close();
  stop(state.local);
  update(initial);
  if (signal && attempt?.id) sendEnd(attempt.id, state.session?.status === 'incoming' ? 'reject' : 'end');
  if (message === 'Call ended.' || message === 'Call declined.') {
    useToastStore.getState().pushToast(message, 'info');
  } else if (message) warn(message);
}

function timeout(attempt: Attempt, ms: number, message: string | (() => string)) {
  clearTimeout(attempt.deadline);
  attempt.deadline = window.setTimeout(() => {
    if (attempt === current) finish(typeof message === 'string' ? message : message());
  }, ms);
}

function flags(): MediaFlags {
  const { muted, video, sharing } = read();
  return { muted, video, sharing };
}

function watchTrack(attempt: Attempt, track: MediaStreamTrack) {
  track.onended = () => {
    if (attempt !== current || !read().local?.getTracks().includes(track)) return;
    if (track.kind === 'video') {
      if (read().session?.demo) update({ notice: 'Camera disconnected. Tap Camera on to retry.' });
      const restore = read().sharing && attempt.restoreCamera;
      void replace(attempt, 'video', null, false).then(() => {
        if (restore && current === attempt) read().switchDevice('video');
      });
    } else {
      update({ muted: true, notice: 'Microphone disconnected. Select a microphone or tap Unmute to retry.' });
      attempt.transport?.broadcast(flags());
    }
  };
}

async function capture(attempt: Attempt, video: boolean, group: boolean) {
  if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
    finish('Calling requires HTTPS and a browser with microphone access.');
    return false;
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio, video: video && (group ?
        { ...camera, width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 20 } } : camera)
    });
  } catch (error) {
    if (!video || attempt !== current) throw error;
    stream = await navigator.mediaDevices.getUserMedia({ audio });
    if (attempt === current) update({ notice: 'Camera unavailable. Continuing with voice. Tap Camera to retry.' });
  }
  if (attempt !== current) { stop(stream); return false; }
  stream.getTracks().forEach(t => watchTrack(attempt, t));
  for (const t of stream.getAudioTracks()) t.enabled = !read().muted;
  update({ local: stream, video: stream.getVideoTracks().length > 0 });
  return true;
}

async function replace(attempt: Attempt, kind: 'audio' | 'video', next: MediaStreamTrack | null, sharing: boolean) {
  if (attempt !== current) { next?.stop(); return; }
  const tracks = read().local?.getTracks() ?? [];
  const retained = tracks.filter(t => t.kind !== kind);
  if (next) {
    if (kind === 'audio') next.enabled = !read().muted;
    watchTrack(attempt, next);
    retained.push(next);
  }
  const local = new MediaStream(retained);
  tracks.filter(t => t.kind === kind).forEach(t => t.stop());
  update({ local, ...(kind === 'video' ? { sharing, video: !!next } : {}) });
  await attempt.transport?.replace(kind, next, local);
  if (attempt === current) attempt.transport?.broadcast(flags());
}

async function changeSource(kind: 'audio' | 'video' | 'screen', deviceId?: string) {
  const attempt = current;
  const state = read();
  if (!attempt || state.switching) return;
  if (state.session?.demo) {
    if (kind !== 'video' || state.session.mode !== 'video' || state.session.status !== 'active') return;
  } else if (!state.local) return;
  update({ switching: true, notice: '' });
  try {
    if (kind === 'screen') {
      if (state.sharing) {
        await replace(attempt, 'video', null, false);
        if (!attempt.restoreCamera || attempt !== current) return;
        kind = 'video';
      } else {
        const screen = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        attempt.restoreCamera = state.video;
        await replace(attempt, 'video', screen.getVideoTracks()[0], true);
        return;
      }
    }
    // 'video' toggles: if already on and no specific device requested, turn it off.
    if (kind === 'video' && state.video && !deviceId) {
      await replace(attempt, 'video', null, false);
      return;
    }
    const old = state.local?.getVideoTracks()[0];
    const facing = old?.getSettings().facingMode === 'user' ? 'environment' : 'user';
    const exact = deviceId ? { deviceId: { exact: deviceId } } : {};
    const constraints = kind === 'video' ? {
      audio: false,
      video: {
        ...camera, ...exact,
        ...(old && !deviceId ? { facingMode: { ideal: facing } } : {})
      }
    } : { audio: { ...audio, ...exact } };
    let source: MediaStream;
    try { source = await navigator.mediaDevices.getUserMedia(constraints); }
    catch (error) {
      // Some mobile cameras require the previous lens to be released first.
      if (attempt !== current || kind !== 'video' || !old || state.sharing ||
        !(error instanceof DOMException && error.name === 'NotReadableError')) throw error;
      await replace(attempt, 'video', null, false);
      if (attempt !== current) return;
      source = await navigator.mediaDevices.getUserMedia(constraints);
    }
    await replace(attempt, kind, source.getTracks()[0], false);
  } catch (error) {
    if (attempt === current && !(kind === 'screen' && error instanceof DOMException && error.name === 'NotAllowedError')) {
      update({ notice: state.session?.demo ? 'Camera unavailable. Check camera permissions and try again.' : explain(error) });
    }
  } finally { if (attempt === current) update({ switching: false }); }
}

async function connect(attempt: Attempt, call: CallInfo) {
  if (current !== attempt || !read().local) return;
  const people = call.people.filter(p => p.id !== attempt.user);
  const previous = read().session?.people;
  for (const p of people) {
    if (p.state === 'left' && previous?.some(old => old.id === p.id && old.state === 'joined')) {
      const notice = p.name + ' left the call.';
      if (read().isMinimized) useToastStore.getState().pushToast(notice, 'info');
      else {
        clearTimeout(attempt.leftNotice);
        update({ notice });
        attempt.leftNotice = window.setTimeout(() => {
          if (current === attempt && read().notice === notice) update({ notice: '' });
        }, 3500);
      }
    }
  }
  session({ people });
  if (attempt.transport) { attempt.transport.updateRoster(call); return; }
  session({ status: 'connecting' });
  timeout(attempt, 40000, () => attempt.transport?.connectionProblem() ?? 'Could not reach the call server.');
  const servers = await attempt.ice;
  if (current !== attempt || attempt.transport || !read().local) return;
  attempt.transport = new CallTransport({ ...call, ice_servers: servers?.length ? servers : call.ice_servers }, read().local!, flags(), peers => {
    if (attempt !== current) return;
    update({ peers });
    const status = read().session;
    if (Object.values(peers).some(p => p.connected)) {
      clearTimeout(attempt.deadline);
      session({ status: 'active', startedAt: status?.startedAt ?? Date.now() });
    } else if (status?.status === 'active') {
      session({ status: 'reconnecting' });
      timeout(attempt, 35000, 'The connection was lost. Please call again.');
    }
  }, api.callIce, () => { if (current === attempt) void syncCall(); });
}

function monitor(attempt: Attempt) {
  attempt.lastSync = Date.now();
  attempt.sync = window.setInterval(() => {
    if (attempt !== current) return;
    const active = read().session;
    if (active?.status === 'active' && attempt.transport?.signalingOpen) {
      // The server already validates both seats during signaling heartbeats.
      // Group calls occasionally reconcile the roster in case a join/leave was lost.
      if (active.people.length === 1) { attempt.lastSync = Date.now(); return; }
      if (Date.now() - (attempt.lastSync ?? 0) < 30000) return;
    }
    if (Date.now() - (attempt.lastSync ?? 0) > 55000) { finish('Lost contact with the call server.'); return; }
    void syncCall();
  }, 7000);
}

async function syncCall(id?: string, state?: string) {
  if (!isLiveSession()) return;
  const attempt = current;
  if (attempt && (!attempt.id || (id && attempt.id !== id))) return;
  if (attempt && (state === 'ended' || state === 'rejected')) {
    finish(state === 'rejected' ? 'Call declined.' : 'Call ended.', false);
    return;
  }
  if (attempt?.answering || (!attempt && id && state !== 'incoming')) return;
  if (attempt?.poll) {
    if (!id) return;
    attempt.poll.abort();
  }
  const poll = new AbortController();
  if (attempt) attempt.poll = poll;
  const seq = ++sequence;
  try {
    // The server has already committed acceptance. Open signaling while the
    // refreshed roster is in flight rather than waiting another HTTP round trip.
    if (attempt?.dialed && state === 'active' && id === attempt.id && !attempt.transport) {
      await connect(attempt, attempt.dialed);
    }
    const context = await ensureLiveContext();
    if (seq !== sequence || current !== attempt) return;
    const call = attempt?.id ? await api.getCall(attempt.id, poll.signal) : await api.ringing();
    if (seq !== sequence || current !== attempt || !isLiveSession() || !call) return;
    if (['ended','left','rejected','missed','expired'].includes(call.state)) {
      if (attempt) finish(call.state === 'rejected' ? 'Call declined.' : 'Call ended.', false);
      return;
    }
    if (!attempt) {
      const inbound: Attempt = { id: call.id, user: context.userId };
      current = inbound;
      const people = call.people.filter(p => p.id !== context.userId);
      const caller = people.find(p => p.id === call.caller)?.name || 'Family member';
      update({
        ...initial, session: {
          id: call.id, mode: call.mode, status: 'incoming', people,
          title: people.length > 1 ? caller + ' · Group call' : caller
        }
      });
      timeout(inbound, 60000, 'Missed call from ' + caller);
      monitor(inbound);
    } else {
      attempt.lastSync = Date.now();
      if (call.state === 'active' && !attempt.answering) {
        if (read().session?.status === 'incoming') finish('Answered on another device.', false);
        else await connect(attempt, call);
      }
    }
  } catch (error) {
    if (seq !== sequence || current !== attempt || !attempt) return;
    if (error instanceof ApiError && [401, 403, 404, 409].includes(error.status)) {
      finish(error.message === 'answered_elsewhere' ? 'Answered elsewhere.' : 'Call ended.', false);
    }
  } finally {
    if (attempt?.poll === poll) attempt.poll = undefined;
  }
}

async function dial(mode: Mode, title: string, ids: string[], conversation?: string) {
  if (current) { update({ isMinimized: false }); return; }
  const attempt: Attempt = {};
  current = attempt;
  const demo = !isLiveSession();
  update({ ...initial, session: { id: '', title, mode, status: demo ? 'outgoing' : 'preparing', people: [], demo } });
  if (demo) {
    attempt.deadline = window.setTimeout(() => {
      if (current === attempt) session({ status: 'active', startedAt: Date.now(),
        demoPeers: [...new Set(ids)].filter(id => id !== demoSelf.id) });
    }, 1100);
    return;
  }
  try {
    const ctx = await ensureLiveContext();
    if (current !== attempt) return;
    attempt.user = ctx.userId;
    const participants = [...new Set([ctx.userId, ...ids])];
    if (participants.length > 6 || participants.length < 2) { finish('Choose one to five relatives on the Calls page.'); return; }
    timeout(attempt, 60000, 'Could not start the call. Check your permissions and try again.');
    attempt.ice = api.callIce().catch(() => []);
    const resolveChat = async () => {
      if (conversation) return conversation;
      const others = participants.filter(uid => uid !== ctx.userId);
      if (others.length === 1) return (await directChat(others[0])).id;
      const chats = await api.conversations(ctx.familyId);
      if (current !== attempt) return;
      const match = chats.find(c => !c.archived && c.kind === 'group' && c.participant_ids.length === participants.length &&
        participants.every(id => c.participant_ids.includes(id)));
      return (match ?? await api.createConversation(ctx.familyId, 'group', participants)).id;
    };
    const [captured, chat] = await Promise.all([
      capture(attempt, mode === 'video', participants.length > 2), resolveChat(),
    ]);
    if (!captured || !chat || current !== attempt) return;
    const call = await api.startCall(chat, mode);
    if (current !== attempt) { sendEnd(call.id, 'end'); return; }
    attempt.id = call.id;
    attempt.dialed = call;
    session({ id: call.id, status: 'outgoing', people: call.people.filter(p => p.id !== ctx.userId) });
    timeout(attempt, 60000, 'No answer.');
    monitor(attempt);
    void syncCall();
  } catch (error) {
    if (current === attempt) finish(explain(error));
  }
}

async function answer(audioOnly = false) {
  const attempt = current;
  const incoming = read().session;
  if (!attempt?.id || incoming?.status !== 'incoming' || attempt.answering) return;
  attempt.answering = true;
  attempt.poll?.abort();
  attempt.poll = undefined;
  sequence++;
  session({ status: 'preparing' });
  try {
    attempt.ice = api.callIce().catch(() => []);
    if (!await capture(attempt, incoming.mode === 'video' && !audioOnly, incoming.people.length > 1)) return;
    const call = await api.transitionCall(attempt.id, 'accept');
    if (current !== attempt) return;
    attempt.answering = false;
    attempt.lastSync = Date.now();
    await connect(attempt, call);
  } catch (error) {
    if (current === attempt) finish(explain(error), !(error instanceof ApiError));
  }
}

export const useCallStore = create<CallState>(() => ({
  ...initial,
  startOutgoingCall: dial,
  acceptIncomingCall: answer,
  handleCallEvent: syncCall,
  endCall: () => {
    const status = read().session?.status;
    if (status) finish(status === 'incoming' ? 'Call declined.' : 'Call ended.');
  },
  toggleMinimize: () => update({ isMinimized: !read().isMinimized }),
  toggleMute: () => {
    const mic = read().local?.getAudioTracks()[0];
    if (mic?.readyState === 'ended') {
      if (read().switching) return;
      update({ muted: false });
      void changeSource('audio');
      return;
    }
    if (mic) mic.enabled = read().muted;
    update({ muted: !read().muted });
    current?.transport?.broadcast(flags());
  },
  toggleCamera: () => {
    if (!current || read().switching) return;
    if (read().sharing) void changeSource('screen');
    else void changeSource('video');
  },
  switchDevice: changeSource,
  shareScreen: () => void changeSource('screen'),
}));
