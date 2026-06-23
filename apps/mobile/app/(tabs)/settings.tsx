import { useState, useEffect, useCallback } from 'react';
import {
  useAuthStore,
  getPrivacySettings,
  updatePrivacySettings,
} from '@anon-chat/shared';
import type { PrivacySettings, PrivacyLevel } from '@anon-chat/shared';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ChevronRight,
  ChevronDown,
  Bell,
  Ban,
  Palette,
  Info,
  LogOut,
  User,
  Eye,
  MessageSquare,
  Users,
  BarChart3,
  Shield,
  Check,
} from 'lucide-react-native';
import { colors, spacing, radius, typography } from '../../src/theme';

const PRIVACY_LABELS: Record<PrivacyLevel, string> = {
  public: '전체 공개',
  friends_only: '친구만',
  private: '비공개',
};

export default function SettingsScreen() {
  const logout = useAuthStore((s) => s.logout);
  const [privacy, setPrivacy] = useState<PrivacySettings>({
    privacyProfile: 'public',
    privacyActivity: 'public',
    privacyComments: 'public',
    privacyFriends: 'friends_only',
    privacyStats: 'public',
  });
  const [privacyLoaded, setPrivacyLoaded] = useState(false);
  const [expandedField, setExpandedField] = useState<keyof PrivacySettings | null>(null);

  useEffect(() => {
    getPrivacySettings()
      .then((res) => {
        setPrivacy(res.data);
        setPrivacyLoaded(true);
      })
      .catch(() => setPrivacyLoaded(true));
  }, []);

  const handlePrivacyChange = useCallback(
    (key: keyof PrivacySettings, value: PrivacyLevel) => {
      setPrivacy((prev) => ({ ...prev, [key]: value }));
      setExpandedField(null);
      updatePrivacySettings({ [key]: value }).catch(() => {
        getPrivacySettings().then((res) => setPrivacy(res.data));
      });
    },
    [],
  );

  const handlePlaceholder = () => {
    Alert.alert('준비 중', '곧 제공될 예정입니다');
  };

  const handleLogout = () => {
    Alert.alert('로그아웃', '정말 로그아웃 하시겠습니까?', [
      { text: '취소', style: 'cancel' },
      { text: '로그아웃', style: 'destructive', onPress: logout },
    ]);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>설정</Text>
      </View>

      <ScrollView style={styles.scrollView}>
        {/* Group 1: General */}
        <View style={styles.group}>
          <MenuItem
            icon={<Bell size={20} color={colors.text.secondary} />}
            label="알림 설정"
            onPress={handlePlaceholder}
          />
          <MenuItem
            icon={<Ban size={20} color={colors.text.secondary} />}
            label="차단 목록"
            onPress={handlePlaceholder}
          />
          <MenuItem
            icon={<Palette size={20} color={colors.text.secondary} />}
            label="테마"
            onPress={handlePlaceholder}
            lastInGroup
          />
        </View>

        <View style={styles.divider} />

        {/* Group 2: Privacy Settings (Steam-style) */}
        {privacyLoaded && (
          <View style={styles.group}>
            <View style={styles.sectionHeader}>
              <Shield size={16} color={colors.text.tertiary} />
              <Text style={styles.sectionHeaderText}>프로필 비공개 설정</Text>
            </View>

            <PrivacySelectItem
              icon={<User size={20} color={colors.text.secondary} />}
              label="프로필 공개 범위"
              description="자기소개, 배너 등"
              value={privacy.privacyProfile}
              expanded={expandedField === 'privacyProfile'}
              onToggle={() =>
                setExpandedField(expandedField === 'privacyProfile' ? null : 'privacyProfile')
              }
              onChange={(v) => handlePrivacyChange('privacyProfile', v)}
            />
            <PrivacySelectItem
              icon={<Eye size={20} color={colors.text.secondary} />}
              label="활동 상태 공개"
              description="온라인 상태, 마지막 활동"
              value={privacy.privacyActivity}
              expanded={expandedField === 'privacyActivity'}
              onToggle={() =>
                setExpandedField(expandedField === 'privacyActivity' ? null : 'privacyActivity')
              }
              onChange={(v) => handlePrivacyChange('privacyActivity', v)}
            />
            <PrivacySelectItem
              icon={<MessageSquare size={20} color={colors.text.secondary} />}
              label="방명록 공개"
              description="프로필 방명록 열람 및 작성"
              value={privacy.privacyComments}
              expanded={expandedField === 'privacyComments'}
              onToggle={() =>
                setExpandedField(expandedField === 'privacyComments' ? null : 'privacyComments')
              }
              onChange={(v) => handlePrivacyChange('privacyComments', v)}
            />
            <PrivacySelectItem
              icon={<Users size={20} color={colors.text.secondary} />}
              label="친구 목록 공개"
              description="내 친구 목록 열람 허용"
              value={privacy.privacyFriends}
              expanded={expandedField === 'privacyFriends'}
              onToggle={() =>
                setExpandedField(expandedField === 'privacyFriends' ? null : 'privacyFriends')
              }
              onChange={(v) => handlePrivacyChange('privacyFriends', v)}
            />
            <PrivacySelectItem
              icon={<BarChart3 size={20} color={colors.text.secondary} />}
              label="활동 통계 공개"
              description="참여 채팅방 수, 메시지 수"
              value={privacy.privacyStats}
              expanded={expandedField === 'privacyStats'}
              onToggle={() =>
                setExpandedField(expandedField === 'privacyStats' ? null : 'privacyStats')
              }
              onChange={(v) => handlePrivacyChange('privacyStats', v)}
              lastInGroup
            />
          </View>
        )}

        <View style={styles.divider} />

        {/* Group 3: About */}
        <View style={styles.group}>
          <MenuItem
            icon={<Info size={20} color={colors.text.secondary} />}
            label="앱 정보"
            rightText="1.0.0"
            lastInGroup
          />
        </View>

        <View style={styles.divider} />

        {/* Logout */}
        <View style={styles.group}>
          <MenuItem
            icon={<LogOut size={20} color={colors.error} />}
            label="로그아웃"
            labelStyle={styles.logoutText}
            onPress={handleLogout}
            lastInGroup
          />
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function MenuItem({
  icon,
  label,
  onPress,
  rightText,
  labelStyle,
  lastInGroup,
}: {
  icon: React.ReactNode;
  label: string;
  onPress?: () => void;
  rightText?: string;
  labelStyle?: object;
  lastInGroup?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[styles.menuItem, !lastInGroup && styles.menuItemBorder]}
      onPress={onPress}
      activeOpacity={0.6}
    >
      <View style={styles.menuItemLeft}>
        {icon}
        <Text style={[styles.menuItemLabel, labelStyle]}>{label}</Text>
      </View>
      <View style={styles.menuItemRight}>
        {rightText && <Text style={styles.rightText}>{rightText}</Text>}
        <ChevronRight size={18} color={colors.text.tertiary} />
      </View>
    </TouchableOpacity>
  );
}

function PrivacySelectItem({
  icon,
  label,
  description,
  value,
  expanded,
  onToggle,
  onChange,
  lastInGroup,
}: {
  icon: React.ReactNode;
  label: string;
  description: string;
  value: PrivacyLevel;
  expanded: boolean;
  onToggle: () => void;
  onChange: (v: PrivacyLevel) => void;
  lastInGroup?: boolean;
}) {
  const levels: PrivacyLevel[] = ['public', 'friends_only', 'private'];

  return (
    <View style={!lastInGroup ? styles.menuItemBorder : undefined}>
      <TouchableOpacity
        style={styles.privacyItem}
        onPress={onToggle}
        activeOpacity={0.6}
      >
        <View style={styles.menuItemLeft}>
          {icon}
          <View style={{ flex: 1 }}>
            <Text style={styles.menuItemLabel}>{label}</Text>
            <Text style={styles.privacyDescription}>{description}</Text>
          </View>
        </View>
        <View style={styles.privacyRight}>
          <Text style={styles.privacyValue}>{PRIVACY_LABELS[value]}</Text>
          <ChevronDown
            size={16}
            color={colors.text.tertiary}
            style={expanded ? { transform: [{ rotate: '180deg' }] } : undefined}
          />
        </View>
      </TouchableOpacity>

      {expanded && (
        <View style={styles.privacyOptions}>
          {levels.map((level) => (
            <TouchableOpacity
              key={level}
              style={styles.privacyOption}
              onPress={() => onChange(level)}
              activeOpacity={0.6}
            >
              <Text
                style={[
                  styles.privacyOptionText,
                  value === level && styles.privacyOptionActive,
                ]}
              >
                {PRIVACY_LABELS[level]}
              </Text>
              {value === level && (
                <Check size={16} color={colors.accent} />
              )}
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.primary,
  },
  header: {
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
  },
  headerTitle: {
    fontSize: typography.heading1.fontSize,
    fontWeight: typography.heading1.fontWeight,
    color: colors.text.primary,
  },
  scrollView: {
    flex: 1,
  },
  group: {
    backgroundColor: colors.background.secondary,
  },
  divider: {
    height: spacing.sm,
    backgroundColor: colors.background.primary,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  sectionHeaderText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.tertiary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    backgroundColor: colors.background.secondary,
  },
  menuItemBorder: {
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border.secondary,
  },
  menuItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    flex: 1,
  },
  menuItemLabel: {
    fontSize: typography.heading3.fontSize,
    color: colors.text.primary,
  },
  menuItemRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  rightText: {
    fontSize: typography.body.fontSize,
    color: colors.text.secondary,
  },
  logoutText: {
    color: colors.error,
  },

  // Privacy
  privacyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    backgroundColor: colors.background.secondary,
  },
  privacyDescription: {
    fontSize: 11,
    color: colors.text.tertiary,
    marginTop: 2,
  },
  privacyRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  privacyValue: {
    fontSize: 13,
    color: colors.accent,
    fontWeight: '600',
  },
  privacyOptions: {
    backgroundColor: colors.background.tertiary,
    marginHorizontal: spacing.xl,
    marginBottom: spacing.sm,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  privacyOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border.secondary,
  },
  privacyOptionText: {
    fontSize: 14,
    color: colors.text.secondary,
  },
  privacyOptionActive: {
    color: colors.accent,
    fontWeight: '600',
  },
});
