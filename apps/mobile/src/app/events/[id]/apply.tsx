import { Redirect, useLocalSearchParams } from 'expo-router';

export default function LegacyEventApplicationRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Redirect href={{ pathname: '/events/[id]', params: { id } }} />;
}
