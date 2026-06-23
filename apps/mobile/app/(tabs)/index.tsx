import { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { getMyRooms, useAuthStore } from '@anon-chat/shared';
import type { Room } from '@anon-chat/shared';
import { Heart, Users, Plus, Mail, MoreHorizontal, Settings } from 'lucide-react-native';
import { getMyInvitations } from '@anon-chat/shared';
import { colors, spacing, radius, typography, sizes } from '../../src/theme';

type TabMode = 'my' | 'open';

export default function RoomListScreen() {
  const router = useRouter();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const authUser = useAuthStore((s) => s.user);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [tab, setTab] = useState<TabMode>('my');
  const [invitationCount, setInvitationCount] = useState(0);

  const fetchRooms = useCallback(async () => {
    try {
      const result = await getMyRooms();
      setRooms(result.data);
    } catch {
      // silently fail
    }
  }, []);

  const fetchInvitationCount = useCallback(async () => {
    try {
      const result = await getMyInvitations();
      setInvitationCount((result.data || []).length);
    } catch {
      // silently fail
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    setIsLoading(true);
    Promise.all([fetchRooms(), fetchInvitationCount()]).finally(() => setIsLoading(false));
  }, [fetchRooms, fetchInvitationCount, isAuthenticated]);

  const onRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await Promise.all([fetchRooms(), fetchInvitationCount()]);
    setIsRefreshing(false);
  }, [fetchRooms, fetchInvitationCount]);

  const filteredRooms = rooms.filter((r) =>
    tab === 'open' ? r.roomType === 'open' : r.roomType !== 'open',
  );

  const handleCreateRoom = () => {
    Alert.alert('새 채팅방', '채팅방 만들기 기능은 준비 중입니다.');
  };

  const renderRoom = ({ item }: { item: Room }) => (
    <TouchableOpacity
      style={styles.roomCard}
      onPress={() => router.push(`/room/${item.id}`)}
      activeOpacity={0.7}
    >
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>
          {item.title ? item.title[0] : '?'}
        </Text>
      </View>

      <View style={styles.roomInfo}>
        <Text style={styles.roomTitle} numberOfLines={1}>
          {item.title}
        </Text>
        {item.description ? (
          <Text style={styles.roomDescription} numberOfLines={1}>
            {item.description}
          </Text>
        ) : null}
      </View>

      <View style={styles.roomMeta}>
        <View style={styles.metaBadge}>
          <Users size={12} color={colors.text.tertiary} />
          <Text style={styles.metaText}>{item.memberCount}</Text>
        </View>
        {tab === 'open' && (
          <View style={styles.metaBadge}>
            <Heart size={12} color={colors.text.tertiary} />
            <Text style={styles.metaText}>{item.likeCount}</Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      {/* Profile Bar */}
      <View style={styles.profileBar}>
        <TouchableOpacity
          style={styles.profileLeft}
          onPress={() => router.push('/(tabs)/profile' as any)}
          activeOpacity={0.7}
        >
          <View style={styles.profileAvatarWrap}>
            {authUser?.avatarUrl ? (
              <Image source={{ uri: authUser.avatarUrl }} style={styles.profileAvatar} />
            ) : (
              <View style={styles.profileAvatarFallback}>
                <Text style={styles.profileAvatarText}>
                  {authUser?.nickname?.[0] || '?'}
                </Text>
              </View>
            )}
            <View style={styles.statusDot} />
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.profileNickname} numberOfLines={1}>
              {authUser?.nickname || '사용자'}
            </Text>
            {authUser?.statusText ? (
              <Text style={styles.profileStatus} numberOfLines={1}>
                {authUser.statusText}
              </Text>
            ) : null}
          </View>
        </TouchableOpacity>

        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={() => router.push('/invitations' as any)}
            activeOpacity={0.7}
          >
            <Mail size={20} color={colors.text.primary} />
            {invitationCount > 0 && (
              <View style={styles.inviteBadge}>
                <Text style={styles.inviteBadgeText}>{invitationCount}</Text>
              </View>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={handleCreateRoom}
            activeOpacity={0.7}
          >
            <Plus size={20} color={colors.text.primary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={() => router.push('/(tabs)/settings' as any)}
            activeOpacity={0.7}
          >
            <MoreHorizontal size={20} color={colors.text.tertiary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Pill-style Tab Selector */}
      <View style={styles.tabContainer}>
        <View style={styles.tabPillRow}>
          <TouchableOpacity
            style={[styles.tabPill, tab === 'my' && styles.tabPillActive]}
            onPress={() => setTab('my')}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.tabPillText,
                tab === 'my' && styles.tabPillTextActive,
              ]}
            >
              내 채팅방
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabPill, tab === 'open' && styles.tabPillActive]}
            onPress={() => setTab('open')}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.tabPillText,
                tab === 'open' && styles.tabPillTextActive,
              ]}
            >
              커뮤니티
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Room List */}
      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color={colors.text.primary} size="large" />
        </View>
      ) : (
        <FlatList
          data={filteredRooms}
          keyExtractor={(item) => item.id}
          renderItem={renderRoom}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              tintColor={colors.text.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <Text style={styles.emptyText}>
                {tab === 'my'
                  ? '참여 중인 채팅방이 없습니다'
                  : '참여 중인 커뮤니티가 없습니다'}
              </Text>
            </View>
          }
          contentContainerStyle={
            filteredRooms.length === 0 ? styles.emptyList : styles.listContent
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.primary,
  },
  profileBar: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border.secondary,
  },
  profileLeft: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  profileAvatarWrap: {
    position: 'relative' as const,
  },
  profileAvatar: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border.primary,
  },
  profileAvatarFallback: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.background.tertiary,
    borderWidth: 1,
    borderColor: colors.border.primary,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
  },
  profileAvatarText: {
    fontSize: 14,
    fontWeight: '700' as const,
    color: colors.text.tertiary,
  },
  statusDot: {
    position: 'absolute' as const,
    bottom: -1,
    right: -1,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#22c55e',
    borderWidth: 2,
    borderColor: colors.background.primary,
  },
  profileInfo: {
    flex: 1,
    minWidth: 0,
  },
  profileNickname: {
    fontSize: 14,
    fontWeight: '700' as const,
    color: colors.text.primary,
  },
  profileStatus: {
    fontSize: 11,
    color: colors.text.tertiary,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
  },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.background.tertiary,
    borderWidth: 1,
    borderColor: colors.border.primary,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
  },
  inviteBadge: {
    position: 'absolute' as const,
    top: -4,
    right: -4,
    backgroundColor: colors.accent,
    borderRadius: radius.full,
    minWidth: 16,
    height: 16,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    paddingHorizontal: 4,
  },
  inviteBadgeText: {
    fontSize: 9,
    fontWeight: '700' as const,
    color: colors.text.inverse,
  },
  plusButton: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.background.tertiary,
    borderWidth: 1,
    borderColor: colors.border.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tabContainer: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.md,
  },
  tabPillRow: {
    flexDirection: 'row',
    backgroundColor: colors.background.tertiary,
    borderRadius: radius.lg,
    padding: 3,
  },
  tabPill: {
    flex: 1,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  tabPillActive: {
    backgroundColor: colors.accent,
  },
  tabPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.tertiary,
  },
  tabPillTextActive: {
    color: colors.text.inverse,
  },
  listContent: {
    paddingBottom: spacing.xl,
  },
  centerBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyText: {
    fontSize: 14,
    color: colors.text.tertiary,
  },
  emptyList: {
    flexGrow: 1,
  },
  roomCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.lg,
    marginVertical: spacing.xs,
    padding: spacing.lg,
    backgroundColor: colors.background.tertiary,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border.primary,
    gap: spacing.md,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.border.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text.primary,
  },
  roomInfo: {
    flex: 1,
  },
  roomTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text.primary,
  },
  roomDescription: {
    fontSize: 12,
    color: colors.text.secondary,
    marginTop: 2,
  },
  roomMeta: {
    alignItems: 'flex-end',
    gap: spacing.sm,
  },
  metaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  metaText: {
    fontSize: 11,
    color: colors.text.tertiary,
  },
});
