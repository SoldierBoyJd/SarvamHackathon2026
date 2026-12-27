import { useToastStore } from '@/components/feedback/Toast';
import { create } from 'zustand';
import { directChat, apnaaApi, ensureLiveContext, isLiveSession } from '@/services/apnaaApi';
import { MOCK_MEMBERS } from '@/services/mockData';
import type { CallParticipant, CallSession } from '@/types/domain';

interface CallState {
  session: CallSession | null;
  isMinimized: boolean;
  startOutgoingCall: (mode: 'voice' | 'video', title: string, memberIds: string[]) => void;
  simulateIncomingCall: (mode: 'voice' | 'video') => void;
  handleCallEvent: (callId: string, state: string) => Promise<void>;
  remote: MediaStream | null;
  local: MediaStream | null;
  acceptIncomingCall: () => void;
  endCall: () => void;
  toggleMute: () => void;
  toggleCamera: () => void;
  toggleMinimize: () => void;
}

let activePc: RTCPeerConnection | null = null;
let activeSocket: WebSocket | null = null;
let localStream: MediaStream | null = null;
let activeCallId: string | null = null;

function cleanupMedia() {
  if (activeSocket) activeSocket.onclose = null;
  activeSocket?.close();
  activeSocket = null;
  activePc?.close();
  activePc = null;
  localStream?.getTracks().forEach((t) => t.stop());
  localStream = null;
  activeCallId = null;
}

async function openSignaling(
  callId: string,
  mode: 'voice' | 'video',
  isCaller: boolean,
  onConnected: () => void,
) {
  cleanupMedia();
  activeCallId = callId;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: mode === 'video' });
  if (activeCallId !== callId) {
    stream.getTracks().forEach(t => t.stop());
    return;
  }
  const settings = useCallStore.getState().session?.participants[0];
  stream.getAudioTracks().forEach(track => { track.enabled = !settings?.isMuted; });
  stream.getVideoTracks().forEach(track => { track.enabled = !!settings?.isVideoOn; });
  localStream = stream;
  useCallStore.setState({ local: stream });
  const pc = new RTCPeerConnection({
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  });
  activePc = pc;
  pc.ontrack = event => {
    if (activePc === pc) useCallStore.setState({ remote: event.streams[0] });
  };
  pc.onconnectionstatechange = () => {
    if (activePc !== pc) return;
    if (pc.connectionState === 'connected') onConnected();
    if (pc.connectionState === 'failed') useCallStore.getState().endCall();
  };
  localStream?.getTracks().forEach((track) => pc.addTrack(track, localStream!));

  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}/api/v1/calls/${encodeURIComponent(callId)}/signaling`);
  activeSocket = ws;
  ws.onclose = () => { if (activeSocket === ws) useCallStore.getState().endCall(); };
  const candidates: RTCIceCandidateInit[] = [];

  pc.onicecandidate = (ev) => {
    if (ev.candidate && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'ice', data: JSON.stringify(ev.candidate) }));
    }
  };

  ws.onmessage = async (ev) => {
    const msg = JSON.parse(ev.data) as { type: string; data?: string };
    if (msg.type === 'ready') {
      if (isCaller) {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        ws.send(JSON.stringify({ type: 'offer', data: JSON.stringify(offer) }));
      }
    } else if (msg.type === 'offer' && msg.data) {
      await pc.setRemoteDescription(JSON.parse(msg.data) as RTCSessionDescriptionInit);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      ws.send(JSON.stringify({ type: 'answer', data: JSON.stringify(answer) }));
    } else if (msg.type === 'answer' && msg.data) {
      await pc.setRemoteDescription(JSON.parse(msg.data) as RTCSessionDescriptionInit);
    } else if (msg.type === 'ice' && msg.data) {
      candidates.push(JSON.parse(msg.data) as RTCIceCandidateInit);
    }
    if (pc.remoteDescription) {
      for (const candidate of candidates.splice(0)) await pc.addIceCandidate(candidate);
    }
  };
}

const buildParticipants = (memberIds: string[], videoOn: boolean): CallParticipant[] => {
  return memberIds
    .map((id) => MOCK_MEMBERS.find((m) => m.id === id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m))
    .map((m, index) => ({
      memberId: m.id,
      name: m.preferredName,
      relationshipLabel: m.relationshipLabel,
      initials: m.initials,
      isMuted: false,
      isVideoOn: videoOn,
      isSpeaking: index === 0,
    }));
};

export const useCallStore = create<CallState>((set, get) => ({
  session: null, local: null, remote: null,
  isMinimized: false,
  startOutgoingCall: (mode, title, memberIds) => {
    if (isLiveSession()) {
      void (async () => {
        const ctx = await ensureLiveContext();
        const targets = memberIds.filter(id => id !== ctx.userId);
        if (targets.length !== 1) throw new Error('Choose one family member.');
        const direct = await directChat(targets[0]);
        const call = await apnaaApi.startCall(direct.id, mode);
        activeCallId = call.id;
        window.setTimeout(() => {
          if (activeCallId === call.id && get().session?.status === 'outgoing') get().endCall();
        }, 60000);
        set({
          isMinimized: false,
          session: {
            id: call.id,
            mode,
            status: 'outgoing',
            title,
            participants: [
              {
                memberId: ctx.userId,
                name: ctx.userName || 'You',
                relationshipLabel: 'Family',
                initials: 'ME',
                isMuted: false,
                isVideoOn: mode === 'video',
                isSpeaking: true,
              },
            ],
            quality: 'excellent',
          },
        });
      })().catch(() => useToastStore.getState().pushToast('Could not start this call. Choose one available family member.', 'warning'));
      return;
    }

    const participants = buildParticipants(memberIds, mode === 'video');
    set({
      isMinimized: false,
      session: {
        id: `call-${Date.now()}`,
        mode,
        status: 'outgoing',
        title,
        participants,
        quality: 'excellent',
      },
    });
    setTimeout(() => {
      set((s) =>
        s.session && s.session.status === 'outgoing'
          ? { session: { ...s.session, status: 'active', startedAt: Date.now() } }
          : s,
      );
    }, 2200);
  },
  simulateIncomingCall: (mode) => {
    set({
      isMinimized: false,
      session: {
        id: `call-${Date.now()}`,
        mode,
        status: 'incoming',
        title: 'Aaji (Vasudha)',
        participants: buildParticipants(['member-aaji', 'member-aarav'], mode === 'video'),
        quality: 'good',
      },
    });
  },
  handleCallEvent: async (callId, state) => {
    if (state === 'ended' || state === 'rejected') {
      if (activeCallId === callId) {
        cleanupMedia();
        set({ session: null, local: null, remote: null, isMinimized: false });
      }
      return;
    }
    if (state === 'active') {
      const current = get().session;
      if (current?.id !== callId || current.status !== 'outgoing' || activePc) return;
      try {
        await openSignaling(callId, current.mode, true, () => {
          set(s => s.session?.id === callId ? { session: { ...s.session, status: 'active', startedAt: Date.now() } } : s);
        });
      } catch {
        useToastStore.getState().pushToast('Check camera and microphone access.', 'warning');
        get().endCall();
      }
      return;
    }
    if (state !== 'incoming' || get().session) return;
    const ctx = await ensureLiveContext();
    const call = await apnaaApi.getCall(callId).catch(() => null);
    if (!call || call.recipient !== ctx.userId || call.state !== 'incoming' || get().session) return;
    window.setTimeout(() => {
      if (activeCallId === callId && get().session?.status === 'incoming') get().endCall();
    }, Math.max(0, Date.parse(call.expires) - Date.now()));
    activeCallId = call.id;
    set({
      isMinimized: false,
      session: {
        id: call.id,
        mode: call.mode,
        status: 'incoming',
        title: 'Family Call',
        participants: [
          {
            memberId: ctx.userId,
            name: 'Family Member',
            relationshipLabel: 'Family',
            initials: 'FM',
            isMuted: false,
            isVideoOn: call.mode === 'video',
            isSpeaking: true,
          },
        ],
        quality: 'good',
      },
    });
  },
  acceptIncomingCall: () => {
    const current = get().session;
    if (isLiveSession() && current && activeCallId) {
      const cid = activeCallId;
      void (async () => {
        await apnaaApi.transitionCall(cid, 'accept');
        if (cid !== activeCallId) return;
        await openSignaling(cid, current.mode, false, () => {
          set((s) =>
            s.session
              ? { session: { ...s.session, status: 'active', startedAt: Date.now() } }
              : s,
          );
        });
      })().catch(() => {
        useToastStore.getState().pushToast('Call unavailable. Check microphone and camera access.', 'warning');
        get().endCall();
      });
      return;
    }
    set((s) =>
      s.session
        ? { session: { ...s.session, status: 'active', startedAt: Date.now() } }
        : s,
    );
  },
  endCall: () => {
    const cid = activeCallId;
    cleanupMedia();
    if (isLiveSession() && cid) {
      void apnaaApi.transitionCall(cid, 'end').catch(() => undefined);
    }
    set({ session: null, local: null, remote: null, isMinimized: false });
  },
  toggleMute: () =>
    set((s) => {
      if (!s.session) return s;
      const nextMuted = !(s.session.participants[0]?.isMuted ?? false);
      localStream?.getAudioTracks().forEach((t) => {
        t.enabled = !nextMuted;
      });
      return {
        session: {
          ...s.session,
          participants: s.session.participants.map((p, idx) =>
            idx === 0 ? { ...p, isMuted: !p.isMuted } : p,
          ),
        },
      };
    }),
  toggleCamera: () =>
    set((s) => {
      if (!s.session) return s;
      const nextVideo = !(s.session.participants[0]?.isVideoOn ?? false);
      localStream?.getVideoTracks().forEach((t) => {
        t.enabled = nextVideo;
      });
      return {
        session: {
          ...s.session,
          participants: s.session.participants.map((p, idx) =>
            idx === 0 ? { ...p, isVideoOn: !p.isVideoOn } : p,
          ),
        },
      };
    }),
  toggleMinimize: () => set((s) => ({ isMinimized: !s.isMinimized })),
}));
