'use client';

import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { ActionExtensionEntry } from '@/utils/actions';
import WorkflowActionEditor from './workflows/components/WorkflowActionEditor';
import WorkflowActionSummary from './workflows/components/WorkflowActionSummary';

export default function useActionExtensions(_project: ProjectDetail): ActionExtensionEntry[] {
  return [
    {
      key: 'workflow',
      Editor: WorkflowActionEditor,
      Summary: WorkflowActionSummary,
    },
  ];
}
