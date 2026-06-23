export interface VoiceChannel {
  id: string;
  roomId: string;
  name: string;
  maxParticipants: number;
  sortOrder: number;
  createdBy: string;
  createdAt: string;
  participants: VoiceParticipant[];
}

export interface VoiceParticipant {
  id: string;
  channelId: string;
  userId: string;
  nickname: string;
  avatarUrl: string | null;
  isMuted: boolean;
  isDeafened: boolean;
  isCameraOn?: boolean;
  isScreenSharing?: boolean;
  joinedAt: string;
}

/** WebRTC signaling types */
export type VoiceSignalType = 'offer' | 'answer' | 'ice-candidate';

export interface VoiceSignalPayload {
  fromUserId: string;
  channelId: string;
  type: VoiceSignalType;
  data: RTCSessionDescriptionInit | RTCIceCandidateInit;
}

export interface VoiceUserJoinedEvent {
  channelId: string;
  participant: VoiceParticipant;
}

export interface VoiceUserLeftEvent {
  channelId: string;
  userId: string;
}

export interface VoiceStateUpdatedEvent {
  channelId: string;
  userId: string;
  isMuted?: boolean;
  isDeafened?: boolean;
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}
