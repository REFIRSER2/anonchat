import { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  SectionList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  getFriends,
  getFriendRequests,
  acceptFriendRequest,
  declineFriendRequest,
  useAuthStore,
} from '@anon-chat/shared';
import type { Friendship, FriendUser } from '@anon-chat/shared';
import { colors, spacing, radius, typography, sizes } from '../../src/theme';

type FriendItem = { friendship: Friendship; user: FriendUser } | FriendUser;
type Section = { title: string; type: 'requests' | 'friends'; data: FriendItem[] };

export default function FriendsScreen() {
  const router = useRouter();
  const currentUserId = useAuthStore((s) => s.user?.id);
  const [friends, setFriends] = useState<FriendUser[]>([]);
  const [requests, setRequests] = useState<Array<{ friendship: Friendship; user: FriendUser }>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [processingIds, setProcessingIds] = useState<Set<string>>(new Set());

  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const [friendsResult, requestsResult] = await Promise.all([
        getFriends(),
        getFriendRequests(),
      ]);

      // Extract the "other" FriendUser from each Friendship record
      const friendUsers: FriendUser[] = (friendsResult.data as Friendship[]).map((f) => {
        const friend = f.requesterId === currentUserId ? f.addressee : f.requester;
        return friend ?? {
          id: f.requesterId === currentUserId ? f.addresseeId : f.requesterId,
          uniqueTag: '',
          nickname: '???',
          avatarUrl: null,
          statusText: '',
          lastActiveAt: new Date(),
        };
      });

      // For pending requests, extract the requesting user
      const pendingRequests = (requestsResult.data as Friendship[]).map((f) => ({
        friendship: f,
        user: f.requester ?? {
          id: f.requesterId,
          uniqueTag: '',
          nickname: '???',
          avatarUrl: null,
          statusText: '',
          lastActiveAt: new Date(),
        },
      }));

      setFriends(friendUsers);
      setRequests(pendingRequests);
    } catch (err) {
      setError('친구 목록을 불러오지 못했습니다');
    }
  }, [currentUserId]);

  useEffect(() => {
    setIsLoading(true);
    fetchData().finally(() => setIsLoading(false));
  }, [fetchData]);

  const onRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await fetchData();
    setIsRefreshing(false);
  }, [fetchData]);

  const handleAccept = useCallback(async (friendshipId: string) => {
    setProcessingIds((prev) => new Set(prev).add(friendshipId));
    try {
      await acceptFriendRequest(friendshipId);
      // Re-fetch to get updated lists
      await fetchData();
    } catch {
      // silently fail
    } finally {
      setProcessingIds((prev) => {
        const next = new Set(prev);
        next.delete(friendshipId);
        return next;
      });
    }
  }, [fetchData]);

  const handleDecline = useCallback(async (friendshipId: string) => {
    setProcessingIds((prev) => new Set(prev).add(friendshipId));
    try {
      await declineFriendRequest(friendshipId);
      setRequests((prev) => prev.filter((r) => r.friendship.id !== friendshipId));
    } catch {
      // silently fail
    } finally {
      setProcessingIds((prev) => {
        const next = new Set(prev);
        next.delete(friendshipId);
        return next;
      });
    }
  }, []);

  const handlePressFriend = useCallback((friend: FriendUser) => {
    router.push(`/user-profile?userId=${friend.id}` as any);
  }, [router]);

  const sections: Section[] = [];
  if (requests.length > 0) {
    sections.push({ title: '받은 요청', type: 'requests', data: requests });
  }
  sections.push({ title: `전체 친구 ${friends.length}`, type: 'friends', data: friends });

  const renderRequestItem = ({ item }: { item: FriendItem }) => {
    if (!('friendship' in item)) return null;
    const requestItem = item as { friendship: Friendship; user: FriendUser };
    const isProcessing = processingIds.has(requestItem.friendship.id);

    return (
      <View style={styles.friendRow}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {requestItem.user.nickname?.[0]?.toUpperCase() ?? '?'}
          </Text>
        </View>
        <View style={styles.friendInfo}>
          <Text style={styles.friendNickname} numberOfLines={1}>
            {requestItem.user.nickname}
          </Text>
          <Text style={styles.friendTag} numberOfLines={1}>
            @{requestItem.user.uniqueTag}
          </Text>
        </View>
        <View style={styles.requestActions}>
          <TouchableOpacity
            style={[styles.acceptBtn, isProcessing && styles.btnDisabled]}
            onPress={() => handleAccept(requestItem.friendship.id)}
            activeOpacity={0.7}
            disabled={isProcessing}
          >
            {isProcessing ? (
              <ActivityIndicator size="small" color={colors.text.inverse} />
            ) : (
              <Text style={styles.acceptBtnText}>수락</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.declineBtn, isProcessing && styles.btnDisabled]}
            onPress={() => handleDecline(requestItem.friendship.id)}
            activeOpacity={0.7}
            disabled={isProcessing}
          >
            <Text style={styles.declineBtnText}>거절</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderFriendItem = ({ item }: { item: FriendItem }) => {
    const friend = item as FriendUser;
    return (
      <TouchableOpacity
        style={styles.friendRow}
        onPress={() => handlePressFriend(friend)}
        activeOpacity={0.7}
      >
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {friend.nickname?.[0]?.toUpperCase() ?? '?'}
          </Text>
        </View>
        <View style={styles.friendInfo}>
          <Text style={styles.friendNickname} numberOfLines={1}>
            {friend.nickname}
          </Text>
          {friend.statusText ? (
            <Text style={styles.friendStatus} numberOfLines={1}>
              {friend.statusText}
            </Text>
          ) : null}
          <Text style={styles.friendTag} numberOfLines={1}>
            @{friend.uniqueTag}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderItem = ({ item, section }: { item: FriendItem; section: Section }) => {
    if (section.type === 'requests') {
      return renderRequestItem({ item });
    }
    return renderFriendItem({ item });
  };

  const renderSectionHeader = ({ section }: { section: Section }) => (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{section.title}</Text>
    </View>
  );

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>친구</Text>
        </View>
        <View style={styles.centerBox}>
          <ActivityIndicator color={colors.text.primary} size="large" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Text style={styles.headerTitle}>친구</Text>
          {requests.length > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{requests.length}</Text>
            </View>
          )}
        </View>
      </View>

      {/* Error */}
      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={onRefresh} activeOpacity={0.7}>
            <Text style={styles.retryText}>다시 시도</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Friend List */}
      <SectionList
        sections={sections}
        keyExtractor={(item: FriendItem, index) =>
          ('friendship' in item ? item.friendship.id : item.id) ?? String(index)
        }
        renderItem={renderItem}
        renderSectionHeader={renderSectionHeader}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            tintColor={colors.text.primary}
          />
        }
        ListEmptyComponent={
          <View style={styles.centerBox}>
            <Text style={styles.emptyText}>아직 친구가 없습니다</Text>
          </View>
        }
        contentContainerStyle={
          friends.length === 0 && requests.length === 0 ? styles.emptyList : undefined
        }
        stickySectionHeadersEnabled={false}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.primary,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border.secondary,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerTitle: {
    fontSize: typography.heading2.fontSize,
    fontWeight: '700',
    color: colors.text.primary,
  },
  badge: {
    backgroundColor: colors.accent,
    borderRadius: radius.lg,
    minWidth: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.text.inverse,
  },
  centerBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyText: {
    fontSize: 14,
    color: colors.text.tertiary,
  },
  emptyList: {
    flexGrow: 1,
  },
  errorBox: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#1A0000',
    borderBottomWidth: 0.5,
    borderBottomColor: '#330000',
  },
  errorText: {
    fontSize: 13,
    color: colors.error,
  },
  retryText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.primary,
  },
  sectionHeader: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  sectionTitle: {
    fontSize: typography.caption.fontSize,
    fontWeight: '600',
    color: colors.text.tertiary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.md,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.background.tertiary,
    borderWidth: 1,
    borderColor: colors.border.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text.secondary,
  },
  friendInfo: {
    flex: 1,
  },
  friendNickname: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary,
  },
  friendStatus: {
    fontSize: 12,
    color: colors.text.secondary,
    marginTop: 1,
  },
  friendTag: {
    fontSize: 11,
    color: colors.text.tertiary,
    marginTop: 1,
  },
  requestActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  acceptBtn: {
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 6,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 48,
  },
  acceptBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.inverse,
  },
  declineBtn: {
    backgroundColor: 'transparent',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.text.tertiary,
    paddingHorizontal: 14,
    paddingVertical: 6,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 48,
  },
  declineBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.tertiary,
  },
  btnDisabled: {
    opacity: 0.5,
  },
});
