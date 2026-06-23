export { apiClient, configureApiUrl, initApiUrl, setAccessToken, getAccessToken, setRefreshToken, getRefreshToken, clearTokens, refreshAccessToken } from './api.client';
export { getSocket, connectSocket, disconnectSocket, isSocketConnected } from './socket.client';

export {
  sendCode,
  verifyCode,
  register,
  login,
  refreshSession,
  deleteAccountByPhone,
} from './auth.service';
export type { AuthResponse, TokenPair, VerifyCodeResult } from './auth.service';

export {
  getRooms,
  getRoom,
  createRoom,
  updateRoom,
  deleteRoom,
  joinRoom,
  leaveRoom,
  getMembers,
  updateMember,
  kickMember,
  createDMRoom,
  transferOwnership,
  likeRoom,
  unlikeRoom,
  hasLikedRoom,
  markRoomAsRead,
  getUnreadCounts,
  inviteToGroupRoom,
  getPopularHashtags,
} from './room.service';
export type {
  GetRoomsParams,
  GetMembersParams,
  CreateRoomParams,
  UpdateRoomParams,
  UpdateMemberParams,
} from './room.service';

export { getMessages, getUserMessagesInRoom, deleteMessage, hideMessage, recallMessage, getUserFilesInRoom } from './message.service';
export type { GetMessagesParams } from './message.service';

export {
  getEmojiPacks,
  getEmojiPack,
  createEmojiPack,
  deleteEmojiPack,
  getRoomEmojiPacks,
  addRoomEmojiPack,
  removeRoomEmojiPack,
  getMyEmojiPacks,
  addEmojiPackToMyCollection,
  removeEmojiPackFromMyCollection,
} from './emoji.service';
export type {
  GetEmojiPacksParams,
  EmojiPackWithEmojis,
  CreateEmojiPackParams,
} from './emoji.service';

export { blockUser, unblockUser, getBlocks } from './block.service';

export {
  getRoomRoles,
  createRole,
  updateRole,
  deleteRole,
  assignRole,
  removeRoleFromMember,
} from './role.service';
export type { CreateRoleParams, UpdateRoleParams } from './role.service';

export { getPresignedUrl, getRoomMedia } from './media.service';
export type {
  PresignedUrlRequest,
  PresignedUrlResponse,
  MediaItem,
  GetRoomMediaParams,
} from './media.service';

export {
  createInvitation,
  getMyInvitations,
  acceptInvitation,
  declineInvitation,
  searchUsers,
  getMyRooms,
} from './invitation.service';
export type { SearchedUser } from './invitation.service';

export {
  getProfile,
  updateProfile,
  getNicknameHistory,
  addProfileComment,
  getProfileComments,
  deleteProfileComment,
  getMyProfileComments,
  toggleProfileLike,
  getProfileLikes,
  getPrivacySettings,
  updatePrivacySettings,
  getShowcaseItems,
  addShowcaseItem,
  updateShowcaseItem,
  deleteShowcaseItem,
  reorderShowcaseItems,
} from './profile.service';
export type { ProfileCommentsResponse } from './profile.service';

export {
  getAnnouncements,
  createAnnouncement,
  deleteAnnouncement,
  updateRoomAnnouncement,
  getRoomAnnouncement,
} from './announcement.service';

export {
  getPinnedMessages,
  pinMessage,
  unpinMessage,
} from './pin.service';

export {
  createPoll,
  getPoll,
  getPollByMessageId,
  votePoll,
} from './poll.service';

export {
  getThreads,
  getThread,
  createThread,
  createStandaloneThread,
  getThreadMessages,
  sendThreadMessage,
  updateThread,
  getMentionCandidates,
  getThreadMembers,
  updateThreadMemberPermission,
  addThreadMember,
  removeThreadMember,
} from './thread.service';

export {
  sendFriendRequest,
  acceptFriendRequest,
  declineFriendRequest,
  removeFriend,
  getFriends,
  getUserFriends,
  getFriendRequests,
  getSentRequests,
  getFriendGroups,
  createFriendGroup,
  updateFriendGroup,
  deleteFriendGroup,
  addToFriendGroup,
  removeFromFriendGroup,
  syncContacts,
} from './friend.service';
export type { ContactSyncUser } from './friend.service';

export {
  getAdminStats,
  getAdminUsers,
  toggleAdminStatus,
  suspendUser,
  unsuspendUser,
  getAdminRooms,
  forceDeleteRoom,
  getReports,
  resolveReport,
  createReport,
  getMyReports,
  getAppBanners,
  getActiveBanners,
  createAppBanner,
  updateAppBanner,
  deleteAppBanner,
  trackBannerClick,
  getBannerClickStats,
  getAdminEmojiPacks,
  toggleEmojiPackApproval,
  adminDeleteEmojiPack,
  getRoomMonitorMessages,
  getRoomSessions,
  exportRoomChatLog,
  getRoomThreads,
  getAdminThreadMessages,
  banUser,
  getUserBans,
  liftBan,
  getUserReportHistory,
  issueWarning,
  getUserWarnings,
  getActiveNotices,
  getPinnedNotices,
  getNoticeById,
  getAdminNotices,
  createNotice,
  updateNotice,
  deleteNotice,
  toggleNoticePin,
  getAppConfig,
  updateAppConfig,
  getBannerRotationInterval,
} from './admin.service';
export type { MonitorMessage, RoomSessionInfo, AdminThreadItem, AdminThreadMessageItem } from './admin.service';

export {
  addReaction,
  removeReaction,
  getReactions,
} from './reaction.service';

export {
  getMyWarnings,
  getMyBans,
  markWarningsRead,
  markBansRead,
  getUnreadSanctionCount,
  getMyActiveBans,
} from './sanction.service';

export {
  getFriendCategories,
  createFriendCategory as createFriendCategoryApi,
  updateFriendCategory as updateFriendCategoryApi,
  deleteFriendCategory as deleteFriendCategoryApi,
  assignFriendToCategory,
  removeFriendFromCategory,
  getRoomCategories,
  createRoomCategory as createRoomCategoryApi,
  updateRoomCategory as updateRoomCategoryApi,
  deleteRoomCategory as deleteRoomCategoryApi,
  assignRoomToCategory,
  removeRoomFromCategory,
} from './category.service';

export {
  getLocationSessions,
  getLocationSession,
} from './location.service';

export {
  getBoards,
  getBoard,
  getBoardStaff,
  requestBoard,
  updateBoard,
  deleteBoard as deleteBoardApi,
  banBoardUser,
  unbanBoardUser,
  getBannedUsers as getBoardBannedUsers,
  getActiveAd,
  getAllAds,
  getAdStats,
  createBoardAd,
  updateBoardAd,
  deleteBoardAd,
  trackAdClick,
  getBoardPosts,
  getBoardPost,
  createBoardPost,
  updateBoardPost,
  deleteBoardPost,
  verifyPostPassword,
  togglePostPin,
  togglePostHidden,
  voteBoardPost,
  getVoteStatus,
  getBoardComments,
  addBoardComment,
  deleteBoardComment,
  searchBoardPosts,
  checkIsAppAdmin,
  getPendingBoards,
  approveBoard,
  rejectBoard,
  getBoardCategories,
  createBoardCategory,
  updateBoardCategory,
  deleteBoardCategory,
  assignBoardToCategory,
  removeBoardFromCategory,
  voteForBoardApproval,
  getBoardApprovalStatus,
} from './board.service';

export { getAiProviders, upsertAiProvider, deleteAiProvider, getAiConversations, createAiConversation, getAiConversation, updateAiConversationTitle, deleteAiConversation, getAiMessages, sendAiChat, sendAiChatStream, chatgptOAuthStart, chatgptOAuthCallback, chatgptOAuthStatus, chatgptOAuthDisconnect } from './ai.service';
export { getVoiceChannels, createVoiceChannel, updateVoiceChannel, deleteVoiceChannel, getIceServers } from './voice.service';

export { getRoomLevelInfo, checkAttendance, getRoomActivities } from './room-level.service';
export type { RoomLevelInfo, AttendanceResult, RoomActivity } from './room-level.service';

export { getAppVersion } from './version.service';
export type { AppVersionInfo } from './version.service';
