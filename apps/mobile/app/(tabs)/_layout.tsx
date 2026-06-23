import { Tabs } from 'expo-router';
import { MessageCircle, Users, Store } from 'lucide-react-native';
import { colors, sizes } from '../../src/theme';

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.background.primary,
          borderTopColor: colors.border.secondary,
          borderTopWidth: 0.5,
          height: sizes.tabBarHeight,
          paddingBottom: sizes.tabBarPaddingBottom,
          paddingTop: 4,
        },
        tabBarActiveTintColor: '#60a5fa',
        tabBarInactiveTintColor: colors.text.tertiary,
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="friends"
        options={{
          title: '친구',
          tabBarIcon: ({ color, size }) => <Users size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="index"
        options={{
          title: '채팅',
          tabBarIcon: ({ color, size }) => (
            <MessageCircle size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="emoji-market"
        options={{
          title: '마켓',
          tabBarIcon: ({ color, size }) => <Store size={size} color={color} />,
        }}
      />
      {/* Profile and Settings hidden from tab bar — accessible via navigation */}
      <Tabs.Screen
        name="profile"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}
