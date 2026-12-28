import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { Column } from '@/lib/api/endpoints/columns';
import { colorDot } from '@/components/common/fields/colorDot';
import SettingsCard from '@/components/common/page/SettingsCard';
import SettingsSection from '@/components/common/page/SettingsSection';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import type { SlackChannel } from '../slackChannel.api';
import { useUpdateSlackChannel } from '../slackChannel.service';

export default function SlackChannelForm({
  projectKey,
  columns,
  settings,
}: {
  projectKey: string;
  columns: Column[];
  settings: SlackChannel;
}) {
  const t = useTranslations('slackChannel');
  const tCommon = useTranslations('common');
  const update = useUpdateSlackChannel(projectKey);
  const [channel, setChannel] = useState(settings.channelId ?? '');
  const [columnIds, setColumnIds] = useState(settings.columnIds);

  const toggle = (id: number) =>
    setColumnIds((ids) => (ids.includes(id) ? ids.filter((one) => one !== id) : [...ids, id]));

  const save = () =>
    update.mutate(
      { channel, columnIds },
      {
        onSuccess: (saved) => {
          setChannel(saved.channelId ?? '');
          setColumnIds(saved.columnIds);
          toast.success(t('saved'));
        },
      },
    );

  return (
    <div className="space-y-10">
      <SettingsSection title={t('channel')} description={t('channelHint')}>
        <Input
          aria-label={t('channel')}
          dir="ltr"
          className="max-w-md"
          placeholder="https://example.slack.com/archives/C0123ABCD"
          value={channel}
          onChange={(event) => setChannel(event.target.value)}
        />
      </SettingsSection>
      <SettingsSection title={t('states')} description={t('statesHint')}>
        <SettingsCard className="divide-y divide-border/60">
          {columns.map((column) => (
            <label
              key={column.id}
              className="flex cursor-pointer items-center gap-3 px-4 py-3 text-sm"
            >
              <Checkbox
                checked={columnIds.includes(column.id)}
                onCheckedChange={() => toggle(column.id)}
              />
              {colorDot(column.color)}
              {column.name}
            </label>
          ))}
        </SettingsCard>
      </SettingsSection>
      <Button size="sm" onClick={save} disabled={update.isPending}>
        {update.isPending ? tCommon('saving') : tCommon('save')}
      </Button>
    </div>
  );
}
