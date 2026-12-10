'use client';

import { useTranslations } from 'next-intl';
import type { CopyGroup } from '@/utils/copyOptions';

export default function useCopySections(core: CopyGroup[][]): CopyGroup[][] {
  const t = useTranslations('workflows');
  const option = {
    key: 'workflows',
    label: t('copyOption'),
    requires: ['states', 'labels', 'issueTypes'],
    template: false,
  };

  let inserted = false;
  const next = core.map((column) =>
    column.map((group) => {
      if (group.options.some((o) => o.key === 'schedules')) {
        inserted = true;
        return { ...group, options: [...group.options, option] };
      }
      return group;
    }),
  );

  if (!inserted && next[0]?.[0]) {
    next[0][0] = { ...next[0][0], options: [...next[0][0].options, option] };
  }
  return next;
}
