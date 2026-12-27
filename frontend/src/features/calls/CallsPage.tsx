import { useFamilyHome } from '@/features/families/FamilyGate';
import { RoomIntro } from '@/components/scene/RoomIntro';
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Clock, Phone, ShieldCheck, Users, Video } from 'lucide-react';
import { familyService } from '@/services/familyService';
import { Avatar } from '@/components/media/Avatar';
import { ListRowsSkeleton } from '@/components/feedback/Skeleton';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Button } from '@/components/ui/Button';
import { useCallStore } from './callStore';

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

const FAMILY_ROOMS = [
  {
    id: 'kitchen-table',
    title: 'The Kitchen Table',
    subtitle: 'Full household · Pune, Bengaluru & London',
    memberIds: ['member-aarav', 'member-aaji', 'member-aai', 'member-diya'],
  },
  {
    id: 'evening-chai',
    title: 'Evening Chai with Aaji & Aai',
    subtitle: 'Warm catch-up · Pune',
    memberIds: ['member-aarav', 'member-aaji', 'member-aai'],
  },
];

export const CallsPage: React.FC = () => {
  const { startOutgoingCall } = useCallStore();
  const { data: members = [], isLoading: loadingMembers } = useQuery({
    queryKey: ['members'],
    queryFn: familyService.getMembers,
  });

  const home = useFamilyHome();
  const selfId = home?.user.id ?? 'member-aarav';
  const callableMembers = members.filter((m) => m.id !== selfId);

  return (
    <div className="animate-calm-enter mx-auto max-w-5xl px-4 py-4 sm:px-6 lg:px-10 lg:py-6">
      <RoomIntro caption="Voice & video" title={<><em>Family</em> Calls</>}
        description="Start a quiet voice call or gather everyone around the Kitchen Table.">
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-[#9FD1B9]/30 bg-[#3B6654]/25 px-3 py-1.5 text-xs font-medium text-[#A9D1BE]">
          <ShieldCheck className="h-3.5 w-3.5" />
          {home ? 'Direct family calls' : 'Demo calls'}
        </span>
      </RoomIntro>

      {/* Group Gathering Rooms */}
      {!home && <section data-room-action="group" tabIndex={-1} aria-label="Family gathering rooms" className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {FAMILY_ROOMS.map((room) => (
          <div
            key={room.id}
            className="flex flex-col justify-between rounded-[22px] border border-[var(--room-accent)]/25 bg-gradient-to-br from-[var(--room-panel)]/85 to-[var(--room-panel)]/85 p-5 text-[var(--room-text)] shadow-[0_18px_45px_rgba(0,0,0,0.45)] backdrop-blur-xl"
          >
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--room-accent)]">
                <Users className="h-4 w-4" />
                <span>{room.memberIds.length} family members</span>
              </div>
              <h2 className="font-display mt-2 text-2xl font-medium text-[var(--room-text)]">
                {room.title}
              </h2>
              <p className="mt-1 text-xs text-[var(--room-muted)]/75">{room.subtitle}</p>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                icon={<Phone className="h-4 w-4" />}
                onClick={() => startOutgoingCall('voice', room.title, room.memberIds)}
              >
                Voice Room
              </Button>
              <Button
                size="sm"
                variant="primary"
                icon={<Video className="h-4 w-4" />}
                onClick={() => startOutgoingCall('video', room.title, room.memberIds)}
              >
                Join Video
              </Button>
            </div>
          </div>
        ))}
      </section>}

      {/* Direct Call List */}
      <section
        data-room-action="direct" tabIndex={-1} aria-label="Call a family member"
        className="mt-6 rounded-[24px] border border-white/12 bg-[var(--room-panel)]/76 p-5 text-[var(--room-text)] shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl sm:p-6"
      >
        <h2 className="font-display text-xl font-medium text-[var(--room-text)]">
          Call Someone Directly
        </h2>
        <p className="mt-0.5 text-xs text-[var(--room-muted)]/75">
          Check their local time before ringing so you never wake anyone up.
        </p>

        <div className="mt-4 divide-y divide-white/8">
          {loadingMembers ? (
            <ListRowsSkeleton count={3} />
          ) : callableMembers.length === 0 ? (
            <EmptyState
              icon={<Phone className="h-5 w-5" />}
              title="No family members to call yet"
              description="Invite family members to your home to start encrypted voice and video calls."
            />
          ) : callableMembers.map((member) => (
            <div
              key={member.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-1 last:pb-1"
            >
              <div className="flex items-center gap-3.5">
                <Avatar
                  name={member.name}
                  initials={member.initials}
                  accentColor={member.accentColor}
                  size="md"
                  isOnline={member.isOnline}
                  showStatus
                />
                <div>
                  <p className="font-display text-xl font-medium text-[var(--room-text)]">
                    {member.name}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--room-muted)]/75">
                    <span className="text-[var(--room-accent)]">{member.relationshipLabel}</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3 text-[var(--room-accent)]" />
                      {member.city} · {getLocalCityTime(member.timezone)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    startOutgoingCall('voice', member.preferredName, [selfId, member.id])
                  }
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-3.5 text-xs font-medium text-[var(--room-text)] transition hover:bg-white/18"
                >
                  <Phone className="h-3.5 w-3.5" />
                  Voice
                </button>
                <button
                  type="button"
                  onClick={() =>
                    startOutgoingCall('video', member.preferredName, [selfId, member.id])
                  }
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--accent-terracotta)] px-3.5 text-xs font-medium text-white transition hover:bg-[var(--accent-terracotta-hover)]"
                >
                  <Video className="h-3.5 w-3.5" />
                  Video
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
