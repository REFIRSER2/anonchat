import { View, Text, FlatList, TouchableOpacity, TextInput, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing, radius, typography } from '../../src/theme';

const mockPacks = [
  { id: '1', name: '귀여운 곰돌이', emojiCount: 24, downloadCount: 1200 },
  { id: '2', name: '레트로 픽셀', emojiCount: 16, downloadCount: 890 },
  { id: '3', name: '사무실 라이프', emojiCount: 20, downloadCount: 650 },
  { id: '4', name: '음식 이모지', emojiCount: 30, downloadCount: 1500 },
];

export default function EmojiMarketScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>이모지 마켓</Text>
        <TouchableOpacity style={styles.createBtn}>
          <Text style={styles.createBtnText}>+ 만들기</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          placeholder="이모지 팩 검색..."
          placeholderTextColor={colors.text.tertiary}
        />
      </View>

      <Text style={styles.sectionTitle}>인기 이모지 팩</Text>

      <FlatList
        data={mockPacks}
        keyExtractor={(item) => item.id}
        numColumns={2}
        contentContainerStyle={styles.grid}
        columnWrapperStyle={styles.gridRow}
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.packCard} activeOpacity={0.7}>
            <View style={styles.packThumb}>
              <Text style={styles.packEmoji}>😊</Text>
            </View>
            <Text style={styles.packName}>{item.name}</Text>
            <View style={styles.packFooter}>
              <Text style={styles.packStat}>{item.emojiCount}개</Text>
              <Text style={styles.packStat}>
                ⬇ {item.downloadCount >= 1000
                  ? `${(item.downloadCount / 1000).toFixed(1)}k`
                  : item.downloadCount}
              </Text>
            </View>
          </TouchableOpacity>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background.primary },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border.primary,
  },
  headerTitle: { fontSize: typography.heading2.fontSize, fontWeight: '700', color: colors.text.primary },
  createBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    backgroundColor: colors.accent,
    borderRadius: radius.md,
  },
  createBtnText: { fontSize: 12, fontWeight: '600', color: colors.text.inverse },
  searchContainer: { padding: spacing.md },
  searchInput: {
    backgroundColor: colors.background.tertiary,
    borderWidth: 1,
    borderColor: colors.border.primary,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 14,
    color: colors.text.primary,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.secondary,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  grid: { paddingHorizontal: spacing.md },
  gridRow: { gap: spacing.sm },
  packCard: {
    flex: 1,
    backgroundColor: colors.background.tertiary,
    borderWidth: 1,
    borderColor: colors.border.primary,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  packThumb: {
    width: '100%',
    height: 80,
    backgroundColor: colors.background.elevated,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  packEmoji: { fontSize: 32 },
  packName: { fontSize: 13, fontWeight: '600', color: colors.text.primary },
  packFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 0.5,
    borderTopColor: colors.border.primary,
  },
  packStat: { fontSize: 11, color: colors.text.tertiary },
});
