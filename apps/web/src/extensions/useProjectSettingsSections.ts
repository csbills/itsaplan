'use client';

import { ClipboardList, MessageSquare, Workflow } from 'lucide-react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { usePermissions } from '@/hooks/usePermissions';
import type { SettingsSection } from '@/utils/settingsSections';
import SettingsFormsPage from '@/features/settings/SettingsFormsPage';
import SlackChannelPage from './slack-channel/SlackChannelPage';
import WorkflowsPage from './workflows/WorkflowsPage';

// Mounts the Agent Workflows page in place of the preview and adds the fork's own sections.
// Every other core section and preview stays unchanged.
export default function useProjectSettingsSections(
  project: ProjectDetail | null,
  core: SettingsSection[],
): SettingsSection[] {
  const { isAdmin } = usePermissions(project);
  const withWorkflows = insertAfter(core, 'schedules', {
    slug: 'workflows',
    icon: Workflow,
    resource: 'agent_schedules',
    group: 'ai-team',
    Component: WorkflowsPage,
  });
  const sections = insertAfter(withWorkflows, 'webhooks', {
    slug: 'slack-channel',
    icon: MessageSquare,
    resource: 'webhooks',
    group: 'automation',
    Component: SlackChannelPage,
  });
  if (!isAdmin) return sections;
  return insertAfter(sections, 'webhooks', {
    slug: 'forms',
    icon: ClipboardList,
    resource: 'work_items',
    group: 'automation',
    Component: SettingsFormsPage,
  });
}

function insertAfter(sections: SettingsSection[], slug: string, section: SettingsSection) {
  const at = sections.findIndex((one) => one.slug === slug) + 1;
  return [...sections.slice(0, at), section, ...sections.slice(at)];
}
