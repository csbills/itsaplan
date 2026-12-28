import { useTranslations } from 'next-intl';
import type { Column } from '@/lib/api/endpoints/columns';
import SettingsCard from '@/components/common/page/SettingsCard';
import SettingsRow from '@/components/common/page/SettingsRow';
import type { SlackChannel } from '../slackChannel.api';

export default function SlackChannelSummary({
  columns,
  settings,
}: {
  columns: Column[];
  settings: SlackChannel;
}) {
  const t = useTranslations('slackChannel');
  const names = columns
    .filter((column) => settings.columnIds.includes(column.id))
    .map((column) => column.name);
  return (
    <SettingsCard className="divide-y divide-border/60">
      <SettingsRow
        title={t('channel')}
        description={t('readOnly')}
        control={<span className="text-sm">{settings.channelId ?? t('off')}</span>}
      />
      <SettingsRow
        title={t('states')}
        description={t('statesHint')}
        control={<span className="text-sm">{names.join(', ') || t('noStates')}</span>}
      />
    </SettingsCard>
  );
}
