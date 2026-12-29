import { useAttachment } from './useAttachment';
import { VoiceTranslation } from '@/features/translation/VoiceTranslation';
import { useFamilyHome } from '@/features/families/FamilyGate';
import { useCompactChat } from './useCompactChat';
import { ParticleSlot } from '@/components/scene/ParticleScene';
import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Check,
  Clock,
  CloudOff,
  Lock,
  Mic,
  Pause,
  Phone,
  Play,
  RefreshCw,
  Reply,
  Search,
  Send,
  AlertCircle,
  Video,
  Sparkles,
  Image as ImageIcon,
  X,
} from 'lucide-react';
import { familyService } from '@/services/familyService';
import { isLiveSession } from '@/services/apnaaApi';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ListRowsSkeleton } from '@/components/feedback/Skeleton';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { CURRENT_USER_ID } from '@/services/mockData';
import { demoSelf } from '@/demo/accounts';
import { useAppPreferences } from '@/offline/queue/syncStore';
import { useCallStore } from '@/features/calls/callStore';
import { useToastStore } from '@/components/feedback/Toast';
import type { ChatMessage, MessageDeliveryState } from '@/types/domain';

const DeliveryBadge: React.FC<{
  state: MessageDeliveryState;
  onRetry?: () => void;
}> = ({ state, onRetry }) => {
  switch (state) {
    case 'sending':
      return (
        <span className="inline-flex items-center gap-1 text-[11px] text-white/80">
          <Clock className="h-3 w-3" />
          Sending
        </span>
      );
    case 'queued_offline':
      return (
        <span className="inline-flex items-center gap-1 font-medium text-[11px] text-[#FFE0B2]">
          <CloudOff className="h-3 w-3" />
          Queued offline · Saved on device
        </span>
      );
    case 'synchronizing':
      return (
        <span className="inline-flex items-center gap-1 font-medium text-[11px] text-[#FFE0B2]">
          <RefreshCw className="h-3 w-3 animate-spin" />
          Synchronizing
        </span>
      );
    case 'failed':
      return (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex cursor-pointer items-center gap-1 font-medium text-[11px] text-[#FFD0C8] underline"
        >
          <AlertCircle className="h-3 w-3" />
          Failed · Tap to retry
        </button>
      );
    case 'delivered':
    default:
      return (
        <span className="inline-flex items-center gap-1 font-medium text-[11px] text-[#C8F0DC]">
          <Check className="h-3 w-3" />
          Delivered
        </span>
      );
  }
};

const emptyMessages: ChatMessage[] = [];
export const ConversationsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get('thread');
  const { data: conversations = [], isLoading: loadingConversations, isFetching } = useQuery({
    queryKey: ['conversations'],
    queryFn: familyService.getConversations,
    refetchOnMount: query => requested && !query.state.data?.some(c => c.id === requested) ? 'always' : true,
  });

  const home = useFamilyHome();
  const selfId = home?.user.id ?? CURRENT_USER_ID;
  const onlinePeer = (ids: string[]) => ids.some(id => id !== selfId && home?.online?.has(id));
  const selfName = home?.user.name || (home ? 'You' : demoSelf.name);
  // Never let a stale or inaccessible thread address a different recipient.
  const activeConversation = requested ? conversations.find(c => c.id === requested) : conversations[0];
  const selectedId = activeConversation?.id ?? '';
  const { attachment, setAttachment, recording, record, picker, choose } = useAttachment(selectedId);
  const mobileShowThread = Boolean(searchParams.get('thread'));
  const inThread = useCompactChat() && mobileShowThread;
  const chat = React.useRef<HTMLDivElement>(null);
  // Lazy routes can mount after the shell has scrolled its shorter placeholder.
  React.useLayoutEffect(() => {
    if (!requested || inThread || !chat.current) return;
    const frame = requestAnimationFrame(() => {
      const element = chat.current;
      if (!element) return;
      const bar = document.querySelector('.site-header')?.clientHeight ?? 0;
      const top = element.getBoundingClientRect().top + window.scrollY - bar - 12;
      window.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [inThread, requested]);
  // Safari and Chrome can shrink only the visual viewport when typing.
  React.useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const el = chat.current;
    if (!inThread || !viewport || !el) return;
    function fit() {
      if (!viewport || !el || viewport.scale !== 1) return;
      el.style.setProperty('--chat-height', viewport.height + 'px');
      el.style.setProperty('--chat-top', viewport.offsetTop + 'px');
    }
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
      el.style.removeProperty('--chat-height');
      el.style.removeProperty('--chat-top');
    };
  }, [inThread]);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [drafts, setDrafts] = React.useState<Record<string, string>>({});
  const [replies, setReplies] = React.useState<Record<string, ChatMessage | null>>({});
  const draft = drafts[selectedId] ?? '';
  const replyingTo = replies[selectedId];
  const setDraft = (value: string) => setDrafts(prev => ({ ...prev, [selectedId]: value }));
  const setReplyingTo = (value: ChatMessage | null) => setReplies(prev => ({ ...prev, [selectedId]: value }));
  const [playingVoiceId, setPlayingVoiceId] = React.useState<string | null>(null);
  const [translatedIds, setTranslatedIds] = React.useState<Record<string, boolean>>({});
  const [localMessagesByThread, setLocalMessagesByThread] = React.useState<
    Record<string, ChatMessage[]>
  >({});

  const simulatedOffline = useAppPreferences(s => s.simulatedOffline);
  const setNetworkSyncState = useAppPreferences(s => s.setNetworkSyncState);
  const setPendingCount = useAppPreferences(s => s.setPendingCount);
  const startOutgoingCall = useCallStore(s => s.startOutgoingCall);
  const pushToast = useToastStore(s => s.pushToast);

  const queries = useQueryClient();
  const { data: history, isLoading: openingMessages } = useQuery({
    queryKey: ['messages', selectedId],
    enabled: !!selectedId,
    queryFn: ({ queryKey }) => familyService.getMessageHistory(
      selectedId, queries.getQueryData(queryKey), queries.getQueryData(['members']),
    ),
  });
  const fetchedMessages = history?.items ?? emptyMessages;


  const messages = React.useMemo(() => {
    const extras = localMessagesByThread[selectedId] ?? [];
    const byId = new Map<string, ChatMessage>();
    for (const m of fetchedMessages) byId.set(m.id, m);
    const sentOps = new Set(
      fetchedMessages.map(m => m.operationId).filter((op): op is string => Boolean(op)),
    );
    for (const m of extras) {
      if (!byId.has(m.id) && !(m.operationId && sentOps.has(m.operationId)) && !sentOps.has(m.id)) {
        byId.set(m.id, m);
      }
    }
    return Array.from(byId.values());
  }, [fetchedMessages, localMessagesByThread, selectedId]);

  const messageList = React.useRef<HTMLDivElement>(null);
  const latest = messages.at(-1)?.id;
  React.useLayoutEffect(() => {
    const list = messageList.current;
    if (!list || !latest) return;
    const toLatest = () => { list.scrollTop = list.scrollHeight; };
    toLatest();
    if (!inThread) return;
    // Keep the latest message visible when the keyboard changes the viewport.
    let pinned = true;
    const track = () => { pinned = list.scrollHeight - list.clientHeight - list.scrollTop < 32; };
    const observer = new ResizeObserver(() => { if (pinned) toLatest(); });
    observer.observe(list);
    const rows = list.querySelector('.message-rows');
    if (rows) observer.observe(rows);
    list.addEventListener('scroll', track, { passive: true });
    return () => {
      observer.disconnect();
      list.removeEventListener('scroll', track);
    };
  }, [inThread, latest, selectedId, activeConversation?.id]);

  const debouncedSearch = useDebouncedValue(searchQuery, 200);
  const filteredConversations = React.useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) || c.lastMessagePreview.toLowerCase().includes(q),
    );
  }, [conversations, debouncedSearch]);

  // Synchronize queued offline messages when returning online
  React.useEffect(() => {
    if (home || simulatedOffline || !navigator.onLine) return;
    const queued = messages.filter((m) => m.deliveryState === 'queued_offline');
    if (queued.length === 0) return;

    setNetworkSyncState('syncing');
    const timer = window.setTimeout(() => {
      setLocalMessagesByThread((prev) => ({
        ...prev,
        [selectedId]: (prev[selectedId] ?? []).map((m) =>
          m.deliveryState === 'queued_offline' ? { ...m, deliveryState: 'delivered' } : m,
        ),
      }));
      setPendingCount(0);
      setNetworkSyncState('online');
      pushToast('Queued offline messages delivered.', 'success');
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [simulatedOffline, messages, selectedId, setNetworkSyncState, setPendingCount, pushToast]);

  const selectConversation = (id: string) => {
    setSearchParams({ thread: id });
  };

  const updateMessageState = (msgId: string, nextState: MessageDeliveryState) => {
    setLocalMessagesByThread((prev) => ({
      ...prev,
      [selectedId]: (prev[selectedId] ?? []).map((m) =>
        m.id === msgId ? { ...m, deliveryState: nextState } : m,
      ),
    }));
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim() || (attachment ? attachment.type === 'voice' ? 'Voice note' : 'Photo' : '');
    if (!text || !activeConversation) return;

    const isOffline = simulatedOffline || !navigator.onLine;
    const newMsg: ChatMessage = {
      id: crypto.randomUUID(),
      attachments: attachment ? [attachment] : undefined,
      conversationId: activeConversation.id,
      senderId: selfId,
      senderName: selfName,
      text,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      deliveryState: isOffline ? 'queued_offline' : 'sending',
      encrypted: true,
      savedLocally: true,
      replyTo: replyingTo
        ? {
            messageId: replyingTo.id,
            senderName: replyingTo.senderName,
            excerpt: replyingTo.text.slice(0, 60),
          }
        : undefined,
      reactions: [],
    };

    setLocalMessagesByThread((prev) => ({
      ...prev,
      [activeConversation.id]: [...(prev[activeConversation.id] ?? []), newMsg],
    }));
    setDraft('');
    setReplyingTo(null);
    setAttachment(undefined);
    await deliver(newMsg, isOffline);
  };

  async function deliver(message: ChatMessage, offline: boolean) {
    const id = message.conversationId;
    try {
      const saved = isLiveSession()
        ? await familyService.sendLiveMessage(message, offline)
        : { ...message, deliveryState: offline ? 'queued_offline' as const : 'delivered' as const };
      if (!home) await familyService.saveLocalMessage(saved);
      setLocalMessagesByThread(prev => ({
        ...prev, [id]: (prev[id] ?? []).map(m => m.id === message.id ? saved : m),
      }));
      if (offline) {
        setPendingCount(1);
        setNetworkSyncState('offline');
        pushToast('Saved on this device until you reconnect.', 'info');
      }
    } catch {
      updateMessageState(message.id, 'failed');
      pushToast('Message not confirmed. Retry when connected.', 'warning');
    }
  }

  const handleToggleReaction = (msgId: string, emoji: string) => {
    setLocalMessagesByThread((prev) => {
      const existing = prev[selectedId] ?? fetchedMessages;
      return {
        ...prev,
        [selectedId]: existing.map((m) => {
          if (m.id !== msgId) return m;
          const already = m.reactions.some(
            (r) => r.memberId === selfId && r.emoji === emoji,
          );
          return {
            ...m,
            reactions: already
              ? m.reactions.filter((r) => !(r.memberId === selfId && r.emoji === emoji))
              : [...m.reactions, { emoji, memberId: selfId, memberName: selfName }],
          };
        }),
      };
    });
  };

  // Keep the conversation tree stable while typing or filtering the sidebar.
  const rows = React.useMemo(() => messages.map((msg) => {
    const isSelf = msg.senderId === selfId;
    const isVoicePlaying = playingVoiceId === msg.id;

    return (
      <div
        key={msg.id}
        className={`message-arrival flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
      >
        <div
          className={`max-w-[85%] rounded-[18px] px-4 py-3.5 sm:max-w-[72%] ${
            isSelf
              ? 'border border-[var(--room-accent)]/35 bg-gradient-to-br from-[#aa6130] to-[#83431c] text-[var(--room-text)] shadow-[0_8px_24px_rgba(0,0,0,0.28)]'
              : 'border border-[var(--room-accent)]/40 bg-[var(--room-paper)] text-[var(--room-ink)] shadow-[0_10px_28px_rgba(0,0,0,0.25)]'
          }`}
        >
          {!isSelf && (
            <p className="mb-1 text-xs font-semibold text-[var(--accent-terracotta)]">
              {msg.senderName}
            </p>
          )}

          {msg.replyTo && (
            <div className="mb-2 rounded-[var(--radius-xs)] border-l-2 border-[var(--accent-terracotta)] bg-[var(--bg-surface-warm)] text-[var(--ink-primary)] px-2.5 py-1.5 text-xs">
              <span className="font-semibold">{msg.replyTo.senderName}: </span>
              <span className="text-[var(--ink-secondary)]">{msg.replyTo.excerpt}</span>
            </div>
          )}

          <p className="text-[15px] leading-relaxed">{msg.text}</p>

          {/* Optional User-Initiated AI Translation for non-English family messages */}
          {msg.senderId === 'member-aaji' && msg.id === 'msg-a1' && (
            <div className="mt-2.5">
              {!translatedIds[msg.id] ? (
                <button
                  type="button"
                  onClick={() =>
                    setTranslatedIds((prev) => ({ ...prev, [msg.id]: true }))
                  }
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--accent-plum-soft)] px-3 py-1 text-[11px] font-medium text-[var(--accent-plum)] hover:opacity-85"
                >
                  <Sparkles className="h-3 w-3" />
                  Translate Marathi → English (AI)
                </button>
              ) : (
                <div className="rounded-[var(--radius-sm)] border border-[var(--accent-plum)]/25 bg-[var(--accent-plum-soft)] p-2.5 text-xs">
                  <p className="font-semibold text-[var(--accent-plum)]">
                    AI Translation · Marathi → English
                  </p>
                  <p className="mt-1 text-[var(--room-ink)]">
                    “Dear, today I offered the hibiscus flowers from the garden in
                    prayer. I missed you very much.”
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Attachments */}
          {msg.attachments?.map((att) => (
            <div key={att.id} className="mt-2.5">
              {att.type === 'photo' && att.url && (
                <figure className="conversation-message-photo overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-hairline)]">
                  <img
                    src={att.url}
                    alt={att.caption || 'Shared family photo'}
                    loading="lazy"
                    className="max-h-64 w-full object-cover"
                  />
                  {att.caption && (
                    <figcaption className="bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--ink-secondary)]">
                      {att.caption}
                    </figcaption>
                  )}
                </figure>
              )}

              {att.type === 'voice' && att.url && <audio controls preload="metadata" src={att.url} className="w-full max-w-full" />}
              {att.type === 'voice' && att.url && isLiveSession() && <VoiceTranslation url={att.url} />}
              {att.type === 'voice' && !att.url && (
                <div className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--accent-plum)]/20 bg-[var(--accent-plum-soft)] px-3.5 py-2.5">
                  <button
                    type="button"
                    aria-label={isVoicePlaying ? 'Pause voice note' : 'Play voice note'}
                    onClick={() =>
                      setPlayingVoiceId(isVoicePlaying ? null : msg.id)
                    }
                    className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--accent-plum)] text-white shadow-xs"
                  >
                    {isVoicePlaying ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="ml-0.5 h-4 w-4" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex h-5 items-center gap-0.5" aria-hidden="true">
                      {[35, 65, 90, 50, 80, 100, 60, 45, 85, 70, 40, 95, 55, 75, 45, 60].map(
                        (h, idx) => (
                          <span
                            key={idx}
                            style={{ height: `${h}%` }}
                            className={`w-1 rounded-full transition-colors ${
                              isVoicePlaying && idx < 10
                                ? 'bg-[var(--accent-plum)]'
                                : 'bg-[var(--accent-plum)]/40'
                            }`}
                          />
                        ),
                      )}
                    </div>
                    <p className="mt-1 truncate text-[11px] font-medium text-[var(--accent-plum)]">
                      {att.caption} · 0:{String(att.durationSeconds ?? 30).padStart(2, '0')}
                    </p>
                  </div>
                </div>
              )}
            </div>
          ))}

          {/* Message Footer: Timestamp, Delivery State, Quick Actions */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span
                className={`font-mono-meta text-[11px] ${
                  isSelf ? 'text-white/80' : 'text-[var(--room-ink)]/75'
                }`}
              >
                {msg.createdAt}
              </span>
              {isSelf && (
                <DeliveryBadge
                  state={msg.deliveryState}
                  onRetry={() => void deliver(msg, simulatedOffline || !navigator.onLine)}
                />
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleToggleReaction(msg.id, '💛')}
                aria-label="React with heart"
                className={`cursor-pointer rounded-full px-1.5 py-0.5 text-xs ${
                  isSelf ? 'hover:bg-white/10' : 'hover:bg-[var(--room-paper)]'
                }`}
              >
                💛
              </button>
              <button
                type="button"
                onClick={() => setReplyingTo(msg)}
                aria-label="Reply to message"
                className={`cursor-pointer rounded-full p-1 ${
                  isSelf
                    ? 'text-white/80 hover:bg-white/15 hover:text-white'
                    : 'text-[var(--room-ink)] hover:bg-[var(--room-paper)] hover:text-[var(--room-ink)]'
                }`}
              >
                <Reply className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {msg.reactions.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {msg.reactions.map((r, i) => (
                <span
                  key={`${r.memberId}-${i}`}
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${
                    isSelf
                      ? 'bg-white/12 text-white ring-1 ring-white/15'
                      : 'bg-[var(--room-text)] text-[var(--room-ink)] ring-1 ring-[var(--room-accent)]/45'
                  }`}
                >
                  {r.emoji}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }), [messages, selfId, selfName, playingVoiceId, translatedIds, selectedId, simulatedOffline]);

  return (
    <div className="mx-auto max-w-6xl px-2 pb-4 pt-1 sm:px-6 lg:px-8">
      <div ref={chat} className="chat-layout flex flex-col overflow-hidden rounded-[24px] border border-[var(--room-muted)]/22 bg-[var(--room-panel)]/25 shadow-[0_24px_70px_rgba(0,0,0,0.45)] md:flex-row">
      {/* Left Pane: Conversation List (Dusk Glass) */}
      <section
        aria-label="Conversation list"
        className={`flex w-full flex-col border-r border-white/10 bg-[var(--room-panel)]/75 text-[var(--room-text)] md:w-80 lg:w-88 ${
          mobileShowThread ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="chat-intro border-b border-white/10 p-4 sm:p-5">
          {!inThread && <ParticleSlot />}
          <h1 className="font-display text-2xl font-medium text-[var(--room-text)]">
            Conversations
          </h1>
          <p className="mt-0.5 text-xs text-[var(--room-muted)]/75">
            {home ? 'Private, encrypted family rooms' : 'Demo chats · Saved in this browser'}
          </p>

          <div className="relative mt-3.5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--room-muted)]/65" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search people or messages…"
              aria-label="Search conversations"
              className="min-h-10 w-full rounded-full border border-white/15 bg-black/25 pl-9 pr-3 text-sm text-[var(--room-text)] placeholder:text-[var(--room-muted)]/55"
            />
          </div>
        </div>

        <div className="flex-1 divide-y divide-white/8 overflow-y-auto">
          {loadingConversations ? (
            <div className="p-4">
              <ListRowsSkeleton count={4} />
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<Search size={20} />}
                title="No conversations found"
                description={searchQuery.trim() ? `No rooms match “${searchQuery}”.` : 'Start a private family room to begin chatting.'}
              />
              {home && <Link className="glass-link" to="/family">Choose a family member</Link>}
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const isSelected = conv.id === selectedId;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => selectConversation(conv.id)}
                  className={`flex w-full cursor-pointer items-start gap-3 px-4 py-4 text-left transition-colors ${
                    isSelected
                      ? 'bg-[var(--room-accent)]/20 ring-1 ring-inset ring-[var(--room-accent)]/35'
                      : 'hover:bg-white/8'
                  }`}
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--room-accent)]/20 text-xs font-semibold text-[var(--room-muted)]">
                    {conv.title.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-[var(--room-text)]">
                        {conv.title}
                      </p>
                      <span className="shrink-0 font-mono-meta text-[11px] text-[var(--room-muted)]/70">
                        {conv.kind === 'direct' && home ? (onlinePeer(conv.participantIds) ? 'Online' : '') : conv.lastMessageAt}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-[var(--room-muted)]/75">
                      {conv.lastMessagePreview}
                    </p>
                  </div>
                  {conv.unreadCount > 0 && (
                    <span className="mt-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#E0463A] px-1.5 text-[11px] font-semibold text-white">
                      {conv.unreadCount}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Right Pane: Active Thread (Warm Tea Veranda Hearth Glass) */}
      <section
        aria-label="Active conversation"
        className={`flex min-w-0 flex-1 flex-col bg-[var(--room-panel)]/40 text-[var(--room-text)] ${
          mobileShowThread ? 'flex' : 'hidden md:flex'
        }`}
      >
        {activeConversation ? (
          <>
            {/* Thread Header */}
            <header className="flex items-center justify-between border-b border-white/10 bg-black/20 px-4 py-3.5 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => { setSearchParams({}); }}
                  aria-label="Back to conversations"
                  className="chat-back inline-flex min-h-10 min-w-10 items-center justify-center rounded-full text-[var(--room-muted)] hover:bg-white/10 md:hidden"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                {inThread && <ParticleSlot className="thread-particles" />}
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <h2 className="font-display truncate text-lg font-medium text-[var(--room-text)]">
                      {activeConversation.title}
                    </h2>
                    {!home && (
                      <span className="hidden rounded-full border border-[var(--room-accent)]/30 bg-[var(--room-accent)]/15 px-2.5 py-0.5 text-[10px] font-medium text-[var(--room-muted)] sm:inline-block">
                        Tea Veranda
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-[#9FD1B9]">
                    {home && <Lock className="h-3 w-3 shrink-0" />}
                    <span className="truncate">{activeConversation.kind === 'direct' && onlinePeer(activeConversation.participantIds) && 'Online · '}{home ? 'Private to your family' : 'Demo · '+demoSelf.name}{activeConversation.topic ? <span className="hidden lg:inline"> · {activeConversation.topic}</span> : null}</span>
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  aria-label={`Voice call ${activeConversation.title}`}
                  onClick={() =>
                    startOutgoingCall(
                      'voice',
                      activeConversation.title,
                      activeConversation.participantIds,
                      activeConversation.id,
                    )
                  }
                  className="inline-flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-full border border-white/12 bg-white/5 text-[var(--room-text)] transition hover:bg-white/15"
                >
                  <Phone className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Video call ${activeConversation.title}`}
                  onClick={() =>
                    startOutgoingCall(
                      'video',
                      activeConversation.title,
                      activeConversation.participantIds,
                      activeConversation.id,
                    )
                  }
                  className="inline-flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-full border border-[var(--room-accent)]/35 bg-[var(--room-accent)]/20 text-[var(--room-text)] transition hover:bg-[var(--room-accent)]/35"
                >
                  <Video className="h-4 w-4" />
                </button>
              </div>
            </header>

            {/* Messages Area */}
            <div ref={messageList} className="message-scroll flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
              {openingMessages && !messages.length && <ListRowsSkeleton count={3} />}
              {!openingMessages && messages.length === 0 && (
                <div className="flex h-full min-h-[200px] items-center justify-center">
                  <EmptyState
                    icon={<Lock className="h-5 w-5" />}
                    title="No messages yet"
                    description={home ? 'Messages here are end-to-end encrypted between your family’s devices.' : 'Send a message and switch demo profiles to reply.'}
                  />
                </div>
              )}
              {!!messages.length && <div className="message-rows space-y-4">{rows}</div>}
            </div>

            {/* Reply Banner */}
            {replyingTo && (
              <div className="flex items-center justify-between border-t border-white/10 bg-black/30 px-4 py-2 text-xs">
                <span className="truncate text-[var(--room-muted)]">
                  Replying to <strong className="text-[var(--room-muted)]">{replyingTo.senderName}</strong>: “{replyingTo.text}”
                </span>
                <button
                  type="button"
                  onClick={() => setReplyingTo(null)}
                  aria-label="Cancel reply"
                  className="p-1 text-[var(--room-muted)]/75 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {attachment && <div className="flex items-center justify-between gap-3 px-4 py-2">
              {attachment.type === 'photo' ? <img src={attachment.url} className="h-16 rounded-lg" alt="Photo preview" />
                : <audio className="min-w-0" controls src={attachment.url} />}
              <button type="button" aria-label="Remove attachment" onClick={() => setAttachment(undefined)}><X /></button>
            </div>}
            <input hidden type="file" accept="image/*" ref={picker} onChange={e => {
              void choose(e.target.files?.[0]); e.target.value = '';
            }} />
            {/* Composer */}
            <form
              onSubmit={handleSendMessage}
              className="flex items-center gap-2 border-t border-white/10 bg-black/25 px-3 py-3 sm:px-5"
            >
              <button
                type="button"
                onClick={record}
                aria-label={recording ? 'Stop recording' : 'Record voice note'}
                title="Record a voice note"
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full text-[var(--room-muted)] hover:bg-white/10"
              >
                <Mic className={recording ? 'h-5 w-5 animate-pulse text-red-400' : 'h-5 w-5'} />
              </button>
              <button
                type="button"
                onClick={() => picker.current?.click()}
                disabled={recording}
                aria-label="Attach photo"
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full text-[var(--room-muted)] hover:bg-white/10"
              >
                <ImageIcon className="h-5 w-5" />
              </button>
              <label htmlFor="chat-composer" className="sr-only">
                Write a message
              </label>
              <input
                id="chat-composer" maxLength={1800}
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={
                  simulatedOffline
                    ? 'Offline — message will be saved & queued…'
                    : inThread ? 'Message…' : `Write to ${activeConversation.title}…`
                }
                className="min-h-11 min-w-0 flex-1 rounded-full border border-white/18 bg-black/30 px-4 text-sm text-[var(--room-text)] placeholder:text-[var(--room-muted)]/55"
              />
              <button
                type="submit"
                disabled={recording || (!draft.trim() && !attachment)}
                aria-label="Send message"
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full bg-gradient-to-br from-[var(--room-accent)] to-[var(--accent-terracotta)] text-white shadow transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-4.5 w-4.5" />
              </button>
            </form>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <Sparkles className="h-8 w-8 text-[var(--accent-terracotta)]" />
            <p className="mt-2 font-display text-xl" role="status">{isFetching ? 'Opening chats…'
              : requested ? 'This chat is unavailable in this family.' : 'Choose a family conversation'}</p>
            {inThread && <button type="button" className="glass-link mt-4" onClick={() => setSearchParams({})}>Back to chats</button>}
          </div>
        )}
      </section>
      </div>
    </div>
  );
};


