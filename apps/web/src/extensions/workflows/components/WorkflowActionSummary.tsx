'use client';

import { Workflow } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useAgentWorkflowOptionsQuery } from '../workflows.service';

export default function WorkflowActionSummary({
  project,
  value,
}: {
  project: ProjectDetail;
  value: unknown;
}) {
  const t = useTranslations('workflows.actionExtension');
  const { data: workflows = [] } = useAgentWorkflowOptionsQuery(project.project.ref);
  const workflowId =
    value &&
    typeof value === 'object' &&
    typeof (value as { workflowId?: unknown }).workflowId === 'number'
      ? (value as { workflowId: number }).workflowId
      : null;
  const found = workflows.find((wf) => wf.id === workflowId);

  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <Workflow className="size-3.5 shrink-0" />
      <span>{found ? t('summary', { name: found.name }) : t('missing')}</span>
    </span>
  );
}
