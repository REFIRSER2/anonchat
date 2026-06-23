export interface MySanctionWarning {
  id: string;
  reason: string;
  isRead: boolean;
  createdAt: Date;
}

export interface MySanctionBan {
  id: string;
  banType: 'mute' | 'room_ban' | 'full_ban';
  reason: string;
  isPermanent: boolean;
  expiresAt: Date | null;
  isActive: boolean;
  isRead: boolean;
  createdAt: Date;
}

export interface UnreadSanctionCount {
  warnings: number;
  bans: number;
  total: number;
}
