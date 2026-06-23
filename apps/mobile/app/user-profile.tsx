import { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Image,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  FlatList,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Heart, Send, Clock, ChevronDown, ChevronUp } from 'lucide-react-native';
import {
  useAuthStore,
  getProfile,
  getNicknameHistory,
  getProfileComments,
  addProfileComment,
  deleteProfileComment,
  toggleProfileLike,
  getProfileLikes,
} from '@anon-chat/shared';
import type { Profile, NicknameHistoryItem, ProfileComment, ProfileLikeInfo } from '@anon-chat/shared';
import { colors, spacing, radius, typography, sizes } from '../src/theme';

function formatDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

export default function UserProfileScreen() {
  const { userId, profileType } = useLocalSearchParams<{ userId: string; profileType?: string }>();
  const router = useRouter();
  const currentUser = useAuthStore((s) => s.user);
  const isAnonymous = profileType === 'anonymous';

  const [profile, setProfile] = useState<Profile | null>(null);
  const [history, setHistory] = useState<NicknameHistoryItem[]>([]);
  const [comments, setComments] = useState<ProfileComment[]>([]);
  const [commentsHasMore, setCommentsHasMore] = useState(false);
  const [commentsCursor, setCommentsCursor] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [likeInfo, setLikeInfo] = useState<ProfileLikeInfo>({ count: 0, liked: false });
  const [isLiking, setIsLiking] = useState(false);

  useEffect(() => {
    if (!userId) return;
    setIsLoading(true);
    Promise.all([
      getProfile(userId, profileType).then((r) => setProfile(r.data)),
      getNicknameHistory(userId).then((r) => setHistory(r.data)),
      getProfileComments(userId, undefined, profileType).then((r) => {
        setComments(r.data);
        setCommentsHasMore(r.meta.hasMore);
        setCommentsCursor(r.meta.cursor);
      }),
      getProfileLikes(userId, profileType).then((r) => setLikeInfo(r.data)),
    ])
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, [userId, profileType]);

  const handleLoadMore = async () => {
    if (!userId || !commentsCursor) return;
    try {
      const r = await getProfileComments(userId, commentsCursor, profileType);
      setComments((prev) => [...prev, ...r.data]);
      setCommentsHasMore(r.meta.hasMore);
      setCommentsCursor(r.meta.cursor);
    } catch {}
  };

  const handleAddComment = async () => {
    if (!userId || !newComment.trim()) return;
    setIsSending(true);
    try {
      const r = await addProfileComment(userId, newComment.trim());
      setComments((prev) => [r.data, ...prev]);
      setNewComment('');
    } catch {}
    setIsSending(false);
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await deleteProfileComment(commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    } catch {}
  };

  const handleToggleLike = async () => {
    if (!userId || isLiking) return;
    setIsLiking(true);
    try {
      const r = await toggleProfileLike(userId, profileType);
      setLikeInfo((prev) => ({
        count: r.data.liked ? prev.count + 1 : prev.count - 1,
        liked: r.data.liked,
      }));
    } catch {}
    setIsLiking(false);
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator color={colors.text.primary} size="large" />
        </View>
      </SafeAreaView>
    );
  }

  if (!profile) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
            <ArrowLeft size={20} color={colors.text.primary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>프로필</Text>
        </View>
        <View style={styles.loadingContainer}>
          <Text style={styles.emptyText}>유저를 찾을 수 없습니다</Text>
        </View>
      </SafeAreaView>
    );
  }

  const avatarLetter = profile.nickname ? profile.nickname[0].toUpperCase() : '?';

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <ArrowLeft size={20} color={colors.text.primary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{isAnonymous ? '익명 프로필' : '프로필'}</Text>
      </View>

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        {/* Banner */}
        {profile.bannerUrl ? (
          <Image source={{ uri: profile.bannerUrl }} style={styles.banner} resizeMode="cover" />
        ) : (
          <View style={styles.bannerPlaceholder} />
        )}

        {/* Avatar */}
        <View style={styles.avatarWrapper}>
          {profile.avatarUrl ? (
            <Image source={{ uri: profile.avatarUrl }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarFallback}>
              <Text style={styles.avatarLetter}>{avatarLetter}</Text>
            </View>
          )}
        </View>

        {/* Nickname + Tag */}
        <View style={styles.identitySection}>
          <Text style={styles.nickname}>{profile.nickname}</Text>
          {isAnonymous ? (
            <View style={styles.anonBadge}>
              <Text style={styles.anonBadgeText}>익명 프로필</Text>
            </View>
          ) : (
            <Text style={styles.uniqueTag}>#{profile.uniqueTag}</Text>
          )}
        </View>

        {/* Status Text */}
        {profile.statusText ? (
          <View style={styles.statusSection}>
            <Text style={styles.statusText}>{profile.statusText}</Text>
          </View>
        ) : null}

        {/* Stats + Like */}
        <View style={styles.statsRow}>
          <Text style={styles.levelText}>Lv. {profile.level}</Text>
          <Text style={styles.dateText}>가입: {formatDate(profile.createdAt)}</Text>
        </View>

        {/* Like Button */}
        {userId !== currentUser?.id && (
          <View style={styles.likeSection}>
            <TouchableOpacity
              onPress={handleToggleLike}
              disabled={isLiking}
              style={[styles.likeButton, likeInfo.liked && styles.likeButtonActive]}
            >
              <Heart
                size={14}
                color={likeInfo.liked ? '#EF4444' : colors.text.secondary}
                fill={likeInfo.liked ? '#EF4444' : 'none'}
              />
              <Text style={[styles.likeButtonText, likeInfo.liked && styles.likeButtonTextActive]}>
                좋아요
              </Text>
            </TouchableOpacity>
            <Text style={styles.likeCount}>{likeInfo.count}명이 좋아합니다</Text>
          </View>
        )}

        {/* Bio */}
        {profile.bio ? (
          <View style={styles.bioSection}>
            <Text style={styles.bioText}>{profile.bio}</Text>
          </View>
        ) : null}

        {/* Nickname History */}
        {!isAnonymous && history.length > 0 && (
          <View style={styles.section}>
            <TouchableOpacity
              onPress={() => setShowHistory(!showHistory)}
              style={styles.historyToggle}
            >
              <Clock size={12} color={colors.text.tertiary} />
              <Text style={styles.historyToggleText}>
                닉네임 변경 기록 ({history.length})
              </Text>
              {showHistory ? (
                <ChevronUp size={12} color={colors.text.tertiary} />
              ) : (
                <ChevronDown size={12} color={colors.text.tertiary} />
              )}
            </TouchableOpacity>
            {showHistory && (
              <View style={styles.historyList}>
                {history.map((h) => (
                  <View key={h.id} style={styles.historyItem}>
                    <Text style={styles.historyText}>
                      <Text style={styles.historyName}>{h.oldName}</Text>
                      {' → '}
                      <Text style={styles.historyName}>{h.newName}</Text>
                    </Text>
                    <Text style={styles.historyDate}>{formatDate(h.changedAt)}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {/* Divider */}
        <View style={styles.divider} />

        {/* Comments Section */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>프로필 댓글</Text>

          {/* Comment Input */}
          <View style={styles.commentInputRow}>
            <TextInput
              value={newComment}
              onChangeText={setNewComment}
              placeholder="댓글을 작성하세요..."
              placeholderTextColor={colors.text.tertiary}
              style={styles.commentInput}
              maxLength={500}
            />
            <TouchableOpacity
              onPress={handleAddComment}
              disabled={isSending || !newComment.trim()}
              style={[styles.sendButton, (!newComment.trim() || isSending) && styles.sendButtonDisabled]}
            >
              {isSending ? (
                <ActivityIndicator color={colors.text.inverse} size="small" />
              ) : (
                <Send size={14} color={colors.text.inverse} />
              )}
            </TouchableOpacity>
          </View>

          {/* Comments List */}
          {comments.length === 0 ? (
            <Text style={styles.emptyComments}>아직 댓글이 없습니다</Text>
          ) : (
            comments.map((c) => {
              const displayName = c.authorNickname || c.author.nickname;
              const isCommentAnon = c.authorProfileType === 'anonymous';
              return (
                <View key={c.id} style={styles.commentCard}>
                  <View style={styles.commentHeader}>
                    <View style={styles.commentAuthorRow}>
                      <View style={styles.commentAvatar}>
                        {!isCommentAnon && c.author.avatarUrl ? (
                          <Image
                            source={{ uri: c.author.avatarUrl }}
                            style={styles.commentAvatarImg}
                          />
                        ) : (
                          <Text style={styles.commentAvatarLetter}>{displayName[0]}</Text>
                        )}
                      </View>
                      <Text style={styles.commentAuthorName}>{displayName}</Text>
                      {isCommentAnon && (
                        <View style={styles.anonBadgeSmall}>
                          <Text style={styles.anonBadgeSmallText}>익명</Text>
                        </View>
                      )}
                      <Text style={styles.commentDate}>{formatDate(c.createdAt)}</Text>
                    </View>
                    {(c.authorId === currentUser?.id || userId === currentUser?.id) && (
                      <TouchableOpacity onPress={() => handleDeleteComment(c.id)}>
                        <Text style={styles.deleteText}>삭제</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  <Text style={styles.commentContent}>{c.content}</Text>
                </View>
              );
            })
          )}

          {commentsHasMore && (
            <TouchableOpacity onPress={handleLoadMore} style={styles.loadMoreButton}>
              <Text style={styles.loadMoreText}>더 보기</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.bottomSpacer} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.primary,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border.primary,
    gap: spacing.md,
  },
  backButton: {
    padding: 4,
  },
  headerTitle: {
    fontSize: typography.heading3.fontSize,
    fontWeight: '700',
    color: colors.text.primary,
  },
  scrollView: {
    flex: 1,
  },

  /* Banner */
  banner: {
    width: '100%',
    height: 150,
  },
  bannerPlaceholder: {
    width: '100%',
    height: 150,
    backgroundColor: colors.background.tertiary,
  },

  /* Avatar */
  avatarWrapper: {
    alignItems: 'center',
    marginTop: -40,
  },
  avatar: {
    width: sizes.avatarLg,
    height: sizes.avatarLg,
    borderRadius: radius.full,
    borderWidth: 3,
    borderColor: colors.background.primary,
  },
  avatarFallback: {
    width: sizes.avatarLg,
    height: sizes.avatarLg,
    borderRadius: radius.full,
    backgroundColor: colors.background.tertiary,
    borderWidth: 3,
    borderColor: colors.background.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarLetter: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.text.secondary,
  },

  /* Identity */
  identitySection: {
    alignItems: 'center',
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  nickname: {
    fontSize: typography.heading2.fontSize,
    fontWeight: '700',
    color: colors.text.primary,
  },
  uniqueTag: {
    fontSize: typography.caption.fontSize,
    color: colors.text.tertiary,
    marginTop: 2,
  },
  anonBadge: {
    backgroundColor: colors.background.tertiary,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.sm,
    marginTop: 4,
  },
  anonBadgeText: {
    fontSize: 11,
    color: colors.text.tertiary,
  },

  /* Status */
  statusSection: {
    alignItems: 'center',
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  statusText: {
    fontSize: 13,
    color: colors.text.secondary,
  },

  /* Stats */
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  levelText: {
    fontSize: typography.caption.fontSize,
    color: colors.text.tertiary,
  },
  dateText: {
    fontSize: typography.caption.fontSize,
    color: colors.text.tertiary,
  },

  /* Like */
  likeSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    marginTop: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  likeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: colors.background.tertiary,
    borderWidth: 1,
    borderColor: colors.border.primary,
  },
  likeButtonActive: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  likeButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.secondary,
  },
  likeButtonTextActive: {
    color: '#EF4444',
  },
  likeCount: {
    fontSize: 12,
    color: colors.text.tertiary,
  },

  /* Bio */
  bioSection: {
    marginTop: spacing.lg,
    marginHorizontal: spacing.lg,
    padding: spacing.md,
    backgroundColor: colors.background.tertiary,
    borderRadius: radius.lg,
  },
  bioText: {
    fontSize: typography.caption.fontSize,
    color: colors.text.secondary,
    lineHeight: 18,
  },

  /* Section */
  section: {
    paddingHorizontal: spacing.lg,
    marginTop: spacing.xl,
  },
  sectionLabel: {
    fontSize: typography.caption.fontSize,
    fontWeight: '600',
    color: colors.text.tertiary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: spacing.md,
  },

  /* History */
  historyToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: spacing.sm,
  },
  historyToggleText: {
    fontSize: typography.caption.fontSize,
    color: colors.text.tertiary,
    flex: 1,
  },
  historyList: {
    borderLeftWidth: 1,
    borderLeftColor: colors.border.primary,
    paddingLeft: spacing.md,
    gap: 4,
  },
  historyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  historyText: {
    fontSize: 12,
    color: colors.text.tertiary,
  },
  historyName: {
    color: colors.text.secondary,
  },
  historyDate: {
    fontSize: 10,
    color: colors.text.tertiary,
  },

  /* Divider */
  divider: {
    height: 1,
    backgroundColor: colors.border.secondary,
    marginHorizontal: spacing.lg,
    marginTop: spacing.xl,
  },

  /* Comments */
  commentInputRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  commentInput: {
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.background.tertiary,
    borderWidth: 1,
    borderColor: colors.border.primary,
    borderRadius: radius.lg,
    fontSize: typography.caption.fontSize,
    color: colors.text.primary,
  },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: radius.lg,
    backgroundColor: colors.accent,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonDisabled: {
    opacity: 0.3,
  },
  emptyComments: {
    fontSize: typography.caption.fontSize,
    color: colors.text.tertiary,
    textAlign: 'center',
    paddingVertical: spacing.xl,
  },
  commentCard: {
    padding: spacing.md,
    backgroundColor: colors.background.tertiary,
    borderRadius: radius.lg,
    marginBottom: spacing.sm,
  },
  commentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  commentAuthorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  commentAvatar: {
    width: 20,
    height: 20,
    borderRadius: radius.full,
    backgroundColor: colors.background.secondary,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  commentAvatarImg: {
    width: 20,
    height: 20,
    borderRadius: radius.full,
  },
  commentAvatarLetter: {
    fontSize: 8,
    fontWeight: '700',
    color: colors.text.tertiary,
  },
  commentAuthorName: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.primary,
  },
  anonBadgeSmall: {
    backgroundColor: colors.background.secondary,
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 3,
  },
  anonBadgeSmallText: {
    fontSize: 9,
    color: colors.text.tertiary,
  },
  commentDate: {
    fontSize: 10,
    color: colors.text.tertiary,
  },
  deleteText: {
    fontSize: 11,
    color: '#EF4444',
  },
  commentContent: {
    fontSize: 12,
    color: colors.text.secondary,
    paddingLeft: 26,
  },
  loadMoreButton: {
    alignItems: 'center',
    paddingVertical: spacing.md,
  },
  loadMoreText: {
    fontSize: typography.caption.fontSize,
    color: colors.text.tertiary,
  },
  emptyText: {
    fontSize: typography.body.fontSize,
    color: colors.text.tertiary,
  },
  bottomSpacer: {
    height: spacing.xxl,
  },
});
