export interface LocationSession {
  id: string;
  roomId: string;
  creatorId: string;
  isActive: boolean;
  createdAt: string;
  closedAt?: string;
}

export interface LocationParticipant {
  userId: string;
  nickname: string;
  lat: number;
  lng: number;
  timestamp: number;
}
