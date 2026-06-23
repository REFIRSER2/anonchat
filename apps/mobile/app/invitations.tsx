import { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, Users, Check, X } from 'lucide-react-native';
import {
  getMyInvitations,
  acceptInvitation,
  declineInvitation,
} from '@anon-chat/shared';
import type { RoomInvitation } from '@anon-chat/shared';
import { colors, spacing, radius, typography } from '../src/theme';

export default function InvitationsScreen() {
  const router = useRouter();
  const [invitations, setInvitations] = useState<RoomInvitation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [processingIds, setProcessingIds] = useState<Set<string>>(new Set());
  const [nicknameModal, setNicknameModal] = useState<{
    invitationId: string;
    roomTitle: string;
  } | null>(null);
  const [nickname, setNickname] = useState('');

  const fetchInvitations = useCallback(async () => {
    try {
      const result = await getMyInvitations();
      setInvitations(result.data || []);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    setIsLoading(true);
    fetchInvitations().finally(() => setIsLoading(false));
  }, [fetchInvitations]);

  const onRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await fetchInvitations();
    setIsRefreshing(false);
  }, [fetchInvitations]);

  const handleAcceptPress = (invitation: RoomInvitation) => {
    setNicknameModal({
      invitationId: invitation.id,
      roomTitle: invitation.room?.title || '채팅방',
    });
    setNickname('');
  };

  const handleAcceptConfirm = async () => {
    if (!nicknameModal || !nickname.trim() || nickname.trim().length < 2) {
      Alert.alert('오류', '닉네임은 2자 이상이어야 합니다');
      return;
    }

    const { invitationId } = nicknameModal;
    setProcessingIds((prev) => new Set(prev).add(invitationId));
    setNicknameModal(null);

    try {
      await acceptInvitation(invitationId, nickname.trim());
      setInvitations((prev) => prev.filter((i) => i.id !== invitationId));
      Alert.alert('참여 완료', '채팅방에 참여했습니다');
    } catch {
      Alert.alert('오류', '초대 수락에 실패했습니다');
    } finally {
      setProcessingIds((prev) => {
        const next = new Set(prev);
        next.delete(invitationId);
        return next;
      });
    }
  };

  const handleDecline = async (invitationId: string) => {
    Alert.alert('초대 거절', '이 초대를 거절하시겠습니까?', [
      { text: '취소', style: 'cancel' },
      {
        text: '거절',
        style: 'destructive',
        onPress: async () => {
          setProcessingIds((prev) => new Set(prev).add(invitationId));
          try {
            await declineInvitation(invitationId);
            setInvitations((prev) => prev.filter((i) => i.id !== invitationId));
          } catch {
            Alert.alert('오류', '초대 거절에 실패했습니다');
          } finally {
            setProcessingIds((prev) => {
              const next = new Set(prev);
              next.delete(invitationId);
              return next;
            });
          }
        },
      },
    ]);
  };

  const renderItem = ({ item }: { item: RoomInvitation }) => {
    const isProcessing = processingIds.has(item.id);
    const room = item.room;

    return (
      <View style={styles.card}>
        {/* Room info */}
        <View style={styles.cardHeader}>
          <View style={styles.roomIcon}>
            <Users size={16} color={colors.text.secondary} />
          </View>
          <View style={styles.roomInfo}>
            <Text style={styles.roomTitle} numberOfLines={1}>
              {room?.title || '채팅방'}
            </Text>
            <Text style={styles.roomMeta}>
              {room?.memberCount || 0}명 참여중
              {room?.roomType === 'dm' ? ' · DM' : room?.roomType === 'group' ? ' · 그룹' : ''}
            </Text>
          </View>
        </View>

        {room?.description ? (
          <Text style={styles.roomDesc} numberOfLines={2}>
            {room.description}
          </Text>
        ) : null}

        {/* Actions */}
        <View style={styles.cardActions}>
          <TouchableOpacity
            style={[styles.declineBtn, isProcessing && styles.btnDisabled]}
            onPress={() => handleDecline(item.id)}
            disabled={isProcessing}
          >
            <X size={14} color={colors.error} />
            <Text style={styles.declineBtnText}>거절</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.acceptBtn, isProcessing && styles.btnDisabled]}
            onPress={() => handleAcceptPress(item)}
            disabled={isProcessing}
          >
            {isProcessing ? (
              <ActivityIndicator size="small" color={colors.text.inverse} />
            ) : (
              <>
                <Check size={14} color={colors.text.inverse} />
                <Text style={styles.acceptBtnText}>참여</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <ArrowLeft size={20} color={colors.text.primary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>받은 초대</Text>
        {invitations.length > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{invitations.length}</Text>
          </View>
        )}
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator color={colors.text.primary} size="large" />
        </View>
      ) : (
        <FlatList
          data={invitations}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              tintColor={colors.text.tertiary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Users size={40} color={colors.text.tertiary} />
              <Text style={styles.emptyText}>받은 초대가 없습니다</Text>
            </View>
          }
        />
      )}

      {/* Nickname Modal */}
      {nicknameModal && (
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>
              {nicknameModal.roomTitle}
            </Text>
            <Text style={styles.modalSubtitle}>
              이 채팅방에서 사용할 닉네임을 입력하세요
            </Text>
            <TextInput
              value={nickname}
              onChangeText={setNickname}
              placeholder="닉네임 (2-20자)"
              placeholderTextColor={colors.text.tertiary}
              style={styles.modalInput}
              maxLength={20}
              autoFocus
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setNicknameModal(null)}
              >
                <Text style={styles.modalCancelText}>취소</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.modalConfirmBtn,
                  nickname.trim().length < 2 && styles.btnDisabled,
                ]}
                onPress={handleAcceptConfirm}
                disabled={nickname.trim().length < 2}
              >
                <Text style={styles.modalConfirmText}>참여</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.primary,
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
    flex: 1,
  },
  badge: {
    backgroundColor: colors.accent,
    borderRadius: radius.full,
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
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingTop: 80,
    gap: spacing.md,
  },
  emptyText: {
    fontSize: typography.body.fontSize,
    color: colors.text.tertiary,
  },

  /* Card */
  card: {
    backgroundColor: colors.background.secondary,
    borderWidth: 1,
    borderColor: colors.border.secondary,
    borderRadius: radius.xl,
    padding: spacing.lg,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.sm,
  },
  roomIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.lg,
    backgroundColor: colors.background.tertiary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  roomInfo: {
    flex: 1,
  },
  roomTitle: {
    fontSize: typography.body.fontSize,
    fontWeight: '600',
    color: colors.text.primary,
  },
  roomMeta: {
    fontSize: typography.small.fontSize,
    color: colors.text.tertiary,
    marginTop: 2,
  },
  roomDesc: {
    fontSize: typography.caption.fontSize,
    color: colors.text.secondary,
    marginBottom: spacing.md,
    lineHeight: 18,
  },
  cardActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  acceptBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: spacing.sm,
    backgroundColor: colors.accent,
    borderRadius: radius.lg,
  },
  acceptBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.inverse,
  },
  declineBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border.primary,
    borderRadius: radius.lg,
  },
  declineBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.error,
  },
  btnDisabled: {
    opacity: 0.4,
  },

  /* Modal */
  modalOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
  },
  modal: {
    width: '100%',
    backgroundColor: colors.background.secondary,
    borderWidth: 1,
    borderColor: colors.border.secondary,
    borderRadius: radius.xl,
    padding: spacing.xl,
  },
  modalTitle: {
    fontSize: typography.heading3.fontSize,
    fontWeight: '700',
    color: colors.text.primary,
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: typography.caption.fontSize,
    color: colors.text.secondary,
    marginBottom: spacing.lg,
  },
  modalInput: {
    backgroundColor: colors.background.tertiary,
    borderWidth: 1,
    borderColor: colors.border.primary,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: typography.body.fontSize,
    color: colors.text.primary,
    marginBottom: spacing.lg,
  },
  modalActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: spacing.md,
    borderWidth: 1,
    borderColor: colors.border.primary,
    borderRadius: radius.lg,
    alignItems: 'center',
  },
  modalCancelText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.secondary,
  },
  modalConfirmBtn: {
    flex: 1,
    paddingVertical: spacing.md,
    backgroundColor: colors.accent,
    borderRadius: radius.lg,
    alignItems: 'center',
  },
  modalConfirmText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.inverse,
  },
});
