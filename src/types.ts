export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  color: string;
  bio: string;
  statusText: string;
  createdAt: string;
}

export type ChannelType = 'text' | 'voice' | 'dm';

export interface Channel {
  id: string;
  serverId: string | null;
  name: string;
  topic: string;
  type: ChannelType;
  memberIds?: string[];
  createdAt: string;
}

export interface ServerSummary {
  id: string;
  name: string;
  iconText: string;
  color: string;
  ownerId: string;
  inviteCode: string;
  memberIds: string[];
  createdAt: string;
  channels: Channel[];
  members: UserProfile[];
}

export interface Attachment {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  size: number;
  isImage: boolean;
}

export interface Reaction {
  emoji: string;
  userIds: string[];
}

export interface Message {
  id: string;
  channelId: string;
  authorId: string;
  authorName: string;
  authorColor: string;
  content: string;
  attachment: Attachment | null;
  replyToId: string | null;
  replyPreview: { authorName: string; content: string } | null;
  reactions: Reaction[];
  editedAt: string | null;
  isSystem?: boolean;
  createdAt: string;
}

export interface DmConversation {
  channelId: string;
  peer: UserProfile;
  lastMessage: Message | null;
  updatedAt: string;
}

export interface VoiceParticipant {
  socketId: string;
  userId: string;
  displayName: string;
  color: string;
  muted: boolean;
  deafened: boolean;
  screenSharing?: boolean;
  screenStreamId?: string | null;
  reconnecting?: boolean;
}

export interface HealthInfo {
  status: string;
  livekitConfigured: boolean;
  livekitUrl: string | null;
  turnConfigured?: boolean;
  desktopExeAvailable?: boolean;
}

export interface IceServersResponse {
  iceServers: RTCIceServer[];
  turnConfigured: boolean;
}

export interface CallInvite {
  callId: string;
  callerUserId: string;
  callerDisplayName: string;
  callerColor: string;
  calleeUserId: string;
  calleeDisplayName: string;
  calleeColor: string;
  channelId: string;
  channelName: string;
  serverId: string | null;
  createdAt: string;
}
