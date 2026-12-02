import { Image, type ImageStyle } from 'expo-image';
import type { StyleProp } from 'react-native';

const artwork = require('../../assets/images/itda-welcome-lamb.png');

export function WelcomeArtwork({ style }: { style: StyleProp<ImageStyle> }) {
  return <Image source={artwork} style={style} contentFit="contain" aria-hidden />;
}
