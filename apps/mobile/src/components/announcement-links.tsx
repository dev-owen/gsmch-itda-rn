import { Linking } from 'react-native';
import { Button, Notice, Section } from '@/components/ui';
import type { EventItem } from '@/domain/types';
import { useAction } from '@/hooks/use-resource';

function destination(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url : null;
  } catch { return null; }
}

export function announcementLinkLabel(label: string, url: string) {
  const host = destination(url)?.host;
  return host ? label + ' · ' + host : label;
}

export async function openAnnouncementLink(url: string) {
  if (!destination(url)) throw new Error('HTTPS 링크 주소를 확인해 주세요.');
  await Linking.openURL(url);
}

export function safeAnnouncementLinks(links: EventItem['externalLinks']) {
  return links?.filter(link => destination(link.url)) ?? [];
}

export function AnnouncementLinks({ links }: { links: EventItem['externalLinks'] }) {
  const action = useAction();
  const safeLinks = safeAnnouncementLinks(links);
  if (!safeLinks.length) return null;
  return <Section title="관련 링크">
    {safeLinks.map(({ label, url }) => <Button key={url} label={label} icon="arrow-up-right" variant="secondary"
      disabled={action.busy} onPress={() => void action.run(() => openAnnouncementLink(url))} />)}
    {action.error && <Notice danger>{action.error}</Notice>}
  </Section>;
}
