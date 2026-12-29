import { demoSelf } from '@/demo/accounts';
import { InvitationModal, InviteSomeone, JoinPanel, InvitationManager } from './Invitations';
import { FamilySwitcher, Onboarding, useFamilyHome } from './FamilyGate';
import { RoomIntro } from '@/components/scene/RoomIntro';
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Clock,
  Globe,
  MessageCircle,
  Pencil,
  Phone,
  Settings,
  Shield,
  UserMinus,
  UserPlus,
  Video,
} from 'lucide-react';
import { BRAND } from '@/config/brand';
import { familyService } from '@/services/familyService';
import { apnaaApi, isLiveSession } from '@/services/apnaaApi';
import { Avatar } from '@/components/media/Avatar';
import { CardGridSkeleton } from '@/components/feedback/Skeleton';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Button } from '@/components/ui/Button';
import { useCallStore } from '@/features/calls/callStore';
import { useToastStore } from '@/components/feedback/Toast';
import type { Conversation, FamilyMember, MemberRole } from '@/types/domain';
import { FamilyManagement, type FamilyAction } from './FamilyManagement';

const ROLE_LABELS: Record<MemberRole, string> = {
  elder: 'Family Elder',
  guardian: 'Household Guardian',
  member: 'Family Member',
  young_member: 'Younger Member',
};

function getLocalCityTime(timezone: string): string {
  try {
    const iana = timezone.includes('GMT') ? 'Europe/London' : 'Asia/Kolkata';
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: iana,
    }).format(new Date());
  } catch {
    return timezone;
  }
}

export const FamilyPage: React.FC = () => {
  const navigate = useNavigate();
  const startOutgoingCall = useCallStore(s => s.startOutgoingCall);
  const { pushToast } = useToastStore();

  const { data: members = [], isLoading: loadingMembers } = useQuery({
    queryKey: ['members'],
    queryFn: familyService.getMembers,
  });

  const [selectedMemberId, setSelectedMemberId] = React.useState<string | null>(null);
  const [panel, setPanel] = React.useState<'create'|'invite'>();
  const [action, setAction] = React.useState<FamilyAction>();
  const [tab, setTab] = React.useState<'members'|'invitations'|'requests'>(() =>
    location.search.includes('invite=') ? 'invitations' : 'members');
  const live = isLiveSession();

  const home = useFamilyHome();
  const selfId = home?.user.id ?? demoSelf.id;
  const queries = useQueryClient();
  const latestOpen = React.useRef(0);
  React.useEffect(() => () => { latestOpen.current++; }, [home?.active.id]);
  async function messageMember(target: string) {
    const attempt = ++latestOpen.current;
    const person = members.find(m => m.id === target);
    if (!person || target === selfId) return;
    try {
      const queryKey = ['conversations'];
      const list = await queries.fetchQuery({ queryKey, queryFn: familyService.getConversations });
      if (attempt !== latestOpen.current) return;
      let thread = list.find(c => c.kind === 'direct' && c.participantIds.length === 2 &&
        c.participantIds.includes(selfId) && c.participantIds.includes(target));
      if (!thread && home) {
        const chat = await apnaaApi.createConversation(home.active.id, 'direct', [selfId, target]);
        if (attempt !== latestOpen.current) return;
        thread = {
          id: chat.id, kind: 'direct', participantIds: chat.participant_ids, title: person.name,
          unreadCount: 0, encrypted: true, lastMessageAt: '', lastMessagePreview: 'End-to-end encrypted',
          lastMessageState: 'delivered',
        };
        const created = thread;
        queries.setQueryData<Conversation[]>(queryKey, old => [created, ...(old ?? []).filter(c => c.id !== chat.id)]);
      }
      if (!thread) throw new Error('missing_thread');
      navigate('/conversations?thread=' + encodeURIComponent(thread.id));
    } catch {
      if (attempt === latestOpen.current) pushToast('Could not open the conversation. Try again.', 'warning');
    }
  }

  React.useEffect(() => {
    if (!selectedMemberId && members.length > 0) {
      const aaji = members.find((m) => m.id === 'member-aaji') ?? members[0];
      setSelectedMemberId(aaji.id);
    }
  }, [members, selectedMemberId]);

  const selectedMember: FamilyMember | undefined =
    members.find((m) => m.id === selectedMemberId) ?? members[0];

  const elders = members.filter((m) => m.role === 'elder');
  const guardians = members.filter((m) => m.role === 'guardian');
  const younger = members.filter((m) => m.role === 'member' || m.role === 'young_member');

  const generations = [
    { label: 'Elders · Roots of the Home', list: elders },
    { label: 'Parents · Household Guardians', list: guardians },
    { label: 'Siblings & Partners', list: younger },
  ].filter((g) => g.list.length > 0);

  const myRole = home && members.find(m => m.id === selfId)?.familyRole;
  const owner = myRole === 'owner';
  const admin = owner || myRole === 'administrator';
  const canRemove = selectedMember && selectedMember.id !== selfId &&
    (selectedMember.familyRole === 'member' ? admin : selectedMember.familyRole === 'administrator' && owner);
  const pending = useQuery({ queryKey: ['manage', home?.active.id], queryFn: () => apnaaApi.manage(home!.active.id),
    enabled: admin });
  return (
    <div className="animate-calm-enter mx-auto max-w-6xl px-4 py-4 sm:px-6 lg:px-10 lg:py-6">
      <RoomIntro caption="Family constellation" title={home?.active.name ?? BRAND.defaultFamilyName}
        description={live ? `${members.length} family member${members.length === 1 ? '' : 's'}` : `${members.length} family members across ${BRAND.defaultFamilyOrigin}`}>
        {admin && <div className="family-actions flex flex-wrap gap-2">
          <Button variant="primary" icon={<UserPlus size={16} />} onClick={() => setPanel('invite')}>
            Invite Family Member
          </Button>
          <Button icon={<Settings size={16} />} onClick={() => setAction({ kind: 'manage' })}>
            Manage family
          </Button>
        </div>}
      </RoomIntro>

      <button className="glass-link mt-4" onClick={() => navigate('/roots')}>Our Roots · Family tree & traditions</button>
      <div className="mt-7 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {home && <div className="lg:col-span-12 space-y-3">
          <FamilySwitcher />
          <div className="invite-ui">
            <div className="invite-tabs">
              <button aria-pressed={tab === 'members'} onClick={() => setTab('members')}>Members</button>
              <button aria-pressed={tab === 'invitations'} onClick={() => setTab('invitations')}>Join &amp; invitations</button>
              {admin && <button aria-pressed={tab === 'requests'} onClick={() => setTab('requests')}>Requests ({pending.data?.requests.length ?? 0})</button>}
              <button onClick={() => setPanel('create')}>+ Create home</button>
            </div>
            {tab === 'invitations' && <JoinPanel user={home.user} openFamily={home.openFamily} />}
            {admin && tab !== 'members' && <InvitationManager family={home.active} requests={tab === 'requests'} />}
          </div>
        </div>}
        {(!home || tab === 'members') && <>
        {/* Left: Generational Constellation Nodes */}
        <div className="space-y-5 lg:col-span-7">
          {loadingMembers ? (
            <CardGridSkeleton count={3} />
          ) : generations.length === 0 ? (
            <EmptyState
              icon={<UserPlus className="h-5 w-5" />}
              title="Your family circle is empty"
              description="Invite your parents, elders, or siblings to join your private digital home."
            />
          ) : generations.map((gen) => (
            <section
              key={gen.label}
              aria-label={gen.label}
              className="rounded-[22px] border border-white/12 bg-[var(--room-panel)]/70 p-4 backdrop-blur-md sm:p-5"
            >
              <p className="text-[11px] font-semibold tracking-wider text-[var(--room-accent)]/85 uppercase">
                {gen.label}
              </p>

              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {gen.list.map((member) => {
                  const isSelected = selectedMember?.id === member.id;
                  const cityTime = getLocalCityTime(member.timezone);
                  return (
                    <div
                      key={member.id}
                      onClick={() => setSelectedMemberId(member.id)}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedMemberId(member.id);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      className={`group flex cursor-pointer items-center justify-between gap-3 rounded-[16px] border p-3 transition-all ${
                        isSelected
                          ? 'border-[var(--room-accent)]/70 bg-gradient-to-r from-[#834824]/90 to-[var(--room-panel)]/90 shadow-[0_0_24px_rgba(248,176,116,0.22)]'
                          : 'border-white/10 bg-black/25 hover:border-white/25 hover:bg-white/8'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar
                          name={member.name}
                          initials={member.initials}
                          accentColor={member.accentColor}
                          size="md"
                          isOnline={home ? home.online?.has(member.id) : member.isOnline}
                          showStatus={!home || !!home.online}
                        />
                        <div className="min-w-0">
                          <p className="truncate font-display text-xl font-medium text-[var(--room-text)]">
                            {member.preferredName}
                          </p>
                          <p className="truncate text-[11px] text-[var(--room-accent)]">
                            {member.relationshipLabel}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[var(--room-muted)]/70">
                            <Clock className="h-3 w-3 shrink-0 text-[var(--room-accent)]/80" />
                            <span className="truncate">
                              {member.city} · {cityTime}
                            </span>
                          </p>
                        </div>
                      </div>

                      {member.id !== selfId && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Message ${member.preferredName}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              void messageMember(member.id);
                            }}
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/12 bg-white/8 text-[var(--room-text)] transition hover:bg-white/18"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Call ${member.preferredName}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              startOutgoingCall('voice', member.preferredName, [
                                selfId,
                                member.id,
                              ]);
                            }}
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[var(--accent-terracotta)] text-white transition hover:bg-[var(--accent-terracotta-hover)]"
                          >
                            <Phone className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        {/* Right: Focused Parchment Member Card */}
        {selectedMember && (
          <aside className="lg:sticky lg:top-20 lg:col-span-5">
            <div className="rounded-[24px] border border-[var(--room-accent)]/35 bg-[var(--room-paper)] p-6 text-[var(--room-ink)] shadow-[0_24px_60px_rgba(0,0,0,0.48)]">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-4">
                  <Avatar
                    name={selectedMember.name}
                    initials={selectedMember.initials}
                    accentColor={selectedMember.accentColor}
                    size="lg"
                    isOnline={home ? home.online?.has(selectedMember.id) : selectedMember.isOnline}
                    showStatus={!home || !!home.online}
                  />
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <p className="text-[11px] font-semibold tracking-wider text-[var(--accent-terracotta)] uppercase">
                      {selectedMember.relationshipLabel}
                    </p>
                    <h2 className="font-display text-2xl font-medium text-[var(--room-ink)]">
                      {selectedMember.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--room-ink)]">
                      {home && !home.online ? 'Checking status…' :
                        (home ? home.online?.has(selectedMember.id) : selectedMember.isOnline)
                          ? `Active in ${BRAND.name}` : 'Quietly offline'}
                    </p>
                  </div>
                </div>
              </div>

              <p className="mt-5 font-display text-base leading-relaxed text-[var(--room-ink)]">
                “{selectedMember.bio}”
              </p>

              <div className="mt-5 space-y-2 border-t border-[var(--room-accent)]/60 pt-4 text-xs text-[var(--room-ink)]">
                <p className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-[var(--accent-terracotta)]" />
                  <span>
                    {selectedMember.city}, {selectedMember.country} · Local time{' '}
                    <strong className="text-[var(--room-ink)]">
                      {getLocalCityTime(selectedMember.timezone)}
                    </strong>
                  </span>
                </p>
                <p className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-[#3B6654]" />
                  <span>
                    {selectedMember.familyRole === 'owner' ? 'Family Owner' :
                      selectedMember.familyRole === 'administrator' ? 'Administrator' :
                      ROLE_LABELS[selectedMember.role]} · {selectedMember.verifiedDeviceCount} verified
                    device{selectedMember.verifiedDeviceCount > 1 ? 's' : ''}
                  </span>
                </p>
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5">
                {selectedMember.languages.map((lang) => (
                  <span
                    key={lang}
                    className="rounded-full border border-[var(--room-accent)] bg-[var(--room-paper)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--room-ink)]"
                  >
                    {lang}
                  </span>
                ))}
              </div>

              {selectedMember.id !== selfId && (
                <div className="mt-6 flex flex-wrap gap-2 border-t border-[var(--room-accent)]/60 pt-4">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="flex-1"
                    icon={<MessageCircle className="h-4 w-4" />}
                    onClick={() => void messageMember(selectedMember.id)}
                  >
                    Message
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    icon={<Phone className="h-4 w-4" />}
                    onClick={() =>
                      startOutgoingCall('voice', selectedMember.preferredName, [
                        selfId,
                        selectedMember.id,
                      ])
                    }
                  >
                    Voice
                  </Button>
                  <Button
                    size="sm"
                    variant="sage"
                    icon={<Video className="h-4 w-4" />}
                    onClick={() =>
                      startOutgoingCall('video', selectedMember.preferredName, [
                        selfId,
                        selectedMember.id,
                      ])
                    }
                  >
                    Video
                  </Button>
                </div>
              )}
              {(owner || canRemove) && (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--room-accent)]/60 pt-4">
                  {owner && <Button size="sm" className="flex-auto" icon={<Pencil size={15} />}
                    onClick={() => setAction({ kind: 'relationship', member: selectedMember })}>
                    Edit relationship
                  </Button>}
                  {canRemove && <Button size="sm" variant="danger" className="flex-auto" icon={<UserMinus size={16} />}
                    onClick={() => setAction({ kind: 'remove', member: selectedMember })}>
                    Remove member
                  </Button>}
                </div>
              )}
            </div>
          </aside>
        )}
        </>}
      </div>
      {home && action && <FamilyManagement action={action} owner={owner} close={() => setAction(undefined)} />}
      {home && panel && <InvitationModal title={panel === 'invite' ? 'Invite to ' + home.active.name : 'Create a family home'} close={() => setPanel(undefined)}>
        {panel === 'invite' ? <InviteSomeone family={home.active} /> :
          <div className="auth-content"><Onboarding additional user={home.user} openFamily={home.openFamily} /></div>}
      </InvitationModal>}
    </div>
  );
};
