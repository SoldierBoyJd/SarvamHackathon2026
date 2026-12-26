import { create } from 'zustand';
import type { CallParticipant, CallSession } from '@/types/domain';
import { MOCK_MEMBERS } from '@/services/mockData';

interface CallState {
  session: CallSession | null;
  isMinimized: boolean;
  startOutgoingCall: (mode: 'voice' | 'video', title: string, memberIds: string[]) => void;
  simulateIncomingCall: (mode: 'voice' | 'video') => void;
  acceptIncomingCall: () => void;
  endCall: () => void;
  toggleMute: () => void;
  toggleCamera: () => void;
  toggleMinimize: () => void;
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

export const useCallStore = create<CallState>((set) => ({
  session: null,
  isMinimized: false,
  startOutgoingCall: (mode, title, memberIds) => {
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
    // Transition naturally from outgoing -> active after 2.2s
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
  acceptIncomingCall: () =>
    set((s) =>
      s.session
        ? { session: { ...s.session, status: 'active', startedAt: Date.now() } }
        : s,
    ),
  endCall: () => set({ session: null, isMinimized: false }),
  toggleMute: () =>
    set((s) => {
      if (!s.session) return s;
      return {
        session: {
          ...s.session,
          participants: s.session.participants.map((p) =>
            p.memberId === 'member-aarav' ? { ...p, isMuted: !p.isMuted } : p,
          ),
        },
      };
    }),
  toggleCamera: () =>
    set((s) => {
      if (!s.session) return s;
      const nextMode = s.session.mode === 'voice' ? 'video' : s.session.mode;
      return {
        session: {
          ...s.session,
          mode: nextMode,
          participants: s.session.participants.map((p) =>
            p.memberId === 'member-aarav' ? { ...p, isVideoOn: !p.isVideoOn } : p,
          ),
        },
      };
    }),
  toggleMinimize: () => set((s) => ({ isMinimized: !s.isMinimized })),
}));

