import { View, Text, ScrollView, Image, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuthStore } from '@anon-chat/shared';
import { colors, spacing, radius, typography, sizes } from '../../src/theme';

function formatDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}.${month}.${day}`;
}

export default function ProfileScreen() {
  const user = useAuthStore((s) => s.user);

  if (!user) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator color={colors.text.primary} size="large" />
        </View>
      </SafeAreaView>
    );
  }

  const avatarLetter = user.nickname ? user.nickname[0].toUpperCase() : '?';
  const anonAvatarLetter = user.anonNickname ? user.anonNickname[0].toUpperCase() : '?';

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>프로필</Text>
        </View>

        {/* Banner */}
        {user.bannerUrl ? (
          <Image source={{ uri: user.bannerUrl }} style={styles.banner} resizeMode="cover" />
        ) : (
          <View style={styles.bannerPlaceholder} />
        )}

        {/* Avatar overlapping banner */}
        <View style={styles.avatarWrapper}>
          {user.avatarUrl ? (
            <Image source={{ uri: user.avatarUrl }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarFallback}>
              <Text style={styles.avatarLetter}>{avatarLetter}</Text>
            </View>
          )}
        </View>

        {/* Nickname + Tag */}
        <View style={styles.identitySection}>
          <Text style={styles.nickname}>{user.nickname}</Text>
          <Text style={styles.uniqueTag}>#{user.uniqueTag}</Text>
        </View>

        {/* Status Text */}
        {user.statusText ? (
          <View style={styles.statusSection}>
            <Text style={styles.statusText}>{user.statusText}</Text>
          </View>
        ) : null}

        {/* Bio */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>소개</Text>
          <Text style={styles.bioText}>{user.bio || '-'}</Text>
        </View>

        {/* Level */}
        <View style={styles.section}>
          <Text style={styles.levelText}>Lv. {user.level}</Text>
        </View>

        {/* Divider */}
        <View style={styles.divider} />

        {/* Anonymous Profile */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>익명 프로필</Text>

          <View style={styles.anonRow}>
            {user.anonAvatarUrl ? (
              <Image source={{ uri: user.anonAvatarUrl }} style={styles.anonAvatar} />
            ) : (
              <View style={styles.anonAvatarFallback}>
                <Text style={styles.anonAvatarLetter}>{anonAvatarLetter}</Text>
              </View>
            )}
            <View style={styles.anonInfo}>
              <Text style={styles.anonNickname}>{user.anonNickname}</Text>
              {user.anonStatusText ? (
                <Text style={styles.anonStatus}>{user.anonStatusText}</Text>
              ) : null}
            </View>
          </View>

          {user.anonBio ? (
            <Text style={styles.anonBio}>{user.anonBio}</Text>
          ) : null}
        </View>

        {/* Divider */}
        <View style={styles.divider} />

        {/* Member Since */}
        <View style={styles.section}>
          <Text style={styles.memberSince}>
            가입일: {formatDate(user.createdAt)}
          </Text>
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
  scrollView: {
    flex: 1,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border.primary,
  },
  headerTitle: {
    fontSize: typography.heading2.fontSize,
    fontWeight: '700',
    color: colors.text.primary,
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
    borderColor: colors.border.primary,
  },
  avatarFallback: {
    width: sizes.avatarLg,
    height: sizes.avatarLg,
    borderRadius: radius.full,
    backgroundColor: colors.background.tertiary,
    borderWidth: 3,
    borderColor: colors.border.primary,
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
    marginBottom: spacing.sm,
  },
  bioText: {
    fontSize: typography.body.fontSize,
    color: colors.text.secondary,
    lineHeight: typography.body.lineHeight,
  },

  /* Level */
  levelText: {
    fontSize: typography.heading3.fontSize,
    fontWeight: '700',
    color: colors.text.primary,
  },

  /* Divider */
  divider: {
    height: 1,
    backgroundColor: colors.border.secondary,
    marginHorizontal: spacing.lg,
    marginTop: spacing.xl,
  },

  /* Anonymous Profile */
  anonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  anonAvatar: {
    width: sizes.avatarMd,
    height: sizes.avatarMd,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: colors.border.primary,
  },
  anonAvatarFallback: {
    width: sizes.avatarMd,
    height: sizes.avatarMd,
    borderRadius: radius.full,
    backgroundColor: colors.background.tertiary,
    borderWidth: 2,
    borderColor: colors.border.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  anonAvatarLetter: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text.secondary,
  },
  anonInfo: {
    flex: 1,
  },
  anonNickname: {
    fontSize: typography.body.fontSize,
    fontWeight: '600',
    color: colors.text.primary,
  },
  anonStatus: {
    fontSize: typography.caption.fontSize,
    color: colors.text.secondary,
    marginTop: 2,
  },
  anonBio: {
    fontSize: typography.caption.fontSize,
    color: colors.text.secondary,
    marginTop: 10,
    lineHeight: 18,
  },

  /* Member Since */
  memberSince: {
    fontSize: typography.caption.fontSize,
    color: colors.text.tertiary,
  },

  bottomSpacer: {
    height: spacing.xxl,
  },
});
