export interface EmojiPack {
  id: string;
  name: string;
  description: string;
  creatorId: string;
  thumbnailUrl: string;
  emojiCount: number;
  downloadCount: number;
  isApproved: boolean;
  hashtags: string[];
  category: 'reaction' | 'standard';
  createdAt: Date;
}

export interface Emoji {
  id: string;
  packId: string;
  name: string;
  imageUrl: string;
  order: number;
}

export interface RoomEmojiPack {
  id: string;
  roomId: string;
  packId: string;
  addedBy: string;
  addedAt: Date;
}

export interface UserEmojiPack {
  id: string;
  userId: string;
  packId: string;
  addedAt: Date;
}
