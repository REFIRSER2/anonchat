export interface FriendCategoryAssignment {
  id: string;
  categoryId: string;
  friendUserId: string;
}

export interface FriendCategory {
  id: string;
  userId: string;
  name: string;
  order: number;
  isCollapsed: boolean;
  createdAt: string;
  friends?: FriendCategoryAssignment[];
  _count?: { friends: number };
}

export interface RoomCategoryAssignment {
  id: string;
  categoryId: string;
  roomId: string;
}

export interface RoomCategory {
  id: string;
  userId: string;
  name: string;
  order: number;
  isCollapsed: boolean;
  createdAt: string;
  rooms?: RoomCategoryAssignment[];
  _count?: { rooms: number };
}
