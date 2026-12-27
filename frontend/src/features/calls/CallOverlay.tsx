import React from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  Phone,
  Minimize2,
  Maximize2,
  Wifi,
  ShieldCheck,
} from 'lucide-react';
import { useCallStore } from './callStore';

export const CallOverlay: React.FC = () => {
  const {
    session, local, remote,
    isMinimized,
    acceptIncomingCall,
    endCall,
    toggleMute,
    toggleCamera,
    toggleMinimize,
  } = useCallStore();

  const [elapsedSeconds, setElapsedSeconds] = React.useState(0);

  React.useEffect(() => {
    if (!session || session.status !== 'active' || !session.startedAt) {
      setElapsedSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - (session.startedAt ?? Date.now())) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [session?.status, session?.startedAt]);

  const player = React.useRef<HTMLVideoElement>(null);
  const preview = React.useRef<HTMLVideoElement>(null);
  React.useEffect(() => {
    if (player.current) player.current.srcObject = remote;
    if (preview.current) preview.current.srcObject = local;
  }, [local, remote, isMinimized]);
  if (!session) return null;

  const selfParticipant = session.participants.find((p) => p.memberId === 'member-aarav') ?? session.participants[0];
  const isMuted = selfParticipant?.isMuted ?? false;
  const isVideoOn = selfParticipant?.isVideoOn ?? session.mode === 'video';

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (isMinimized) {
    return (
      <div className="call-mini fixed bottom-20 left-4 z-50 flex items-center gap-3 rounded-full border border-[var(--room-accent)]/35 bg-[var(--room-panel)]/90 px-4 py-2 text-[var(--room-text)] shadow-[0_14px_38px_rgba(0,0,0,0.5)] backdrop-blur-md md:bottom-6 md:left-6">
        {remote && <video ref={player} autoPlay playsInline className="hidden" />}
        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#7EC9A6]" />
        <div className="text-sm">
          <span className="font-display font-medium">{session.title}</span>
          <span className="ml-2 font-mono-meta text-xs text-[var(--room-accent)]">
            {session.status === 'active' ? formatTimer(elapsedSeconds) : session.status}
          </span>
        </div>
        <button
          type="button"
          onClick={toggleMinimize}
          aria-label="Expand call"
          className="cursor-pointer rounded-full p-2 text-[var(--room-muted)] transition hover:bg-white/10 hover:text-white"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={endCall}
          aria-label="End call"
          className="cursor-pointer rounded-full bg-[#B33939] p-2 text-white transition hover:opacity-90"
        >
          <PhoneOff className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Family call with ${session.title}`}
      className="call-screen fixed inset-0 z-50 flex flex-col justify-between bg-[radial-gradient(circle_at_50%_40%,rgba(109,57,27,0.48)_0%,rgba(32,15,7,0.92)_100%)] p-5 text-[#F5F1EA] backdrop-blur-[6px] sm:p-8"
    >
      {/* Top bar with timer & floating self PIP */}
      <div className="flex items-start justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-[#A9D1BE]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Private family call
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs text-[#E3DCD3]">
            <Wifi className="h-3.5 w-3.5 text-[#A9D1BE]" />
            {session.status === 'active' ? formatTimer(elapsedSeconds) : 'Connecting'}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {session.status === 'active' && (
            <div className="hidden h-24 w-32 flex-col items-center justify-center rounded-[var(--radius-md)] border border-white/25 bg-[#2A231F] shadow-xl sm:flex">
              <span className="font-display text-sm font-medium text-[#F5F1EA]">You</span>
              <span className="text-[11px] text-[#B5ACA2]">
                {isVideoOn ? 'Camera on' : 'Audio only'}
              </span>
            </div>
          )}
          {session.status === 'active' && (
            <button
              type="button"
              onClick={toggleMinimize}
              aria-label="Minimize call"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
            >
              <Minimize2 className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      {/* Center stage */}
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center py-6">
        <p className="text-sm tracking-wide text-[#C4BCB2] uppercase">
          {session.status === 'incoming' && 'Incoming family call'}
          {session.status === 'outgoing' && 'Calling…'}
          {session.status === 'active' &&
            `${session.mode === 'video' ? 'Video' : 'Voice'} · ${formatTimer(elapsedSeconds)}`}
        </p>
        <h2 className="font-display mt-2 text-center text-3xl font-medium sm:text-4xl">
          {session.title}
        </h2>

        {/* Hearth-lit Participant Seating */}
        {remote && <video ref={player} autoPlay playsInline controls
          className={session.mode === 'video' ? 'mt-4 max-h-[50dvh] max-w-full rounded-2xl' : 'h-14 w-60'} />}
        {local && session.mode === 'video' && <video ref={preview} muted autoPlay playsInline
          className="absolute right-5 top-24 w-28 rounded-xl" />}
        {!remote &&         <div
          className={`mt-8 grid w-full gap-4 sm:gap-5 ${
            session.participants.length <= 2
              ? 'max-w-2xl grid-cols-1 sm:grid-cols-2'
              : session.participants.length === 4
                ? 'max-w-3xl grid-cols-2'
                : 'grid-cols-2 sm:grid-cols-3'
          }`}
        >
          {session.participants.map((participant) => {
            const speaking = participant.isSpeaking && session.status === 'active';
            return (
              <div
                key={participant.memberId}
                className={`relative flex aspect-[4/3] flex-col items-center justify-center overflow-hidden rounded-[24px] border backdrop-blur-md transition-all duration-300 ${
                  speaking
                    ? 'border-[var(--room-accent)]/70 bg-gradient-to-b from-[#3A271D]/85 to-[#1E1511]/90 shadow-[0_0_40px_rgba(248,176,116,0.22)]'
                    : 'border-white/12 bg-[#1E1612]/75 hover:border-white/25'
                }`}
              >
                {/* Warm hearth halo behind speaker */}
                {speaking && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute h-32 w-32 rounded-full bg-[var(--room-accent)]/20 blur-2xl"
                  />
                )}
                <div
                  className={`relative flex h-20 w-20 items-center justify-center rounded-full font-display text-2xl font-medium text-[var(--room-text)] transition-all ${
                    speaking
                      ? 'bg-gradient-to-br from-[var(--room-accent)]/40 to-[var(--accent-terracotta)]/40 ring-2 ring-[var(--room-accent)] shadow-[0_0_24px_rgba(243,182,112,0.4)]'
                      : 'bg-white/10 ring-1 ring-white/20'
                  }`}
                >
                  {participant.initials}
                </div>
                <div className="relative mt-3 text-center">
                  <p className="font-display text-lg font-medium text-[var(--room-text)]">
                    {participant.name}
                  </p>
                  <p className="text-xs text-[var(--room-muted)]/75">{participant.relationshipLabel}</p>
                </div>
                <div className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full border border-white/10 bg-black/45 px-2.5 py-1 text-[11px] text-[var(--room-muted)]">
                  {participant.isMuted ? (
                    <MicOff className="h-3 w-3 text-[#E06C6C]" />
                  ) : (
                    <Mic className="h-3 w-3 text-[#9FD1B9]" />
                  )}
                  <span>{participant.isVideoOn ? 'Camera on' : 'Voice only'}</span>
                </div>
              </div>
            );
          })}
        </div>}
      </div>

      {/* Floating Glass Controls Dock */}
      <div className="pb-safe flex items-center justify-center">
        <div className="inline-flex items-center gap-3 rounded-full border border-white/15 bg-[var(--room-panel)]/85 px-4 py-2.5 shadow-[0_16px_44px_rgba(0,0,0,0.55)] backdrop-blur-xl">
        {session.status === 'incoming' ? (
          <>
            <button
              type="button"
              onClick={endCall}
              className="inline-flex min-h-14 items-center gap-2 rounded-full bg-[#B33939] px-7 text-base font-medium text-white transition hover:opacity-90"
            >
              <PhoneOff className="h-5 w-5" />
              Decline
            </button>
            <button
              type="button"
              onClick={acceptIncomingCall}
              className="inline-flex min-h-14 items-center gap-2 rounded-full bg-[#3B6654] px-7 text-base font-medium text-white transition hover:opacity-90"
            >
              <Phone className="h-5 w-5" />
              Answer
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`inline-flex min-h-14 min-w-14 flex-col items-center justify-center gap-1 rounded-full px-5 text-xs font-medium transition ${
                isMuted ? 'bg-white text-[#1E1B18]' : 'bg-white/12 text-white hover:bg-white/20'
              }`}
            >
              {isMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              <span>{isMuted ? 'Unmute' : 'Mute'}</span>
            </button>

            <button
              type="button"
              disabled={session.mode !== 'video'}
              onClick={toggleCamera}
              aria-label={isVideoOn ? 'Turn camera off' : 'Turn camera on'}
              className={`inline-flex min-h-14 min-w-14 flex-col items-center justify-center gap-1 rounded-full px-5 text-xs font-medium transition ${
                !isVideoOn ? 'bg-white text-[#1E1B18]' : 'bg-white/12 text-white hover:bg-white/20'
              }`}
            >
              {isVideoOn ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
              <span>{isVideoOn ? 'Camera' : 'Audio'}</span>
            </button>

            <button
              type="button"
              onClick={endCall}
              aria-label="End call"
              className="inline-flex min-h-14 items-center gap-2 rounded-full bg-[#B33939] px-7 text-sm font-medium text-white transition hover:opacity-90"
            >
              <PhoneOff className="h-5 w-5" />
              Leave
            </button>
          </>
        )}
        </div>
      </div>
    </div>
  );
};

