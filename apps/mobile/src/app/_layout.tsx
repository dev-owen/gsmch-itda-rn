import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SessionProvider } from '@/services/session';
import { wrapApp } from '@/services/sentry';
import { AppLaunch } from '@/components/app-launch';
import { TypographyProvider } from '@/theme/typography';
import { palette } from '@/theme/tokens';

function RootLayout() {
  return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><TypographyProvider><SessionProvider><StatusBar style="dark" /><AppLaunch><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.background } }} /></AppLaunch></SessionProvider></TypographyProvider></SafeAreaProvider></GestureHandlerRootView>;
}

export default wrapApp(RootLayout);
