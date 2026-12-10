'use client';

import { ClipboardList, Workflow } from 'lucide-react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { usePermissions } from '@/hooks/usePermissions';
import type { SettingsSection } from '@/utils/settingsSections';
import SettingsFormsPreview from '@/features/settings/components/forms/SettingsFormsPreview';
import WorkflowsPage from './workflows/WorkflowsPage';

// Mounts the Agent Workflows page in place of the preview while keeping every other
// core section and preview unchanged.
export default function useProjectSettingsSections(
  project: ProjectDetail | null,
  core: SettingsSection[],
): SettingsSection[] {
  const { isAdmin } = usePermissions(project);
  const sections = insertAfter(core, 'schedules', {
    slug: 'workflows',
    icon: Workflow,
    resource: 'agent_schedules',
    group: 'ai-team',
    Component: WorkflowsPage,
  });
  if (!isAdmin) return sections;
  return insertAfter(sections, 'webhooks', {
    slug: 'forms',
    icon: ClipboardList,
    resource: 'work_items',
    group: 'automation',
    Component: SettingsFormsPreview,
  });
}

function insertAfter(sections: SettingsSection[], slug: string, section: SettingsSection) {
  const at = sections.findIndex((one) => one.slug === slug) + 1;
  return [...sections.slice(0, at), section, ...sections.slice(at)];
}
