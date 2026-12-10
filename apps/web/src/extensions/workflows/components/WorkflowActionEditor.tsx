'use client';

import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAgentWorkflowOptionsQuery } from '../workflows.service';

const NONE_VALUE = '__none__';

export default function WorkflowActionEditor({
  project,
  value,
  onChange,
}: {
  project: ProjectDetail;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const t = useTranslations('workflows.actionExtension');
  const { data: workflows = [] } = useAgentWorkflowOptionsQuery(project.project.ref);
  const currentId =
    value &&
    typeof value === 'object' &&
    typeof (value as { workflowId?: unknown }).workflowId === 'number'
      ? String((value as { workflowId: number }).workflowId)
      : NONE_VALUE;

  if (workflows.length === 0) return null;

  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{t('label')}</Label>
      <Select
        value={currentId}
        onValueChange={(next) =>
          onChange(next === NONE_VALUE ? undefined : { workflowId: Number(next) })
        }
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE_VALUE}>{t('none')}</SelectItem>
          {workflows.map((wf) => (
            <SelectItem key={wf.id} value={String(wf.id)}>
              {wf.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
