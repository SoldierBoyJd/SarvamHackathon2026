import { FamilySwitcher, Inbox, useFamilyHome } from './FamilyGate';
import { RoomIntro } from '@/components/scene/RoomIntro';
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Clock,
  Globe,
  MessageCircle,
  Phone,
  Shield,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { BRAND } from '@/config/brand';
import { familyService } from '@/services/familyService';
import { directChat, apnaaApi, ensureLiveContext, isLiveSession } from '@/services/apnaaApi';
import { Avatar } from '@/components/media/Avatar';
import { CardGridSkeleton } from '@/components/feedback/Skeleton';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Button } from '@/components/ui/Button';
import { useCallStore } from '@/features/calls/callStore';
import { useToastStore } from '@/components/feedback/Toast';
import type { FamilyMember, MemberRole } from '@/types/domain';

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
  const { startOutgoingCall } = useCallStore();
  const { pushToast } = useToastStore();

  const { data: members = [], isLoading: loadingMembers } = useQuery({
    queryKey: ['members'],
    queryFn: familyService.getMembers,
  });

  const [selectedMemberId, setSelectedMemberId] = React.useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [inviteName, setInviteName] = React.useState('');
  const [inviteRelation, setInviteRelation] = React.useState('');
  const [inviteRecipient, setInviteRecipient] = React.useState('');
  const [inviteBusy, setInviteBusy] = React.useState(false);
  const [createdInviteId, setCreatedInviteId] = React.useState('');
  const live = isLiveSession();

  const home = useFamilyHome();
  const selfId = home?.user.id ?? 'member-aarav';
  const queries = useQueryClient();
  async function messageMember(target: string) {
    if (!home) return navigate('/conversations');
    try {
      const chat = await directChat(target);
      await queries.invalidateQueries({ queryKey: ['conversations'] });
      navigate('/conversations?thread=' + chat.id);
    } catch { pushToast('Could not open the conversation. Try again.', 'warning'); }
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

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteName.trim()) return;
    if (!live) {
      setInviteOpen(false);
      pushToast(`Private invitation link created for ${inviteName.trim()}.`, 'success');
      setInviteName('');
      setInviteRelation('');
      return;
    }
    const recipientId = inviteRecipient.trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(recipientId)) {
      pushToast('Enter a valid recipient User ID (UUID).', 'warning');
      return;
    }
    setInviteBusy(true);
    try {
      const ctx = await ensureLiveContext();
      const inv = await apnaaApi.inviteMember(ctx.familyId, recipientId);
      setCreatedInviteId(inv.id);
      const link = `${location.origin}/family?invite=${inv.id}`;
      const copied = await navigator.clipboard?.writeText(link).then(() => true, () => false);
      pushToast(copied ? 'Invitation created and link copied.' : 'Invitation created. Copy the link below.', 'success');
      setInviteName('');
      setInviteRelation('');
      setInviteRecipient('');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not create invitation.', 'warning');
    } finally {
      setInviteBusy(false);
    }
  };

  return (
    <div className="animate-calm-enter mx-auto max-w-6xl px-4 py-4 sm:px-6 lg:px-10 lg:py-6">
      <RoomIntro caption="Family constellation" title={home?.active.name ?? BRAND.defaultFamilyName}
        description={live ? `${members.length} family members` : `${members.length} family members across ${BRAND.defaultFamilyOrigin}`}>
        {(!home || members.some(m => m.id === selfId && m.role === 'guardian')) && <Button
          variant="primary"
          icon={<UserPlus className="h-4 w-4" />}
          onClick={() => setInviteOpen(true)}
        >
          Invite Family Member
        </Button>}
      </RoomIntro>

      <div className="mt-7 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {home && <div className="lg:col-span-12 space-y-3">
          <FamilySwitcher />
          <Inbox userId={home.user.id} openFamily={home.openFamily} />
        </div>}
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
                          isOnline={member.isOnline}
                          showStatus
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

                      {member.id !== 'member-aarav' && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Message ${member.preferredName}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate('/conversations');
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
                    isOnline={selectedMember.isOnline}
                    showStatus
                  />
                  <div>
                    <p className="text-[11px] font-semibold tracking-wider text-[var(--accent-terracotta)] uppercase">
                      {selectedMember.relationshipLabel}
                    </p>
                    <h2 className="font-display text-2xl font-medium text-[var(--room-ink)]">
                      {selectedMember.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--room-ink)]">
                      {selectedMember.isOnline ? `Active in ${BRAND.name}` : 'Quietly offline'}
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
                    {ROLE_LABELS[selectedMember.role]} · {selectedMember.verifiedDeviceCount} verified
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
            </div>
          </aside>
        )}
      </div>

      {inviteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Invite a family member"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-overlay)] p-4"
        >
          <form
            onSubmit={handleSendInvite}
            className="w-full max-w-md rounded-[var(--radius-lg)] bg-[var(--bg-surface)] p-6 text-[var(--ink-primary)] shadow-[var(--shadow-elevated)]"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-medium">Invite to Family Home</h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setInviteOpen(false)}
                className="rounded-full p-2 text-[var(--ink-muted)] hover:bg-[var(--bg-surface-warm)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
              Invitations expire after 48 hours and require your confirmation before the member
              can view encrypted family spaces.
            </p>

            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="inv-name" className="block text-xs font-medium text-[var(--ink-secondary)]">
                  Relative’s Name
                </label>
                <input
                  id="inv-name"
                  required
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="e.g. Kavita Mavshi"
                  className="mt-1 min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--border-medium)] bg-[var(--bg-canvas)] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="inv-rel" className="block text-xs font-medium text-[var(--ink-secondary)]">
                  Relationship Label
                </label>
                <input
                  id="inv-rel"
                  value={inviteRelation}
                  onChange={(e) => setInviteRelation(e.target.value)}
                  placeholder="e.g. Aunt · Mumbai"
                  className="mt-1 min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--border-medium)] bg-[var(--bg-canvas)] px-3 text-sm"
                />
              </div>
              {live && (
                <div>
                  <label htmlFor="inv-uid" className="block text-xs font-medium text-[var(--ink-secondary)]">
                    Recipient User ID (UUID)
                  </label>
                  <input
                    id="inv-uid"
                    required
                    value={inviteRecipient}
                    onChange={(e) => setInviteRecipient(e.target.value)}
                    placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                    className="mt-1 min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--border-medium)] bg-[var(--bg-canvas)] px-3 font-mono text-xs"
                  />
                  {home?.user.id && (
                    <p className="mt-1.5 text-[11px] text-[var(--ink-muted)]">
                      Your User ID: <code className="select-all">{home.user.id}</code>
                    </p>
                  )}
                </div>
              )}
              {createdInviteId && (
                <div className="rounded-[var(--radius-md)] border border-[var(--border-medium)] bg-[var(--bg-surface-warm)] p-3 text-xs">
                  <p className="font-medium">Invitation created:</p>
                  <code className="mt-1 block break-all select-all">{`${location.origin}/family?invite=${createdInviteId}`}</code>
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => { setCreatedInviteId(''); setInviteOpen(false); }}>
                Close
              </Button>
              <Button type="submit" variant="primary" disabled={inviteBusy}>
                {inviteBusy ? 'Creating…' : 'Create Private Invite'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
