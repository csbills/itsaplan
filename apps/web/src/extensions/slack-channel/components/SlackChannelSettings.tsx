import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { usePermissions } from '@/hooks/usePermissions';
import { useSlackChannelQuery } from '../slackChannel.service';
import SlackChannelForm from './SlackChannelForm';
import SlackChannelStatus from './SlackChannelStatus';
import SlackChannelSummary from './SlackChannelSummary';

export default function SlackChannelSettings({ project }: { project: ProjectDetail }) {
  const { can } = usePermissions();
  const { data: settings } = useSlackChannelQuery(project.project.ref);
  if (!settings) return <ListSkeleton rows={2} rowClassName="h-16" />;
  return (
    <div className="space-y-6">
      <SlackChannelStatus settings={settings} />
      {can('webhooks', 'edit') ? (
        <SlackChannelForm
          projectKey={project.project.ref}
          columns={project.columns}
          settings={settings}
        />
      ) : (
        <SlackChannelSummary columns={project.columns} settings={settings} />
      )}
    </div>
  );
}
