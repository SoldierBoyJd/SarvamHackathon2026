import { demoSelf } from '@/demo/accounts';
import { useFamilyHome } from '@/features/families/FamilyGate';
import { RoomIntro } from '@/components/scene/RoomIntro';
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Clock, Phone, UserPlus, Users, Video } from 'lucide-react';
import { apnaaApi } from '@/services/apnaaApi';
import { familyService } from '@/services/familyService';
import { InvitationModal, InviteSomeone } from '@/features/families/Invitations';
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
  const startOutgoingCall = useCallStore(state => state.startOutgoingCall);
  const [inviting, setInviting] = React.useState(false);
  const directList = React.useRef<HTMLElement>(null);
  const [group,setGroup] = React.useState(false);
  const [selected,choose] = React.useState<string[]>([]);
  const { data: members = [], isLoading: loadingMembers } = useQuery({
    queryKey: ['members'],
    queryFn: familyService.getMembers,
  });

  const home = useFamilyHome();
  const selfId = home?.user.id ?? demoSelf.id;
  const role = members.find(member => member.id === selfId)?.familyRole;
  const canInvite = home && (role === 'owner' || role === 'administrator');
  const history = useQuery({
    queryKey:['call-history',home?.active.id], queryFn:() => apnaaApi.callHistory(home!.active.id),
    enabled:!!home,
  });
  function groupCall(mode:'voice'|'video') {
    startOutgoingCall(mode,'Family call',[selfId,...selected]);
    setGroup(false);
  }
  const callableMembers = members.filter((m) => m.id !== selfId);

  return (
    <div className="animate-calm-enter mx-auto max-w-5xl px-4 py-4 sm:px-6 lg:px-10 lg:py-6">
      <RoomIntro caption="Voice & video" title={<><em>Family</em> Calls</>}
        description={home ? "Call someone directly or gather up to six people for a family conversation." : "Talk to an AI relative with your microphone or enjoy a guided conversation. Your camera preview stays on this device."}>
        <div className="family-actions flex flex-wrap gap-2">
          <Button icon={<Phone size={16}/>} onClick={() => {
            directList.current?.focus({preventScroll:true});
            directList.current?.scrollIntoView({block:'start'});
          }}>Choose someone</Button>
          {canInvite && <Button icon={<UserPlus size={16}/>} onClick={() => setInviting(true)}>
            Invite family member
          </Button>}
        </div>
      </RoomIntro>
      {inviting && canInvite && <InvitationModal title={'Invite to ' + home.active.name} close={() => setInviting(false)}>
        <InviteSomeone family={home.active}/>
      </InvitationModal>}

      {home && callableMembers.length > 1 && <section data-room-action="group" tabIndex={-1} className="family-dial">
        <div><h2>Gather the family</h2>
          <button onClick={() => setGroup(!group)} aria-expanded={group}><Users size={18}/>{group?'Cancel':'Group call'}</button>
        </div>
        {group && <>
          <p>Choose two to five people. Everyone in this group can see who’s invited.</p>
          <div>{callableMembers.map(m => <label key={m.id}>
            <input type="checkbox" checked={selected.includes(m.id)} disabled={selected.length === 5 && !selected.includes(m.id)}
              onChange={e => choose(e.target.checked?[...selected,m.id]:selected.filter(id => id!==m.id))}/>
            {m.name}
          </label>)}</div>
          <div>
            <button disabled={selected.length < 2} onClick={() => groupCall('voice')}><Phone size={17}/> Group voice</button>
            <button disabled={selected.length < 2} onClick={() => groupCall('video')}><Video size={17}/> Group video</button>
          </div>
        </>}
      </section>}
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
        ref={directList} style={{scrollMarginTop:'var(--bar-height)'}} data-room-action="direct" tabIndex={-1} aria-label="Call a family member"
        className="mt-6 rounded-[24px] border border-white/12 bg-[var(--room-panel)]/76 p-5 text-[var(--room-text)] shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl sm:p-6"
      >
        <h2 className="font-display text-xl font-medium text-[var(--room-text)]">
          Call Someone Directly
        </h2>
        <p className="mt-0.5 text-xs text-[var(--room-muted)]/75">
          {home ? 'Choose voice or video. You can change devices during the call.' : 'Preview a call with sample family members.'}
        </p>

        <div className="mt-4 divide-y divide-white/8">
          {loadingMembers ? (
            <ListRowsSkeleton count={3} />
          ) : callableMembers.length === 0 ? (
            <EmptyState
              icon={<Phone className="h-5 w-5" />}
              title="No family members to call yet"
              description={canInvite ? "Invite someone to your family to make your first call." : "Ask a family owner or administrator to invite someone."}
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
                  isOnline={home ? home.online?.has(member.id) : member.isOnline}
                  showStatus={!home || !!home.online}
                />
                <div>
                  <p className="font-display text-xl font-medium text-[var(--room-text)]">
                    {member.name}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--room-muted)]/75">
                    <span className="text-[var(--room-accent)]">{member.relationshipLabel}</span>
                    {!home && <><span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3 text-[var(--room-accent)]" />
                      {member.city} · {getLocalCityTime(member.timezone)}
                    </span></>}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    startOutgoingCall('voice', member.preferredName, [selfId, member.id])
                  }
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-3.5 text-xs font-medium text-[var(--room-text)] transition hover:bg-white/18"
                >
                  <Phone className="h-3.5 w-3.5" />
                  Voice
                </button>
                <button
                  type="button"
                  onClick={() =>
                    startOutgoingCall('video', member.preferredName, [selfId, member.id])
                  }
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--accent-terracotta)] px-3.5 text-xs font-medium text-white transition hover:bg-[var(--accent-terracotta-hover)]"
                >
                  <Video className="h-3.5 w-3.5" />
                  Video
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
      {home && !!history.data?.length && <section className="family-dial">
        <h2>Recent calls</h2>
        {history.data.map(item => {
          const others = item.people.filter(p => p.id !== selfId);
          const outgoing = item.caller === selfId;
          const name = others.map(p => p.name).join(', ');
          const direction = outgoing ? 'Outgoing' : 'Incoming';
          const label = item.state === 'missed' ? 'Missed' : item.state === 'rejected' ? 'Declined'
            : ['left', 'ended'].includes(item.state) ? direction + ' · Call ended' : direction;
          const Icon = item.mode === 'voice'?Phone:Video;
          return <div key={item.id} className="recent-dial">
            <div><strong>{name}</strong>
              <small>{label} · {new Date(item.created).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}</small>
            </div>
            {others.every(p => callableMembers.some(m => m.id===p.id)) &&
              <button aria-label={'Call back ' + name} onClick={() => startOutgoingCall(item.mode,name,item.people.map(p => p.id))}>
                <Icon size={18}/>
              </button>}
          </div>;
        })}
      </section>}
    </div>
  );
};
