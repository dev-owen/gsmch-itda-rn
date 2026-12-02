import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { palette } from '@/theme/tokens';

export function GreenGradient({ light = false }: { light?: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill}>
    <Svg width="100%" height="100%">
      <Defs>
        <LinearGradient id={id} x1="0%" y1="100%" x2="100%" y2={light ? '0%' : '100%'}>
          <Stop offset="0" stopColor={light ? '#EEF9ED' : palette.primary} />
          <Stop offset="1" stopColor={light ? '#D9F2BC' : palette.primaryEnd} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  </View>;
}
