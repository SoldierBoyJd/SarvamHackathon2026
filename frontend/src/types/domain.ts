export type ThemeMode = 'light' | 'dark' | 'system';
export type ReadingScale = 'standard' | 'large' | 'xlarge';

export type NetworkSyncState =
  | 'online'
  | 'offline'
  | 'pending_sync'
  | 'syncing'
  | 'sync_failed';

export type MessageDeliveryState =
  | 'sending'
  | 'queued_offline'
  | 'synchronizing'
  | 'delivered'
  | 'failed';

export type MemberRole = 'elder' | 'guardian' | 'member' | 'young_member';

export interface FamilyMember {
  id: string;
  name: string;
  preferredName: string;
  relationshipLabel: string;
  familyRole?: 'owner' | 'administrator' | 'member';
  relationship?: string | null;
  role: MemberRole;
  city: string;
  country: string;
  timezone: string;
  avatarUrl?: string;
  initials: string;
  accentColor: string;
  languages: string[];
  bio: string;
  lastActiveLabel: string;
  isOnline: boolean;
  verifiedDeviceCount: number;
}

export interface MessageReaction {
  emoji: string;
  memberId: string;
  memberName: string;
}

export interface MessageAttachment {
  id: string;
  type: 'photo' | 'video' | 'voice';
  url?: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
  caption?: string;
  downloadedOffline?: boolean;
}

export interface ChatMessage {
  operationId?: string;
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
  deliveryState: MessageDeliveryState;
  encrypted: boolean;
  replyTo?: {
    messageId: string;
    senderName: string;
    excerpt: string;
  };
  attachments?: MessageAttachment[];
  reactions: MessageReaction[];
  savedLocally?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  kind: 'direct' | 'group' | 'circle';
  participantIds: string[];
  topic?: string;
  unreadCount: number;
  pinned?: boolean;
  encrypted: boolean;
  lastMessagePreview: string;
  lastMessageAt: string;
  lastMessageState: MessageDeliveryState;
  avatarUrl?: string;
}

export type MemoryCategory =
  | 'all'
  | 'milestones'
  | 'voice_stories'
  | 'recipes'
  | 'everyday'
  | 'travel';

export interface MemoryFile {
  id: string;
  name: string;
  type: string;
  size: number;
  caption?: string;
  thumbnail?: string;
  // Local drafts and demo memories only. Live attachments use encrypted parts.
  blob?: Blob;
  remote?: { parts: string[]; key: string; iv: string };
}

export interface MemoryItem {
  id: string;
  title: string;
  story: string;
  category: Exclude<MemoryCategory, 'all'>;
  dateLabel: string;
  year: number;
  location: string;
  authorId: string;
  authorName: string;
  featuredMemberIds: string[];
  mediaType: 'photo_essay' | 'voice_story' | 'single_photo' | 'recipe' | 'story' | 'video' | 'file';
  version?: number;
  files?: MemoryFile[];
  people?: string[];
  coverImageUrl?: string;
  galleryUrls?: string[];
  voiceDurationSeconds?: number;
  voiceTranscriptPreview?: string;
  savedForOffline: boolean;
  reactionsCount: number;
  notes: Array<{
    id: string;
    authorName: string;
    text: string;
    createdAt: string;
  }>;
}

export type ActivityKind =
  | 'daily_question'
  | 'photo_challenge'
  | 'trivia'
  | 'quest'
  | 'recipe_swap';

export interface FamilyActivity {
  legacy?: boolean;
  id: string;
  authorId?: string;
  version?: number;
  locked?: boolean;
  completed?: boolean;
  kind: ActivityKind;
  title: string;
  prompt: string;
  subtitle: string;
  dueLabel: string;
  participantIds: string[];
  responses: Array<{
    id: string;
    memberId: string;
    memberName: string;
    relationshipLabel: string;
    answerText: string;
    legacy?: boolean;
    mediaLocked?: boolean;
    locked?: boolean;
    photoUrl?: string;
    voiceUrl?: string;
    createdAt: string;
  }>;
  userParticipated: boolean;
}

export interface TogetherEvent {
  id: string;
  title: string;
  kind: 'birthday' | 'anniversary' | 'gathering' | 'milestone';
  dateIso: string;
  startsAt?: string;
  minutes?: number;
  dateLabel: string;
  daysAway: number;
  locationOrMode: string;
  personId?: string;
  notes: string;
  rsvpMemberIds: string[];
  userRsvped: boolean;
}

export interface CallParticipant {
  memberId: string;
  name: string;
  relationshipLabel: string;
  initials: string;
  isMuted: boolean;
  isVideoOn: boolean;
  isSpeaking?: boolean;
}

export interface CallSession {
  id: string;
  mode: 'voice' | 'video';
  status: 'idle' | 'incoming' | 'outgoing' | 'active';
  title: string;
  participants: CallParticipant[];
  quality: 'excellent' | 'good' | 'fair';
  startedAt?: number;
}

export interface TimeCapsulePreview {
  id: string;
  title: string;
  recipientName: string;
  authorName: string;
  unlockDateLabel: string;
  sealed: boolean;
  kind: 'letter' | 'voice' | 'photo';
}

export interface DeviceSession {
  id: string;
  deviceName: string;
  platform: string;
  location: string;
  lastSeen: string;
  isCurrent: boolean;
  verified: boolean;
}

