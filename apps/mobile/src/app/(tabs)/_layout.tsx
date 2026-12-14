import { Tabs } from 'expo-router';
import { View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '@/components/app-icon';
import { FlaticonTabIcon } from '@/components/flaticon-tab-icon';
import { symbolFont } from '@/theme/typography';
import { layout, palette } from '@/theme/tokens';

export default function MainTabs() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const dockInset = (width - Math.min(width - layout.gutter * 2, layout.maxWidth - layout.gutter * 2)) / 2;
  return <Tabs safeAreaInsets={{ bottom: 0 }} screenOptions={{
    headerShown: false,
    tabBarActiveTintColor: palette.forestDark,
    tabBarInactiveTintColor: palette.muted,
    tabBarActiveBackgroundColor: 'transparent',
    tabBarHideOnKeyboard: true,
    tabBarStyle: { position: 'absolute', start: dockInset, end: dockInset, bottom: Math.max(insets.bottom, 12), height: 70, borderRadius: 26, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, borderTopWidth: 1, padding: 5, paddingTop: 5, paddingBottom: 5, shadowColor: palette.forestDark, shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.09, shadowRadius: 16, elevation: 5 },
    tabBarItemStyle: { borderRadius: 21, marginHorizontal: 2, paddingVertical: 3 },
    tabBarLabelPosition: 'below-icon',
    tabBarLabelStyle: { fontFamily: symbolFont, fontSize: 12, lineHeight: 18, fontWeight: '700', marginTop: 2 },
    sceneStyle: { backgroundColor: palette.background },
  }}>
    <Tabs.Screen name="events" options={{ title: '소식', tabBarAccessibilityLabel: '교회 소식과 행사', tabBarIcon: ({ color, focused }) => <TabIcon name="newspaper" color={color} focused={focused} /> }} />
    <Tabs.Screen name="dongsu" options={{ title: '동수', tabBarLabel: '동수', tabBarIcon: ({ color, focused }) => <TabIcon name="camping" color={color} focused={focused} /> }} />
    <Tabs.Screen name="ministry" options={{ title: '팀 사역', tabBarIcon: ({ color, focused }) => <TabIcon name="group" color={color} focused={focused} /> }} />
    <Tabs.Screen name="account" options={{ title: '내 계정', tabBarIcon: ({ color, focused }) => <TabIcon name="user" color={color} focused={focused} /> }} />
  </Tabs>;
}

function TabIcon({ name, color, focused }: { name: Parameters<typeof FlaticonTabIcon>[0]['name'] | 'group'; color: Parameters<typeof FlaticonTabIcon>[0]['color']; focused: boolean }) {
  return <View style={{ width: 47, height: 31, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: focused ? palette.sage : 'transparent' }}>{name === 'group' ? <AppIcon name={name} color={focused ? palette.forestDark : color} size={21} /> : <FlaticonTabIcon name={name} color={focused ? palette.forestDark : color} size={21} />}</View>;
}
