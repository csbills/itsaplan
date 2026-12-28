import { Info } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Alert, AlertDescription } from '@/components/ui/alert';
import type { SlackChannel } from '../slackChannel.api';

// What keeps the notices from reaching the channel.
export default function SlackChannelStatus({ settings }: { settings: SlackChannel }) {
  const t = useTranslations('slackChannel');
  if (settings.connected && !settings.lastError) return null;
  let text = t('notConnected');
  if (settings.connected) {
    const outside =
      settings.lastError === 'not_in_channel' || settings.lastError === 'channel_not_found';
    text = outside ? t('notInChannel') : t('lastError', { error: settings.lastError ?? '' });
  }
  return (
    <Alert className="bg-amber-500/10 text-amber-700 dark:text-amber-300">
      <Info />
      <AlertDescription className="text-current">{text}</AlertDescription>
    </Alert>
  );
}
