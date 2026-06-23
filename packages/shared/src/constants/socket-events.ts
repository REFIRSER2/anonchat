/** Client -> Server events */
export const SOCKET_EVENTS = {
  /** Send a chat message */
  CHAT_MESSAGE: 'chat:message',
  /** Typing indicator */
  CHAT_TYPING: 'chat:typing',
  /** Mark message as read */
  CHAT_READ: 'chat:read',
  /** Join a socket room */
  ROOM_JOIN: 'room:join',
  /** Leave a socket room */
  ROOM_LEAVE: 'room:leave',
  /** Join a thread */
  THREAD_JOIN: 'thread:join',
  /** Leave a thread */
  THREAD_LEAVE: 'thread:leave',
  /** Send a thread message */
  THREAD_MESSAGE: 'thread:message',
  /** Create a location sharing session */
  LOCATION_CREATE: 'location:create',
  /** Join a location sharing session */
  LOCATION_JOIN: 'location:join',
  /** Leave a location sharing session */
  LOCATION_LEAVE: 'location:leave',
  /** Send a location update */
  LOCATION_UPDATE: 'location:update',
  /** Join a voice channel */
  VOICE_JOIN: 'voice:join',
  /** Leave a voice channel */
  VOICE_LEAVE: 'voice:leave',
  /** Toggle mute state */
  VOICE_MUTE: 'voice:mute',
  /** Toggle deafen state */
  VOICE_DEAFEN: 'voice:deafen',
  /** Send WebRTC signaling data (offer/answer/ice-candidate) */
  VOICE_SIGNAL: 'voice:signal',
} as const;

/** Server -> Client events */
export const SERVER_EVENTS = {
  /** New message received */
  CHAT_MESSAGE_NEW: 'chat:message:new',
  /** Message deleted */
  CHAT_MESSAGE_DELETED: 'chat:message:deleted',
  /** Message edited */
  CHAT_MESSAGE_EDITED: 'chat:message:edited',
  /** Message hidden by moderator */
  CHAT_MESSAGE_HIDDEN: 'chat:message:hidden',
  /** Message recalled by sender */
  CHAT_MESSAGE_RECALLED: 'chat:message:recalled',
  /** Message send error */
  CHAT_MESSAGE_ERROR: 'chat:message:error',
  /** Typing state update */
  CHAT_TYPING_UPDATE: 'chat:typing:update',
  /** Read count update (single message) */
  CHAT_READ_UPDATE: 'chat:read:update',
  /** Read count update (batch - multiple messages) */
  CHAT_READ_UPDATE_BATCH: 'chat:read:update:batch',
  /** New member joined room */
  ROOM_MEMBER_JOINED: 'room:member:joined',
  /** Member left room */
  ROOM_MEMBER_LEFT: 'room:member:left',
  /** Member status updated (mute/role) */
  ROOM_MEMBER_UPDATED: 'room:member:updated',
  /** Member kicked from room */
  ROOM_MEMBER_KICKED: 'room:member:kicked',
  /** Emoji pack added to room */
  ROOM_EMOJI_ADDED: 'room:emoji:added',
  /** Emoji pack removed from room */
  ROOM_EMOJI_REMOVED: 'room:emoji:removed',
  /** Room settings updated */
  ROOM_UPDATED: 'room:updated',
  /** Room deleted */
  ROOM_DELETED: 'room:deleted',
  /** Announcement created */
  ANNOUNCEMENT_CREATED: 'announcement:created',
  /** Announcement deleted */
  ANNOUNCEMENT_DELETED: 'announcement:deleted',
  /** Message pinned */
  MESSAGE_PINNED: 'message:pinned',
  /** Message unpinned */
  MESSAGE_UNPINNED: 'message:unpinned',
  /** Poll vote updated */
  POLL_VOTE_UPDATED: 'poll:vote:updated',
  /** Thread created */
  THREAD_CREATED: 'thread:created',
  /** New thread message */
  THREAD_MESSAGE_NEW: 'thread:message:new',
  /** Thread updated */
  THREAD_UPDATED: 'thread:updated',
  /** Mention notification */
  MENTION_NOTIFICATION: 'mention:notification',
  /** Location session created */
  LOCATION_CREATED: 'location:created',
  /** User joined location sharing */
  LOCATION_USER_JOINED: 'location:user-joined',
  /** User left location sharing */
  LOCATION_USER_LEFT: 'location:user-left',
  /** Location position update */
  LOCATION_POSITION_UPDATE: 'location:position-update',
  /** Friend request received (sent to addressee) */
  FRIEND_REQUEST_RECEIVED: 'friend:request:received',
  /** Friend request accepted (sent to requester) */
  FRIEND_REQUEST_ACCEPTED: 'friend:request:accepted',
  /** Friend request declined (sent to requester) */
  FRIEND_REQUEST_DECLINED: 'friend:request:declined',
  /** Friend removed (sent to removed user) */
  FRIEND_REMOVED: 'friend:removed',
  /** Friend status changed (online/offline) */
  FRIEND_STATUS_CHANGED: 'friend:status:changed',
  /** User joined voice channel */
  VOICE_USER_JOINED: 'voice:user-joined',
  /** User left voice channel */
  VOICE_USER_LEFT: 'voice:user-left',
  /** User mute/deafen state changed */
  VOICE_STATE_UPDATED: 'voice:state-updated',
  /** WebRTC signaling data received (offer/answer/ice-candidate) */
  VOICE_SIGNAL: 'voice:signal',
  /** Voice channel created */
  VOICE_CHANNEL_CREATED: 'voice:channel-created',
  /** Voice channel deleted */
  VOICE_CHANNEL_DELETED: 'voice:channel-deleted',
  /** Initial unread counts on connection */
  UNREAD_COUNTS_INIT: 'unread:counts:init',
  /** Initial pending invitations on connection */
  INVITATION_INIT: 'invitation:init',
  /** New invitation received in real-time */
  INVITATION_NEW: 'invitation:new',
} as const;

export type SocketEvent = (typeof SOCKET_EVENTS)[keyof typeof SOCKET_EVENTS];
export type ServerEvent = (typeof SERVER_EVENTS)[keyof typeof SERVER_EVENTS];
